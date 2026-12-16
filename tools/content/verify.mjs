// For each statement: find the evidence sentence in the Wikipedia article and the source Wikipedia cites for it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
process.chdir(import.meta.dirname);
import { archive, atlas } from './content.mjs';

const UA = { 'User-Agent': 'truedle-content-check/1.0 (fact checking script)' };
const pages = new Map();

let queue = Promise.resolve();
async function wikitext(title) {
  const file = 'cache/wiki/' + encodeURIComponent(title) + '.txt';
  if (existsSync(file)) return readFileSync(file, 'utf8') || null;
  if (!pages.has(title)) {
    pages.set(title, queue = queue.then(async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const r = await fetch(`https://en.wikipedia.org/w/api.php?action=parse&format=json&prop=wikitext&redirects=1&page=${encodeURIComponent(title)}`, { headers: UA });
        const body = await r.text();
        if (body.startsWith('{')) { const t = JSON.parse(body).parse?.wikitext['*'] ?? ''; writeFileSync(file, t); return t || null; }
        await new Promise((d) => setTimeout(d, 15000 * (attempt + 1)));
      }
      throw new Error('rate limited: ' + title);
    }).finally(() => new Promise((d) => setTimeout(d, 1200))));
  }
  return pages.get(title);
}

const plain = (s) => s
  .replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '')
  .replace(/\{\{(convert|cvt)\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, '$2 $3')
  .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '');

function refUrl(text, named) {
  const ref = text.match(/<ref(?:\s+name\s*=\s*"?([^">/]+?)"?)?\s*(\/>|>([\s\S]*?)<\/ref>)|\{\{(?:sfn|sfnp|harvnb|r)\|[^}]*\}\}/i);
  if (!ref) return null;
  if (!ref[2]) {
    const r = ref[0].match(/^\{\{r\|([^|}]+)/i);
    if (!r) return 'cited: ' + ref[0].replace(/[{}]/g, '');
    return refUrl(`<ref name="${r[1]}" />`, named);
  }
  const body = ref[3] ?? named.get(ref[1]?.trim()) ?? '';
  const url = body.match(/url\s*=\s*(https?:\/\/[^\s|}]+)/i)?.[1] ?? body.match(/\[(https?:\/\/[^\s\]]+)/)?.[1];
  if (url) return url;
  const t = body.match(/title\s*=\s*([^|}]+)/i)?.[1]?.trim();
  return t ? 'cited: ' + t : body.trim() ? 'cited: ' + body.replace(/[{}]/g, '').slice(0, 120) : null;
}

async function check(title, pattern) {
  const text = await wikitext(title);
  if (!text) return { title, error: 'page not found' };
  const named = new Map([...text.matchAll(/<ref\s+name\s*=\s*"?([^">/]+?)"?\s*>([\s\S]*?)<\/ref>/g)].map((m) => [m[1].trim(), m[2]]));
  const paragraphs = text.split(/\n\s*\n|\n(?=[=*|])/);
  const re = new RegExp(pattern, 'i');
  let first = null;
  for (const raw of paragraphs) {
    const clean = plain(raw);
    const hit = clean.match(re);
    if (!hit) continue;
    // The sentence around the hit, and the first cited source after the hit in the raw text
    const start = Math.max(clean.lastIndexOf('. ', hit.index) + 2, hit.index - 260, 0);
    const endDot = clean.indexOf('. ', hit.index + hit[0].length);
    const sentence = clean.slice(start, endDot < 0 ? hit.index + 260 : Math.min(endDot + 1, hit.index + 320)).trim();
    const rawHit = raw.search(new RegExp(hit[0].slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    const source = refUrl(raw.slice(Math.max(rawHit, 0)), named) ?? refUrl(raw, named);
    if (source) return { title, sentence, source };
    first ??= { title, sentence, source: null };
  }
  if (first) return first;
  // Infobox values and footnotes are stripped from the clean text: search the raw wikitext
  const hit = text.match(re);
  if (!hit) return { title, error: `no match for /${pattern}/` };
  const sentence = 'wikitext: ' + text.slice(Math.max(hit.index - 120, 0), hit.index + 200).replace(/\s+/g, ' ');
  return { title, sentence, source: refUrl(text.slice(hit.index), named) };
}

const out = {};
for (const [mode, cases] of Object.entries({ atlas, archive })) {
  out[mode] = await Promise.all(cases.map((rows) => Promise.all(rows.map(([, , , , , title, pattern]) => check(title, pattern)))));
}
writeFileSync('evidence.json', JSON.stringify(out, null, 1));
const all = Object.values(out).flat(2);
console.log(`${all.length} checked, ${all.filter((r) => r.error).length} without evidence, ${all.filter((r) => !r.error && !r.source).length} without cited source`);
for (const [mode, cases] of Object.entries(out)) cases.forEach((c, i) => c.forEach((r, k) => {
  if (r.error || !r.source) console.log(mode, i + 1, k + 1, r.title, '→', r.error ?? 'no source');
}));
