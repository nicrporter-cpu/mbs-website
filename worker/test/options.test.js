// Keeps src/lib/options.js identical to the dropdowns in screens/data.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { UNIVERSITIES, LEVELS, LANGUAGES, STUDY_PROGRAMS, CONTACT_ROLES } from '../src/lib/options.js';

function loadContent() {
  const window = {
    location: { hostname: 'localhost' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia: () => ({ matches: false }),
    document: { documentElement: { classList: { add() {} } } }
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(fs.readFileSync(new URL('../../screens/data.js', import.meta.url), 'utf8'), window);
  return window.MBS_CONTENT;
}

const sorted = list => [...new Set(list)].sort();

test('dropdown values match screens/data.js in both languages', () => {
  const C = loadContent();
  const both = pick => sorted(['en', 'de'].flatMap(lang => pick(C[lang])));
  assert.deepEqual(sorted(UNIVERSITIES), both(c => c.universities));
  assert.deepEqual(sorted(LEVELS), both(c => c.join.levels));
  assert.deepEqual(sorted(LANGUAGES), both(c => c.join.languages));
  assert.deepEqual(sorted(STUDY_PROGRAMS), both(c => [...c.join.studyPrograms.flatMap(g => g.items), c.join.studyProgramOther]));
  assert.deepEqual(sorted(CONTACT_ROLES), both(c => c.contact.roles.map(r => r.v)));
});
