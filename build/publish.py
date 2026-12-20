#!/usr/bin/env python3
"""Copy the files visitors need into _site/, and nothing else.

The repo is public either way; this keeps the website's domain to the website.
Repo internals (worker/, build/, screens/*.jsx, *.md, .claude/, dist/) stay in
the repo and are never published.

What gets copied:

  * every page build.py writes (PAGES and the 404 page),
  * every local file those pages reference: src/href attributes, url() in
    inline styles and <style>, quoted file paths in the page's own scripts,
    and, followed recursively, url() and @import in the stylesheets and quoted
    file paths in first-party scripts (site.js, screens/*.js),
  * the few files in ALWAYS that no page links to.

A referenced file that does not exist stops the run with a list of what is
missing, so a broken link fails here rather than on the live site.

vendor/ and design-system/_ds_bundle.js are copied when a page loads them but
not scanned: they are third-party code that loads nothing itself (see README),
and their minified text is full of strings that look like paths.

Run after build.py:  python3 build/build.py && python3 build/publish.py
"""

import html.parser
import pathlib
import posixpath
import re
import shutil
import sys
import urllib.parse

sys.dont_write_bytecode = True  # keep build/__pycache__ out of the working tree
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build  # noqa: E402  (same folder; gives PAGES, ERROR_PAGE, ROOT)

ROOT = build.ROOT
OUT = ROOT / '_site'

# Published although no page links to them: (source in the repo, path in _site).
ALWAYS = [
    ('CNAME', 'CNAME'),          # custom domain, read by Pages on branch deploys
    ('site.css', 'site.css'),
    ('site.js', 'site.js'),
    # The SIL Open Font License asks that the licence travel with every copy of
    # the fonts in fonts/fonts.css. Served as plain text, not as .md.
    ('THIRD_PARTY_NOTICES.md', 'third-party-notices.txt'),
]

# Loaded by pages but not scanned for further references (see docstring).
NO_SCAN = re.compile(r'^(vendor/|design-system/_ds_bundle\.js$)')

# Never published, whatever references them. A match stops the run.
FORBIDDEN = re.compile(
    r'(^|/)(worker|build|dist|node_modules|\.claude|\.git|\.github|\.impeccable)/'
    r'|\.(jsx|md|py|sh|toml|gs|lock)$|(^|/)\.[^/]+$|(^|/)package(-lock)?\.json$')

URL_ATTRS = {'src', 'href', 'poster', 'data'}
CSS_URL = re.compile(r'url\(\s*([\'"]?)([^\'")]+)\1\s*\)', re.I)
# url(...) inside a script's string, as in style={{ backgroundImage: 'url(a.jpg)' }}.
# Lower case and not part of a longer name, so `new URL(location.href)` is not one.
JS_CSS_URL = re.compile(r'(?<![\w.$])url\(\s*([\'"]?)([^\'")\s+]+)\1\s*\)')
CSS_IMPORT = re.compile(r'@import\s+([\'"])([^\'"]+)\1', re.I)
# A quoted string in a script that names a file: an optional leading slash,
# path segments, and a file extension. Anything with a scheme is skipped later.
JS_PATH = re.compile(
    r'([\'"`])(/?(?:[\w.-]+/)*[\w.-]+\.'
    r'(?:png|jpe?g|gif|svg|webp|avif|ico|css|js|json|woff2?|ttf|otf|pdf|txt|xml|mp4|webm))'
    r'(?:[?#][^\'"`\s]*)?\1')


