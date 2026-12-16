// Self-check: no fixed answer pattern, position or difficulty should predict the answers.
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
for (const mode of ['atlas', 'archive']) {
  const games = JSON.parse(readFileSync(`${import.meta.dirname}/../../data/${mode}.json`, 'utf8'));
  const total = games.length * 5;
  let best = 0, bestPattern = '';
  for (let p = 0; p < 32; p++) {
    const score = games.reduce((n, g) => n + g.statements.filter((s, k) => s.answer === !!(p >> k & 1)).length, 0);
    if (score > best) [best, bestPattern] = [score, [0, 1, 2, 3, 4].map((k) => (p >> k & 1 ? 'T' : 'F')).join('')];
  }
  const allTrue = games.flatMap((g) => g.statements).filter((s) => s.answer).length;
  const rate = (list) => `${Math.round(100 * list.filter((s) => !s.answer).length / list.length)}%`;
  const byPos = [0, 1, 2, 3, 4].map((k) => rate(games.map((g) => g.statements[k])));
  const byDiff = [1, 2, 3].map((d) => rate(games.flatMap((g) => g.statements).filter((s) => s.difficulty === d)));
  console.log(`${mode}: best fixed pattern ${bestPattern} ${Math.round(100 * best / total)}%, all true ${Math.round(100 * allTrue / total)}%; false by position ${byPos.join(' ')}; by difficulty ${byDiff.join(' ')}`);
  assert.ok(best / total <= allTrue / total + 0.08, `${mode}: a fixed pattern beats "all true" by too much`);
}
