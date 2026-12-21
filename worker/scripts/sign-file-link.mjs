#!/usr/bin/env node
// Issues a fresh signed link for a file that is already stored, e.g. to
// replace an old ?token= link in the Sheet or one that has expired.
//
//   read -rs FILE_LINK_SECRET && export FILE_LINK_SECRET   # paste, then Enter
//   node scripts/sign-file-link.mjs '<old link or file key>' [--base <worker origin>] [--days <n>]
//
// The secret is read from the FILE_LINK_SECRET environment variable only,
// never from the command line, so it doesn't end up in the shell history.
// It must be the same value as the Worker's FILE_LINK_SECRET.
// Given an old link, the new link uses the same Worker origin; given a bare
// key, --base is required. --days defaults to FILE_LINK_DAYS in wrangler.toml
// and can't be higher. The script prints the link and nothing else. It does
// not check that the file exists and makes no network calls.

import fs from 'node:fs';
import { FILE_KEY_RE } from '../src/lib/files.js';
import { signFileLink, secretUsable, linkDays, MIN_SECRET_LENGTH } from '../src/lib/filelink.js';

function fail(message) {
  process.stderr.write(`sign-file-link: ${message}\n`);
  process.exit(1);
}

function configuredDays() {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const match = toml.match(/^FILE_LINK_DAYS\s*=\s*"?(\d+)"?/m);
  return linkDays(match ? match[1] : undefined);
}

function parseArgs(argv) {
  const out = { input: null, base: null, days: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base' || arg === '--days') {
      if (i + 1 >= argv.length) fail(`${arg} needs a value`);
      out[arg.slice(2)] = argv[++i];
    } else if (arg.startsWith('-')) {
      fail(`unknown option ${arg}. The secret is read from FILE_LINK_SECRET, never from arguments.`);
    } else if (out.input === null) {
      out.input = arg;
    } else {
      fail('give exactly one link or file key');
    }
  }
  if (out.input === null) fail('usage: node scripts/sign-file-link.mjs <old link or file key> [--base <worker origin>] [--days <n>]');
  return out;
}

function workerOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch (e) {
    fail('--base must be a URL such as https://mbs-website.<account>.workers.dev');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) fail('--base must use https');
  return url.origin;
}

// Accepts a full /files/ link (old ?token= links included) or a key, encoded or not.
function keyAndOrigin(input) {
  let raw = input.trim();
  let origin = null;
  if (/^https?:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch (e) {
      fail('the link is not a valid URL');
    }
    if (!url.pathname.startsWith('/files/')) fail('the link is not a /files/ link');
    origin = workerOrigin(url.origin);
    raw = url.pathname.slice('/files/'.length);
  }
  let key;
  try {
    key = decodeURIComponent(raw);
  } catch (e) {
    fail('the key is not validly encoded');
  }
  if (!FILE_KEY_RE.test(key)) fail('that is not the key of an uploaded file (join/<id>/cv-... or join/<id>/enrollment-...)');
  return { key, origin };
}

const args = parseArgs(process.argv.slice(2));
const secret = process.env.FILE_LINK_SECRET;
if (!secretUsable(secret)) fail(`set FILE_LINK_SECRET (at least ${MIN_SECRET_LENGTH} characters) in the environment`);

const { key, origin } = keyAndOrigin(args.input);
const base = args.base ? workerOrigin(args.base) : origin;
if (!base) fail('give --base with the Worker origin when signing a bare key');

const maxDays = configuredDays();
let days = maxDays;
if (args.days !== null) {
  if (!/^[0-9]{1,4}$/.test(args.days) || Number(args.days) < 1 || Number(args.days) > maxDays) {
    fail(`--days must be a whole number from 1 to ${maxDays} (FILE_LINK_DAYS)`);
  }
  days = Number(args.days);
}

process.stdout.write(`${await signFileLink(secret, base, key, { days })}\n`);