class Refs(html.parser.HTMLParser):
    """Collect URL attributes, inline CSS and inline script text from one page."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.urls, self.css, self.js = [], [], []
        self._in = None

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if value is None:
                continue
            if name in URL_ATTRS:
                self.urls.append(value)
            elif name == 'srcset':
                self.urls += [c.strip().split()[0] for c in value.split(',') if c.strip()]
            elif name == 'style':
                self.css.append(value)
        has_src = any(n == 'src' for n, _ in attrs)
        self._in = tag if tag == 'style' or (tag == 'script' and not has_src) else None

    def handle_endtag(self, tag):
        self._in = None

    def handle_data(self, data):
        if self._in == 'style':
            self.css.append(data)
        elif self._in == 'script':
            self.js.append(data)


def url_of(rel):
    """Site URL path of a repo file: about/index.html -> /about/index.html."""
    return '/' + rel


def resolve(ref, base_url):
    """Repo-relative file path a reference points to, or None if it is not a local file."""
    ref = ref.strip()
    if not ref or ref.startswith(('#', 'data:', 'mailto:', 'tel:', 'javascript:', '//')):
        return None
    if re.match(r'^[a-z][a-z0-9+.-]*:', ref, re.I):
        return None  # https:, http:, ... : not ours
    path = urllib.parse.urlsplit(urllib.parse.urljoin('https://site.invalid' + base_url, ref)).path
    path = posixpath.normpath(urllib.parse.unquote(path)) + ('/' if path.endswith('/') else '')
    if path.startswith('/..') or not path.startswith('/'):
        return ('..', ref)
    rel = path.lstrip('/')
    if rel == '' or rel.endswith('/'):
        rel += 'index.html'
    elif (ROOT / rel).is_dir():
        rel += '/index.html'
    return rel


def collect():
    pages = [p[0] for p in build.PAGES] + [build.ERROR_PAGE]
    files = {src: dst for src, dst in ALWAYS}
    for page in pages:
        files[page] = page
    missing = []          # (referenced file, where)
    queue = []            # (repo file, how to scan it, base URL for relative refs)

    def add(rel, where, base_url):
        if rel is None:
            return
        if isinstance(rel, tuple):
            missing.append((f'{rel[1]} (outside the site)', where))
            return
        if not (ROOT / rel).is_file():
            missing.append((rel, where))
            return
        files.setdefault(rel, rel)
        if rel.endswith('.css'):
            queue.append((rel, 'css', url_of(rel)))
        elif rel.endswith('.js') and not NO_SCAN.match(rel):
            queue.append((rel, 'js', base_url))

    for page in pages:
        if not (ROOT / page).is_file():
            missing.append((page, 'build.py (run python3 build/build.py first)'))
            continue
        parser = Refs()
        parser.feed((ROOT / page).read_text(encoding='utf-8'))
        base = url_of(page)
        for ref in parser.urls:
            add(resolve(ref, base), page, base)
        for text in parser.css:
            for m in CSS_URL.finditer(text):
                add(resolve(m.group(2), base), page, base)
        for text in parser.js:
            for m in JS_PATH.finditer(text):
                add(resolve(m.group(2), base), page + ' (script)', base)
            for m in JS_CSS_URL.finditer(text):
                add(resolve(m.group(2), base), page + ' (script)', base)

    seen = set()
    while queue:
        rel, kind, base = queue.pop()
        if (rel, base) in seen:
            continue
        seen.add((rel, base))
        text = (ROOT / rel).read_text(encoding='utf-8')
        if kind == 'css':
            for rx in (CSS_URL, CSS_IMPORT):
                for m in rx.finditer(text):
                    add(resolve(m.group(2), base), rel, base)
        else:
            # Relative paths in a shared script resolve against the page that
            # runs it; base is that page's URL.
            for m in JS_PATH.finditer(text):
                add(resolve(m.group(2), base), rel, base)
            for m in JS_CSS_URL.finditer(text):
                add(resolve(m.group(2), base), rel, base)
    return files, missing


def main():
    files, missing = collect()
    if missing:
        lines = sorted({f'{rel}  (referenced from {where})' for rel, where in missing})
        sys.exit('publish.py: referenced files are missing, _site/ was not updated:\n  - '
                 + '\n  - '.join(lines))
    bad = sorted(src for src in files if FORBIDDEN.search(src) and (src, files[src]) not in ALWAYS)
    if bad:
        sys.exit('publish.py: these must never be published, _site/ was not updated:\n  - '
                 + '\n  - '.join(bad))

    if OUT.exists():
        shutil.rmtree(OUT)
    total = 0
    for src, dst in sorted(files.items(), key=lambda kv: kv[1]):
        target = OUT / dst
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / src, target)
        size = target.stat().st_size
        total += size
        print(f'{dst:<44} {size:>9} bytes')
    print(f'{len(files)} files, {total} bytes in {OUT.relative_to(ROOT)}/')


if __name__ == '__main__':
    main()
