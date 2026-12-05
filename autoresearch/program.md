# autoresearch pilot-1: udiram/udbhavram.com

Pattern from karpathy/autoresearch: edit an allowed scope, run a fixed short eval, keep the commit only if one metric strictly improves, otherwise revert, repeat to a hard cap. You (Devin) run the loop. Nobody supervises each step, so the rules below are the whole contract.

## Skills (read each SKILL.md under `.agents/skills/` first)
- **ponytail**: lazy mode. Smallest change that could win. No refactors, no new abstractions.
- **egm-lite**: the 5-step loop for each small change, one line per step in your notes.
- **ponytail-review**: run it on your own final diff before opening the PR. Put its verdict in the PR body.
- **unslop / impeccable** for anything touching UI code. No visual regressions. Wins that change how a page looks or behaves do not count.

## Goal
Lower the **production JS+CSS payload**, without changing what the site does or shows.

## Frozen metric
`total_gzip_bytes`: the sum, over every `*.js`, `*.mjs` and `*.css` file under `dist/`, of its gzip level-9 size (Node zlib). Lower is better. Baseline at `b9c87d4`: **225586** (index JS 196425, CSS 24763, two lazy chunks 4398). Deterministic: two clean runs gave identical per-file sizes.

## Frozen eval
```
bash autoresearch/eval.sh
```
About 90 s. It runs, in order: scope check, `npm ci`, `npm run lint`, `npm run build`, a prerendered-HTML fingerprint (28 route pages, hashed asset tags stripped, must equal the baseline), `npm test` (16 test scripts), then prints one line:
`AUTORESEARCH_METRIC total_gzip_bytes=<int>`
Exit 0 = counted. Exit 2 = gate failure (status `gate_fail`). Exit 3 = scope violation (status `gate_fail`). Never edit `eval.sh`. Never run a different command to get the number.

Prerequisites (environment setup, not repo edits): Node 22, Google Chrome installed (tests launch Playwright with `channel: chrome`; set `PLAYWRIGHT_CHANNEL` if you use another channel). If the eval cannot run at iter 0, stop and report exactly why. Do not work around it.

## Allowed scope
You may edit only:
- `src/**/*.ts`
- `src/**/*.tsx`
- `src/**/*.css`
- `autoresearch/**` (log and notes only; never `eval.sh`)

Everything else is frozen, including: `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `index.html`, `public/**`, `scripts/**` (tests and build), `server.mjs`, `railway.toml`, `src/**/*.json` (content and data), `.agents/**`, `.github/**`. No new dependencies, no removed dependencies, no `eslint-disable`, `@ts-ignore`, `@ts-nocheck` or `@ts-expect-error`. The eval enforces this and fails with exit 3.

## What counts as a win
A change must leave behavior identical: same routes, same text, same data, same features, same look in light and dark. Not wins: deleting a feature, a route, a page section, an animation or an image; shortening copy; dropping a font or icon the site shows; weakening a test. Legit ideas: drop dead exports and unused code, replace a heavy import with a lighter equivalent already in the tree, lazy-load code behind an existing interaction (modal, viewer) without changing what the user sees, dedupe repeated CSS rules, collapse duplicated constants. Prefer ideas you can justify from the build output over guessing.

## Loop (max 8 iterations, then stop; no "keep going")
Setup once:
1. `git switch -c autoresearch/pilot-1` from `main`.
2. Copy `program.md`, `eval.sh`, `results.tsv` into `autoresearch/`. Commit as `autoresearch: harness`. Do not add other files.
3. **Iter 0:** run `bash autoresearch/eval.sh`. If your number differs from 225586, the environment differs (Node or OS): record your own number in the iter 0 row and use it as the baseline. If any gate fails at iter 0, stop and report.

Then for iter 1 to 8:
1. Pick ONE small idea. Write a one-line description first.
2. Edit only in-scope files.
3. Run `bash autoresearch/eval.sh` and note seconds taken.
4. Decide, no judgment calls:
   - exit non-zero: status `gate_fail`. Revert.
   - metric **strictly lower** than the current best: status `keep`. Commit only the code change (do NOT stage `results.tsv`): `autoresearch: iter N: <description> (<old> -> <new>)`. That metric becomes the current best.
   - metric equal or higher: status `revert`. Ties revert.
5. Revert with `git checkout -- src && git clean -fd src`. Never `git reset --hard` and never touch `autoresearch/results.tsv` when reverting.
6. Append one tab-separated row to `autoresearch/results.tsv` for EVERY iteration, kept or not:
   `iter  commit  metric  delta_vs_best  status  description  seconds`
   `commit` is the new short SHA for keep, or the SHA of the current best (HEAD) otherwise. `metric` is the eval value, or `NA` for `gate_fail`. `delta_vs_best` is `metric - best_before` (negative is good), or `NA`. Description is one line, no tabs.
7. If three iterations in a row fail to improve, you may still use the remaining ones, but never exceed 8. Stop early only if you have no honest idea left, and log nothing for unused iterations.

Rules: one idea per commit. Max 8 iterations total, counting reverts and gate failures. Never skip logging a failure. Never edit the metric, the eval, a test, or the baseline to make a number move.

## Finish
1. Confirm `git diff main..HEAD --name-only` lists only `src/**`-scope files plus `autoresearch/program.md`, `autoresearch/eval.sh`, `autoresearch/results.tsv`.
2. Run `bash autoresearch/eval.sh` once more on the final HEAD. The number must equal the best in `results.tsv`.
3. Run ponytail-review on `git diff main..HEAD`. Fix findings only if the fix keeps the metric at or below best, re-run eval, and log it as an iteration only if you have one left. Otherwise report the findings.
4. Commit `autoresearch/results.tsv` as `autoresearch: results`.
5. Push `autoresearch/pilot-1` and open ONE PR to `main`. Title: `autoresearch pilot-1: <baseline> -> <best> gzip bytes`. Body: the full `results.tsv` as a table, the final eval line, the ponytail-review verdict, and one line per kept change saying why behavior is unchanged.
6. Do not merge. The merge is gated by CI, secret scan and review by Brunel.
7. Reply with the PR link and the full `results.tsv`. If zero iterations kept, still open the PR with the harness and the log, and say so.
