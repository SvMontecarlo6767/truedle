// Run with: node --test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dayBefore, dayKey, score, scoreRow, shareText, streak, withRanks } from '../src/game.js';

const load = (mode) => JSON.parse(readFileSync(new URL(`../data/${mode}.json`, import.meta.url)));
const game = (date) => ({ date, caseNumber: 7, statements: [true, false, true].map((answer) => ({ answer })) });
const done = { picks: [true, true, true], live: true };

test('days follow local time and survive month, year and leap borders', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
  assert.equal(dayBefore('2028-03-01'), '2028-02-29');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
});

test('streak', () => {
  const games = ['2026-12-09', '2026-12-10', '2026-12-11'].map(game);
  const all = { '2026-12-09': done, '2026-12-10': done, '2026-12-11': done };
  assert.equal(streak(games, all, '2026-12-11'), 3);
  assert.equal(streak(games, { ...all, '2026-12-11': undefined }, '2026-12-11'), 2, 'today still open');
  assert.equal(streak(games, { ...all, '2026-12-10': { ...done, live: false } }, '2026-12-11'), 1, 'replayed past case does not count');
  assert.equal(streak(games, { ...all, '2026-12-11': { picks: [true], live: true } }, '2026-12-11'), 2, 'unfinished');
  assert.equal(streak(games, all, '2026-12-13'), 0, 'missed a day');
});

test('score and share text', () => {
  const g = game('2026-12-11');
  assert.equal(score(g, done.picks), 2);
  assert.equal(shareText('NAME', 'Atlas', g, done.picks, 'https://x'), 'NAME Atlas · Case #7\n🟩🟥🟩 2/3\nhttps://x');
});

test('equal points share a rank', () => {
  assert.deepEqual(withRanks([5, 5, 3, 3, 1].map((points) => ({ points }))).map((r) => r.rank), [1, 1, 3, 3, 5]);
  assert.deepEqual(withRanks([]), []);
});

test('score row only contains finished cases started on their own day', () => {
  const day = '2026-12-11';
  const games = { atlas: [game(day)], archive: [game(day)] };
  assert.equal(scoreRow('Al', games, {}, day), null);
  assert.equal(scoreRow('Al', games, { atlas: { [day]: { ...done, live: false } } }, day), null);
  assert.deepEqual(scoreRow('Al', games, { atlas: { [day]: done }, archive: { [day]: { picks: [true], live: true } } }, day),
    { name: 'Al', group: '', total: 2, atlas: 2, atlasMarks: [true, false, true] });
  assert.equal(scoreRow('Al', games, { atlas: { [day]: done }, archive: { [day]: done } }, day).total, 4);
});

for (const mode of ['atlas', 'archive']) {
  test(`${mode}.json follows the content rules`, () => {
    const games = load(mode);
    const ids = games.flatMap((g) => g.statements.map((s) => s.id));
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    games.forEach((g, i) => {
      assert.equal(g.mode, mode);
      assert.match(g.date, /^\d{4}-\d\d-\d\d$/);
      if (i) {
        assert.equal(dayBefore(g.date), games[i - 1].date, 'one case per day, in order');
        assert.equal(g.caseNumber, games[i - 1].caseNumber + 1);
      }
      assert.equal(g.statements.length, 5);
      const lies = g.statements.filter((s) => s.answer === false).length;
      assert.ok(lies >= 1 && lies <= 4, `${g.date}: ${lies} false statements`);
      for (const s of g.statements) {
        assert.equal(typeof s.answer, 'boolean');
        assert.ok([1, 2, 3].includes(s.difficulty), s.id);
        for (const field of ['id', 'text', 'reveal', 'funFact']) assert.ok(s[field], `${s.id} ${field}`);
        assert.ok(s.sources.length >= (s.answer ? 2 : 1), `${s.id}: true statements need two sources`);
      }
    });
  });
}
