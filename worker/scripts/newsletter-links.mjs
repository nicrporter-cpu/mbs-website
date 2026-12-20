#!/usr/bin/env node
// Makes the personal unsubscribe link for each newsletter recipient. Every
// newsletter email must contain the recipient's own link (privacy notice,
// "Newsletter"); clicking it and the button on the page unsubscribes that
// address (POST /newsletter/unsubscribe).
//
//   read -rs NEWSLETTER_SECRET && export NEWSLETTER_SECRET   # paste, then Enter
//   node scripts/newsletter-links.mjs erika@example.org            # one address
//   pbpaste | node scripts/newsletter-links.mjs > links.csv        # rows copied from the Sheet
//   unset NEWSLETTER_SECRET
//
// Input: addresses as arguments, or lines on stdin, e.g. rows copied from the
// Sheet's Newsletter tab (columns A to D). In each line the first field that
// is an email address is used, and a field "de" or "en" sets the language of
// the unsubscribe page (default de). The header row, empty lines and repeated
// addresses are skipped; other skipped lines are reported by line number only.
//
// Output: CSV with the columns E-Mail and Abmeldelink, for a mail merge.
// The secret is read from NEWSLETTER_SECRET only, never from the command line,
// and must be the Worker's NEWSLETTER_SECRET. No network calls.

import fs from 'node:fs';
import { unsubscribeUrl, validAddress, secretConfigured } from '../src/lib/newsletter.js';

function fail(message) {
  process.stderr.write(`newsletter-links: ${message}\n`);
  process.exit(1);
}

function siteUrl() {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const match = toml.match(/^SITE_URL\s*=\s*"([^"]+)"/m);
  return match ? match[1] : undefined;
}

const args = process.argv.slice(2);
if (args.some(a => a.startsWith('-'))) fail('no options. The secret is read from NEWSLETTER_SECRET, never from arguments.');

const env = { NEWSLETTER_SECRET: process.env.NEWSLETTER_SECRET, SITE_URL: siteUrl() };
if (!secretConfigured(env)) fail('set NEWSLETTER_SECRET (at least 32 characters) in the environment');

const lines = args.length ? args : fs.readFileSync(0, 'utf8').split(/\r?\n/);

const out = ['E-Mail,Abmeldelink'];
const seen = new Set();
for (let i = 0; i < lines.length; i++) {
  const fields = lines[i].split(/[\t,;]/).map(f => f.trim().replace(/^"(.*)"$/, '$1'));
  if (fields.every(f => !f)) continue;
  const email = fields.find(f => validAddress(f));
  if (!email) {
    if (i === 0 && /mail/i.test(lines[i])) continue; // header row
    process.stderr.write(`newsletter-links: line ${i + 1} skipped, no valid address\n`);
    continue;
  }
  const key = email.toLowerCase();
  if (seen.has(key)) continue;
  seen.add(key);
  const lang = fields.some(f => f.toLowerCase() === 'en') ? 'en' : 'de';
  out.push(`${email},${await unsubscribeUrl(env, email, lang)}`);
}

process.stdout.write(`${out.join('\n')}\n`);
