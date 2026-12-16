# Content pipeline

Writes the daily cases in `data/atlas.json` and `data/archive.json`, and the review list `content-review.md`.

1. **Write** the statements in `content.mjs`: one case per day from `START`, five rows each:
   `[answer, difficulty, text, reveal, funFact, wikipedia title, regex that finds the evidence in the article]`.
   Rules: 1–4 false per case, difficulty mix 1/2/2/2/3, obscure and absurd facts. False statements twist one
   detail of a real story; nothing famous, no wording that gives the answer away.
2. **Verify**: `node verify.mjs` fetches each Wikipedia article (cached in `cache/wiki/`), finds the evidence
   sentence with the regex and the source Wikipedia cites for it, and writes `evidence.json`.
   Read every evidence sentence: the regex can match the wrong passage.
3. **Second sources**: true statements need two. `extra.json` adds URLs or a note per Wikipedia title,
   `noCite` lists titles whose cited footnote is unrelated, `urlFix` maps dead links to archived copies.
4. **Build**: `node build.mjs` writes the data and the review list. It sets difficulties and shuffles the order
   per day, so neither position nor difficulty hints at the answer.
5. **Check**: `node check.mjs` (no fixed answer pattern may beat "all true" by much), then `node --test` in the
   project root.
