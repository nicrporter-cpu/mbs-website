#!/usr/bin/env python3
"""Tests for build/check_secrets.py.

Run:  python3 -m unittest discover -s build -p 'test_*.py'

The fake keys are assembled at run time, so this file itself never matches
the scan of the real repository.
"""

import base64
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import check_secrets  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = ROOT / 'build' / 'check_secrets.py'

PEM_HEAD = '-----BEGIN ' + 'PRIVATE KEY-----'
PEM_TAIL = '-----END ' + 'PRIVATE KEY-----'
KEY_BODY = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7' * 3

FAKES = {
    'resend.env': 'RESEND_API_KEY=' + 're_' + 'Ab12Cd34_Ef56Gh78Ij90Kl12Mn34Op56',
    'key.pem': PEM_HEAD + '\n' + KEY_BODY + '\n' + PEM_TAIL + '\n',
    'sa.json': json.dumps({'type': 'service_account',
                           'private_key': PEM_HEAD + '\n' + KEY_BODY + '\n' + PEM_TAIL + '\n'}),
    'sa_id.json': '{"private_key_id": "' + '0123456789abcdef' * 2 + '01234567' + '"}',
    'ghp.txt': 'token: ' + 'ghp' + '_' + 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5',
    'pat.txt': 'github' + '_pat_' + '11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz',
    'cf.sh': 'export CLOUDFLARE_API_TOKEN=' + 'Zx9' * 13 + 'q',
    'admin.env': 'ADMIN_FILE_TOKEN=' + '3f9a1c7e5b2d8046' * 4,
    'decision.js': "env.DECISION_SECRET = '" + 'q8Rt2Lm9Vx4Np7Kw' * 3 + "';",
    'filelink.env': 'FILE_LINK_SECRET=' + '7c1e9a3f5b0d2468' * 4,
    'newsletter.env': 'NEWSLETTER_SECRET="' + 'b5e2d8a1f4c7093e' * 4 + '"',
    'b64.env': 'GOOGLE_SERVICE_ACCOUNT_B64=' + base64.b64encode(json.dumps({
        'type': 'service_account', 'client_email': 'x@y.iam.gserviceaccount.com',
        'private_key': PEM_HEAD + '\n' + KEY_BODY + '\n' + PEM_TAIL}).encode()).decode(),
}

HARMLESS = {
    # Placeholders as in worker/.dev.vars.example.
    '.dev.vars.example': (ROOT / 'worker' / '.dev.vars.example').read_text(encoding='utf-8'),
    # Code that handles keys without containing one (as in worker/src/lib/sheets.js).
    'sheets.js': ".replace(/" + PEM_HEAD + "/, '')\npemToArrayBuffer(serviceAccount.private_key)\n",
    'helpers.js': "const pem = `" + PEM_HEAD + "\\n${body}\\n" + PEM_TAIL + "`;\n",
    'names.py': 're_' + 'event_id_pattern_for_registration = 1\n',
    'short.env': 'DECISION_SECRET=short\nADMIN_FILE_TOKEN=\nFILE_LINK_SECRET=\nNEWSLETTER_SECRET=change-me\n',
    'readme.md': 'npx wrangler secret put ADMIN_FILE_TOKEN\n# openssl rand -hex 32\n',
}


class CheckSecretsTest(unittest.TestCase):
    def setUp(self):
        self.dir = pathlib.Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.dir)

    def write(self, rel, text):
        path = self.dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')

    def run_cli(self):
        return subprocess.run([sys.executable, str(SCRIPT), str(self.dir)],
                              capture_output=True, text=True)

    def test_every_fake_key_is_found(self):
        for name, text in FAKES.items():
            with self.subTest(file=name):
                findings = check_secrets.scan_text(name, text)
                self.assertTrue(findings, f'{name} was not flagged')

    def test_found_secrets_fail_the_command_and_are_not_printed_whole(self):
        for name, text in FAKES.items():
            self.write(name, text)
        result = self.run_cli()
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        for name in FAKES:
            self.assertIn(name + ':', result.stdout)
        self.assertNotIn(FAKES['admin.env'].split('=', 1)[1], result.stdout)

    def test_placeholders_and_key_handling_code_pass(self):
        for name, text in HARMLESS.items():
            self.write(name, text)
        result = self.run_cli()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_vendor_fonts_and_lockfile_integrity_are_skipped(self):
        self.write('vendor/lib.js', FAKES['ghp.txt'])
        self.write('fonts/fonts.css', FAKES['resend.env'])
        integrity = 'sha512-' + 're_' + 'Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56' + '/ghp_' + 'a' * 36 + '=='
        self.write('worker/package-lock.json', json.dumps({'integrity': integrity}))
        self.assertEqual(self.run_cli().returncode, 0)

    def test_lockfile_outside_integrity_is_still_scanned(self):
        self.write('worker/package-lock.json', json.dumps({'resolved': FAKES['ghp.txt']}))
        self.assertEqual(self.run_cli().returncode, 1)

    def test_only_tracked_files_are_scanned_in_a_git_checkout(self):
        if not shutil.which('git'):
            self.skipTest('git not installed')
        subprocess.run(['git', 'init', '-q', str(self.dir)], check=True)
        self.write('.dev.vars', FAKES['admin.env'])        # untracked, like a local .dev.vars
        self.write('tracked.txt', 'nothing here\n')
        subprocess.run(['git', '-C', str(self.dir), 'add', 'tracked.txt'], check=True)
        self.assertEqual(self.run_cli().returncode, 0)
        self.write('tracked.txt', FAKES['ghp.txt'])
        self.assertEqual(self.run_cli().returncode, 1)


if __name__ == '__main__':
    unittest.main()
