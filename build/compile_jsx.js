#!/usr/bin/env node
/* Compile JSX to plain JavaScript for build/build.py and build/build_single.py.
 *
 * Reads a JSON list of {"name": ..., "code": ...} on stdin and writes the list of
 * compiled sources, in the same order, as JSON on stdout. Uses the vendored
 * Babel standalone (vendor/babel.min.js), so the build needs Node but no npm
 * packages.
 *
 * Only JSX is transformed (classic runtime: React.createElement, React is a
 * global). Everything else is left as written, which targets current browsers.
 * The code is parsed as a classic script, since that is how the page runs it.
 *
 * Not meant to be run by hand: python3 build/build.py calls it.
 */

'use strict';

const path = require('path');
const Babel = require(path.join(__dirname, '..', 'vendor', 'babel.min.js'));

const OPTIONS = {
  presets: [['react', { runtime: 'classic', useSpread: true }]],
  sourceType: 'script',
  comments: false,
  babelrc: false,
  configFile: false,
};

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  const out = [];
  for (const { name, code } of JSON.parse(input)) {
    try {
      out.push(Babel.transform(code, { ...OPTIONS, filename: name }).code);
    } catch (e) {
      process.stderr.write(`${name}: ${e.message}\n`);
      process.exit(1);
    }
  }
  process.stdout.write(JSON.stringify(out));
});
