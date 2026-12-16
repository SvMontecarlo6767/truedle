// Which statements fooled the most players? Usage: node tools/stats.mjs 2026-12-11
import { readFileSync } from 'node:fs';
import { FIREBASE } from '../config.js';

const day = process.argv[2];
if (!/^\d{4}-\d\d-\d\d$/.test(day ?? '')) throw new Error('Usage: node tools/stats.mjs YYYY-MM-DD');

const players = [];
let token = '';
do {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents/days/${day}/scores?pageSize=300&pageToken=${token}`;
  const response = await fetch(url);
  const page = await response.json();
  if (!response.ok) throw new Error(page.error.message);
  players.push(...(page.documents ?? []).map((doc) => doc.fields));
  token = page.nextPageToken ?? '';
} while (token);

const table = ['atlas', 'archive'].flatMap((mode) => {
  const games = JSON.parse(readFileSync(new URL(`../data/${mode}.json`, import.meta.url)));
  const answers = players.flatMap((p) => p[`${mode}Marks`]?.arrayValue.values ?? []).map((v) => v.booleanValue);
  return (games.find((g) => g.date === day)?.statements ?? []).map((s, i) => {
    const marks = answers.filter((_, k) => k % 5 === i);
    const wrong = marks.filter((ok) => !ok).length;
    return { id: s.id, wrong, players: marks.length, 'wrong %': marks.length ? Math.round((wrong / marks.length) * 100) : null, statement: s.text };
  });
});
console.log(`${day}: ${players.length} players`);
console.table(table.sort((a, b) => b['wrong %'] - a['wrong %']));
