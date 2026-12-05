# Vendored agent skills

Copied from upstream at the pinned SHA; folder renamed to the id. Only text files (.md, .yaml/.yml, .json, .csv, .py, .js, .ts, .sh, .txt) up to 500 KB were kept. Local edits are listed below. `terminal-browser` is intentionally not vendored.

| id | upstream repo | SHA | source path | files skipped (and why) |
|---|---|---|---|---|
| ponytail | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail` | none |
| ponytail-review | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail-review` | none |
| ponytail-audit | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail-audit` | none |
| ponytail-debt | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail-debt` | none |
| ponytail-gain | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail-gain` | none |
| ponytail-help | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | `skills/ponytail-help` | none |
| egm-lite | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-lite` | image/font/video/archive: `assets/icon.svg` |
| egm-brainstorm | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-brainstorm` | image/font/video/archive: `assets/icon.svg` |
| egm-draft | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-draft` | image/font/video/archive: `assets/icon.svg` |
| egm-review | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-review` | image/font/video/archive: `assets/icon.svg` |
| egm-review-loop | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-review-loop` | image/font/video/archive: `assets/icon.svg` |
| egm-resolve | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-resolve` | image/font/video/archive: `assets/icon.svg` |
| egm-drift-report | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-drift-report` | image/font/video/archive: `assets/icon.svg` |
| egm-bootstrap | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | `22845e3` | `skills/egm-bootstrap` | image/font/video/archive: `assets/icon.svg` |
| unslop | [heydamir/unslop](https://github.com/heydamir/unslop) | `8091f22` | `skills/unslop` | not an allowlisted text type: `scripts/story.mjs`, `scripts/story-path.mjs`, `scripts/snapshot.mjs`; image/font/video/archive: 5 files (5 .webp) |
| impeccable | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | `c709980` | `.agents/skills/impeccable` | not an allowlisted text type: 8 files (5 .toml, 1 impeccable, 1 VERSION, 1 .cmd); over 500 KB: `scripts/live-browser.js (553 KB)`, `scripts/data/font-index.json (1074 KB)` |
| design-taste-frontend | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `952435f` | `skills/taste-skill` | not an allowlisted text type: 231 files (127 .html, 84 .css, 20 .mjs); image/font/video/archive: 1109 files (958 .svg, 66 .webp, 46 .png, 39 .jpg) |
| find-skills | [vercel-labs/skills](https://github.com/vercel-labs/skills) | `71e158f` | `skills/find-skills` | none |
| scientific-writing | [K-Dense-AI/scientific-agent-skills](https://github.com/K-Dense-AI/scientific-agent-skills) | `4c84072` | `skills/scientific-writing` | none |
| ui-ux-pro-max | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/ui-ux-pro-max` | over 500 KB: `data/google-fonts.csv (729 KB)`, `data/phosphor-icons-upstream.json (804 KB)` |
| ui-styling | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/ui-styling` | not an allowlisted text type: `scripts/.coverage`; image/font/video/archive: 54 files (54 .ttf) |
| banner-design | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/banner-design` | none |
| uupm-design | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/design` | none |
| uupm-design-system | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/design-system` | not an allowlisted text type: `scripts/validate-tokens.cjs`, `scripts/embed-tokens.cjs`, `scripts/generate-tokens.cjs` |
| uupm-brand | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/brand` | not an allowlisted text type: `scripts/extract-colors.cjs`, `scripts/validate-asset.cjs`, `scripts/inject-brand-context.cjs`, `scripts/sync-brand-to-tokens.cjs` |
| uupm-slides | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `6bebbb9` | `.claude/skills/slides` | none |
| agent-reach | [Panniantong/Agent-Reach](https://github.com/Panniantong/Agent-Reach) | `8d9ecc1` | `agent_reach/skill` | none |

## Local edits

- `agent-reach/SKILL.md`: added the READ-ONLY line directly after the frontmatter.
- `name:` frontmatter renamed to match the folder: `uupm-brand`, `uupm-design`, `uupm-design-system`, `uupm-slides` (upstream `brand`, `design`, `design-system`, `slides` collide with other tools' built-in skills).
- Not vendored: `design-taste-frontend/assets/` (its .mjs scripts were skipped), and the upstream unit tests in `scripts/tests/` of ui-ux-pro-max, uupm-design, uupm-design-system, uupm-brand and ui-styling.
- The .cjs scripts in uupm-brand and uupm-design-system were skipped, so those two skills are guidance-only here.
