#!/usr/bin/env bash
# FROZEN EVAL for autoresearch pilot-1 (udiram/udbhavram.com). Do not edit.
# Run from anywhere inside the repo:  bash autoresearch/eval.sh
# Prints exactly one machine-readable line on success:
#   AUTORESEARCH_METRIC total_gzip_bytes=<int>
# Exit codes: 0 ok | 2 gate failed (lint/build/tests/html fingerprint) | 3 scope violation
# Metric = sum over every *.js, *.mjs, *.css file under dist/ of gzip -9 size (node zlib, deterministic). Lower is better.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
START=$(date +%s)
BASE_REF="${AR_BASE:-origin/main}"
# Expected SHA-256 of the prerendered route HTML (28 files) with hashed script/stylesheet/modulepreload tags removed.
# It proves page content and metadata are unchanged. Measured at base b9c87d4.
EXPECTED_HTML_SHA="9fb1c3621deedd994af2e09457eaaeefbc35ac3c13a6fb5e39f7d6a3a7b6d8ae"
log() { echo "[eval] $*" >&2; }
fail() { log "GATE FAIL ($1)"; exit 2; }

# --- scope gate: only src/**/*.{ts,tsx,css} and autoresearch/** may differ from base ---
BASE=$(git merge-base HEAD "$BASE_REF") || { log "cannot resolve $BASE_REF"; exit 3; }
CHANGED=$( { git diff --name-only "$BASE"; git ls-files --others --exclude-standard; } | sort -u )
BAD=$(echo "$CHANGED" | grep -v '^$' | grep -Ev '^(src/.+\.(ts|tsx|css)|autoresearch/.+)$' || true)
if [ -n "$BAD" ]; then log "scope violation, out-of-scope files changed:"; echo "$BAD" >&2; exit 3; fi
if git diff -U0 "$BASE" -- src | grep -E '^\+' | grep -Eq 'eslint-disable|@ts-ignore|@ts-nocheck|@ts-expect-error'; then
  log "scope violation: lint/type suppression added"; exit 3
fi

# --- gates + build ---
log "npm ci";        npm ci --no-audit --no-fund >&2          || fail "npm ci"
log "lint";          npm run lint >&2                          || fail "lint"
log "build";         npm run build >&2                         || fail "build"
log "html fingerprint"
HTML_SHA=$(node --input-type=module -e '
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e => e.isDirectory() ? (e.name==="assets"?[]:walk(path.join(d,e.name))) : e.name.endsWith(".html")?[path.join(d,e.name)]:[]);
const strip = s => s
  .replace(/<script\b[^>]*\bsrc="\/assets\/[^"]*\.js"[^>]*><\/script>/g,"")
  .replace(/<link\b[^>]*\bhref="\/assets\/[^"]*\.(js|css)"[^>]*>/g,"");
const h = crypto.createHash("sha256");
for (const f of walk("dist").sort()) h.update(f+"\0"+strip(fs.readFileSync(f,"utf8"))+"\0");
console.log(h.digest("hex"));') || fail "html fingerprint"
[ "$HTML_SHA" = "$EXPECTED_HTML_SHA" ] || { log "html sha $HTML_SHA != $EXPECTED_HTML_SHA"; fail "prerendered HTML content changed"; }
log "tests";        npm test >&2                              || fail "tests"

# --- metric (only reached when every gate passed) ---
METRIC=$(node --input-type=module -e '
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib";
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e => e.isDirectory()?walk(path.join(d,e.name)):/\.(js|mjs|css)$/.test(e.name)?[path.join(d,e.name)]:[]);
let total=0; const rows=[];
for (const f of walk("dist").sort()) { const n=zlib.gzipSync(fs.readFileSync(f),{level:9}).length; total+=n; rows.push(n+"\t"+f); }
console.error(rows.join("\n"));
console.log(total);') || fail "metric"
log "wall $(( $(date +%s) - START ))s"
echo "AUTORESEARCH_METRIC total_gzip_bytes=$METRIC"
