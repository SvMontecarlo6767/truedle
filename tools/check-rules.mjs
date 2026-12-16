// Tries allowed and forbidden requests against the real project and removes its test player again.
// Usage: node tools/check-rules.mjs
import assert from 'node:assert/strict';
import { FIREBASE } from '../config.js';
import { dayBefore, dayKey } from '../src/game.js';

const post = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const account = (action, body) => post(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${FIREBASE.apiKey}`, body);
const encode = (v) => (Array.isArray(v) ? { arrayValue: { values: v.map(encode) } } : typeof v === 'boolean' ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: v } : { stringValue: v });

const { idToken, localId } = await account('signUp', { returnSecureToken: true });
assert.ok(idToken, 'anonymous sign-in works');

async function request(method, path, row, token = idToken) {
  const response = await fetch(`https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: row && JSON.stringify({ fields: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, encode(v)])) }),
  });
  return response.status;
}

let failed = 0;
async function expect(name, wanted, result) {
  const status = await result;
  if (status !== wanted) failed++;
  console.log(status === wanted ? '✓' : `✗ got ${status}, wanted ${wanted}:`, name);
}

const today = dayKey();
const at = (day, uid = localId) => `days/${day}/scores/${uid}`;
const marks = [true, true, false, true, false];
const atlas = { name: 'rules test', group: '', total: 3, atlas: 3, atlasMarks: marks };
const both = { ...atlas, total: 8, archive: 5, archiveMarks: Array(5).fill(true) };
const write = (row, day = today, uid, token) => request('PATCH', at(day, uid), row, token);

try {
  await expect('write without signing in', 403, write(atlas, today, localId, ''));
  await expect("write another player's row", 403, write(atlas, today, 'someone-else'));
  await expect('write into last week', 403, write(atlas, '2026-01-05'));
  await expect('write into the future', 403, write(atlas, '2099-01-05'));
  await expect('write to a made-up day', 403, write(atlas, 'nonsense'));
  await expect('score that does not match the marks', 403, write({ ...atlas, atlas: 5, total: 5 }));
  await expect('wrong total', 403, write({ ...atlas, total: 10 }));
  await expect('score without marks', 403, write({ name: 'x', group: '', total: 5, atlas: 5 }));
  await expect('empty name', 403, write({ ...atlas, name: '' }));
  await expect('name too long', 403, write({ ...atlas, name: 'x'.repeat(17) }));
  await expect('extra field', 403, write({ ...atlas, admin: true }));
  await expect('write outside of days/', 403, request('PATCH', 'other/doc', atlas));
  await expect('first result', 200, write(atlas));
  await expect('improve a result later', 403, write({ ...atlas, atlas: 5, total: 5, atlasMarks: Array(5).fill(true) }));
  await expect('add the second game', 200, write(both));
  await expect('drop a game again', 403, write(atlas));
  await expect('late result from yesterday', 200, write(atlas, dayBefore(today)));
  await expect('read without signing in', 200, request('GET', at(today), undefined, ''));
  await expect("delete another player's row", 403, request('DELETE', at(today, 'someone-else')));
} finally {
  await expect('delete own row', 200, request('DELETE', at(today)));
  await request('DELETE', at(dayBefore(today)));
  await account('delete', { idToken });
}
console.log(failed ? `${failed} checks failed` : 'All rules work');
process.exitCode = failed ? 1 : 0;
