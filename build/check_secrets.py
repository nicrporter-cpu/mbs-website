#!/usr/bin/env python3
"""Fail if a tracked file looks like it contains a real secret.

A simple pattern scan with the standard library only, run by CI on every pull
request. It looks for:

  * Resend API keys (re_ followed by 20+ random characters)
  * private keys in PEM form (-----BEGIN PRIVATE KEY----- followed by key data)
  * Google service-account JSON ("private_key" / "private_key_id" with values),
    also when the whole JSON is base64-encoded (GOOGLE_SERVICE_ACCOUNT_B64)
  * GitHub tokens (ghp_, gho_, ghu_, ghs_, ghr_, github_pat_)
  * Cloudflare API tokens and keys next to their usual variable names
    (Cloudflare tokens have no fixed prefix, so a bare token is not found)
  * ADMIN_FILE_TOKEN / DECISION_SECRET assigned a long, random-looking value

It skips vendor/ and fonts/ (third-party code and embedded font data) and the
"integrity" hashes in package-lock.json. Placeholders such as the ones in
worker/.dev.vars.example pass because they are short or made of words.

Usage:  python3 build/check_secrets.py [DIRECTORY]

DIRECTORY defaults to the repository root. In a git checkout only tracked
files are scanned (git ls-files); elsewhere every file below DIRECTORY is.
Exit status: 0 if nothing was found, 1 if something was, 2 on a usage error.
Matches are printed shortened, so the CI log does not repeat a found secret.
"""

import base64
import binascii
import os
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

SKIP_DIRS = ('vendor/', 'fonts/')
SKIP_PARTS = {'.git', 'node_modules'}

# Values made of these words are placeholders, not secrets.
PLACEHOLDER_WORDS = ('example', 'your', 'test', 'dummy', 'fake', 'placeholder',
                     'changeme', 'change-me', 'random', 'sample', 'xxxx', 'redacted')

RULES = [
    ('Resend API key',
     re.compile(r'(?<![A-Za-z0-9_])re_[A-Za-z0-9_]{20,}'),
     lambda m: re.search(r'[A-Z]', m.group(0)[3:]) and re.search(r'[0-9]', m.group(0))),
    ('private key (PEM)',
     re.compile(r'-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----'
                r'(?:\s|\\n)*[A-Za-z0-9+/=]{40,}'),
     None),
    ('service-account private_key',
     re.compile(r'"private_key"\s*:\s*"[^"]{40,}"'),
     None),
    ('service-account private_key_id',
     re.compile(r'"private_key_id"\s*:\s*"[0-9a-f]{40}"'),
     None),
    ('GitHub token',
     re.compile(r'(?<![A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})'),
     None),
    ('Cloudflare API token or key',
     re.compile(r'\b(?:CLOUDFLARE_API_TOKEN|CLOUDFLARE_API_KEY|CF_API_TOKEN|CF_API_KEY|api_token)\b'
                r'\s*[:=]\s*["\']?([A-Za-z0-9_-]{37,})'),
     lambda m: looks_random(m.group(1))),
    ('Worker secret value (file links, decisions, newsletter)',
     re.compile(r'\b(?:ADMIN_FILE_TOKEN|DECISION_SECRET|FILE_LINK_SECRET|NEWSLETTER_SECRET)\b'
                r'\s*[:=]\s*["\'`]?([^\s"\'`;,]+)'),
     lambda m: looks_random(m.group(1))),
]

# Base64 blobs this long are decoded and checked for key material, which
# catches a base64-encoded service-account file (GOOGLE_SERVICE_ACCOUNT_B64).
BASE64_BLOB = re.compile(r'[A-Za-z0-9+/]{200,}={0,2}')
DECODED_MARKERS = (b'PRIVATE KEY-----', b'"private_key"')


def looks_random(value):
    """True for a long value that looks generated rather than typed as a placeholder."""
    if len(value) < 24 or not re.fullmatch(r'[A-Za-z0-9+/=_.-]+', value):
        return False
    lower = value.lower()
    if any(word in lower for word in PLACEHOLDER_WORDS):
        return False
    # Three or more hyphen-separated words read like prose ("a-long-string").
    if len([p for p in re.split(r'[-_.]', value) if re.fullmatch(r'[A-Za-z]{3,}', p)]) >= 3:
        return False
    return bool(re.search(r'[0-9]', value) and re.search(r'[A-Za-z]', value))


def shorten(text):
    text = text.replace('\n', ' ')
    return text[:12] + '…' if len(text) > 12 else text


def listed_files(root):
    """Tracked files in a git checkout, otherwise every file below root."""
    try:
        out = subprocess.run(['git', '-C', str(root), 'ls-files', '-z'],
                             capture_output=True, check=True).stdout
        inside = subprocess.run(['git', '-C', str(root), 'rev-parse', '--show-prefix'],
                                capture_output=True, check=True, text=True).stdout.strip()
        if inside:  # root is a subfolder of some other repository: walk it instead
            raise subprocess.CalledProcessError(1, 'git')
        return [p for p in out.decode('utf-8').split('\0') if p]
    except (OSError, subprocess.CalledProcessError):
        files = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in SKIP_PARTS]
            for name in filenames:
                files.append(pathlib.Path(dirpath, name).relative_to(root).as_posix())
        return sorted(files)


def scan_text(rel, text):
    findings = []
    if rel == 'package-lock.json' or rel.endswith('/package-lock.json'):
        text = re.sub(r'"integrity"\s*:\s*"[^"]*"', '"integrity": ""', text)

    def line_of(pos):
        return text.count('\n', 0, pos) + 1

    for name, pattern, accept in RULES:
        for m in pattern.finditer(text):
            if accept is None or accept(m):
                findings.append((rel, line_of(m.start()), name, shorten(m.group(0))))
    for m in BASE64_BLOB.finditer(text):
        blob = m.group(0)
        blob = blob[:len(blob) - len(blob) % 4]
        try:
            decoded = base64.b64decode(blob, validate=True)
        except (binascii.Error, ValueError):
            continue
        if any(marker in decoded for marker in DECODED_MARKERS):
            findings.append((rel, line_of(m.start()), 'base64-encoded private key', shorten(blob)))
    return findings


def scan(root):
    root = pathlib.Path(root)
    findings = []
    for rel in listed_files(root):
        if rel.startswith(SKIP_DIRS) or SKIP_PARTS.intersection(rel.split('/')):
            continue
        path = root / rel
        if not path.is_file() or path.is_symlink():
            continue
        data = path.read_bytes()
        if b'\0' in data[:8192]:  # binary file (image, font)
            continue
        findings.extend(scan_text(rel, data.decode('utf-8', errors='replace')))
    return findings


def main(argv):
    if len(argv) > 2:
        print('usage: python3 build/check_secrets.py [DIRECTORY]', file=sys.stderr)
        return 2
    root = pathlib.Path(argv[1]) if len(argv) == 2 else ROOT
    if not root.is_dir():
        print(f'not a directory: {root}', file=sys.stderr)
        return 2
    findings = scan(root)
    for rel, line, name, excerpt in findings:
        print(f'{rel}:{line}: possible {name}: {excerpt}')
    if findings:
        print(f'\n{len(findings)} possible secret(s) found. Remove them from the commit, '
              'and rotate any real key that was pushed: deleting it later does not '
              'remove it from git history.', file=sys.stderr)
        return 1
    print('No secrets found.')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
