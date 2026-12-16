// Writes data/atlas.json, data/archive.json and content-review.md from content.mjs + evidence.json
import { readFileSync, writeFileSync } from 'node:fs';
import { START, archive, atlas } from './content.mjs';

process.chdir(import.meta.dirname);
const root = '../..';
const evidence = JSON.parse(readFileSync('evidence.json', 'utf8'));
const extra = JSON.parse(readFileSync('extra.json', 'utf8'));
const wiki = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%28/g, '(').replace(/%29/g, ')')}`;
// "sfn|Derocher|2012|pp=7–8" → "Derocher 2012, pp. 7–8"; a cite title stays as it is
const citation = (raw) => {
  const parts = raw.replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/''/g, '').split('|').map((p) => p.trim()).filter(Boolean);
  if (!/^(sfnp?|harvnb)$/i.test(parts[0])) return parts.join(', ');
  // authors up to the year; drop quotes and locators after it
  const year = parts.findIndex((p) => /^\d{4}[a-z]?$/.test(p));
  const names = parts.slice(1, year < 0 ? undefined : year + 1).filter((p) => !p.includes('='));
  const page = parts.find((p) => /^pp?=/.test(p))?.replace(/^(pp?)=/, '$1. ').replace(/ndash/g, '–').split(/\s*"/)[0];
  return `Book: ${names.join(' ')}${page ? `, ${page}` : ''}`;
};
// mulberry32, seeded with an FNV-1a hash of the text
const random = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
};
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const review = ['# Truedle: content review', '', 'Each statement with the sentence that proves or refutes it (from Wikipedia) and its sources.', 'The first source is the Wikipedia article, the second the source Wikipedia cites for that sentence.', ''];
for (const [mode, cases] of Object.entries({ atlas, archive })) {
  const games = cases.map((c, i) => {
    const date = addDays(START, i);
    const statements = c.map(([answer, difficulty, text, reveal, funFact]) => ({ text, answer, difficulty, reveal, funFact }));
    const withSources = statements.map((s, k) => {
      const found = evidence[mode][i][k];
      const cited = !found.source || found.source.includes('wikipedia.org') || extra.noCite.includes(found.title) ? [] : [found.source.startsWith('cited:') ? citation(found.source.slice(7)) : found.source];
      const sources = [...new Set([wiki(found.title), ...cited, ...(extra[found.title]?.urls ?? [])])].map((u) => extra.urlFix[u] ?? u);
      const { id, explainerLong, ...rest } = s;
      return { ...rest, sources, found };
    });
    // Neither position nor difficulty may hint at the answer: in 2 of 5 cases the easiest statement is false,
    // in another 2 of 5 the hardest, and the order is shuffled with a seed from the date.
    const turn = (i + (mode === 'archive' ? 2 : 0)) % 5;
    const pick = (wantFalse, not) => withSources.find((s) => s !== not && s.answer !== wantFalse) ?? withSources.find((s) => s !== not);
    const easy = pick([0, 2].includes(turn));
    const hard = pick([1, 3].includes(turn), easy);
    for (const s of withSources) s.difficulty = s === easy ? 1 : s === hard ? 3 : 2;
    const rand = random(`${mode}:${date}`);
    for (let k = withSources.length - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1));
      [withSources[k], withSources[j]] = [withSources[j], withSources[k]];
    }
    return {
      mode, date, caseNumber: i + 1,
      statements: withSources.map((s, k) => ({ id: `${mode}-${String(i + 1).padStart(3, '0')}-${k + 1}`, ...s })),
    };
  });
  writeFileSync(`${root}/data/${mode}.json`, JSON.stringify(games, (k, v) => (k === 'found' ? undefined : v), 2) + '\n');

  review.push(`## ${mode === 'atlas' ? 'Atlas' : 'Archive'}`, '');
  games.forEach((g, i) => {
    review.push(`### Case #${g.caseNumber} · ${g.date}`, '');
    g.statements.forEach((s, k) => {
      const { found } = s;
      // Infobox snippets and unrelated sentences say nothing to a reader: the map check stands instead
      const mapOnly = extra[found.title]?.note && (found.sentence?.startsWith('wikitext:') || extra.noCite.includes(found.title));
      const sentence = found.sentence?.replace(/\s+/g, ' ').replace(/^=+[^=]+=+\s*/, '');
      review.push(`${k + 1}. **${s.answer ? 'TRUE' : 'FALSE'}** (difficulty ${s.difficulty}): ${s.text}`,
        `   - Reveal: ${s.reveal} Fun fact: ${s.funFact}`,
        ...(mapOnly ? [] : [`   - Evidence (Wikipedia): “${sentence ?? 'not found'}”`]),
        ...(found.source?.startsWith('cited:') && !extra.noCite.includes(found.title) ? [`   - Wikipedia cites: ${s.sources[1]}`] : []),
        ...(extra[found.title]?.note ? [`   - ${extra[found.title].note}`] : []),
        `   - Sources: ${s.sources.join(' · ')}`);
    });
    review.push('');
  });
}
writeFileSync(`${root}/content-review.md`, review.join('\n'));
console.log('written');
