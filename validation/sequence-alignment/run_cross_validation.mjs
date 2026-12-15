#!/usr/bin/env node
/**
 * Cross-validate Benchy Gotoh global scores against Biopython 1.86 PairwiseAligner.
 *
 * Run: npm run test:seq-align:cross
 * Requires: validation/sequence-alignment/.venv (optional — skips if missing)
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alignPairwise } from '../../src/apps/sequence-alignment/engine/pairwiseAligner.js';
import { GENERAL } from '../../src/apps/sequence-alignment/constants/scoring.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const VENV_PYTHON = join(__dirname, '.venv', 'bin', 'python');
const PAIRWISE_ORACLE = join(__dirname, 'pairwise_oracle.py');

const ALPHABET = 'ACGT';
const RANDOM_PAIRS = 400;
/** Exhaustive tiny pairs: lengths 1–3 (subset of ≤4; keeps batch JSON under spawn limits). */
const TINY_MAX_LEN = 3;
const SPAWN_MAX_BUFFER = 64 * 1024 * 1024;

function randSeq(maxLen) {
  const len = 1 + Math.floor(Math.random() * maxLen);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

function pyOracle(reference, query) {
  const payload = JSON.stringify({
    reference,
    query,
    mode: 'global',
    scores: GENERAL,
  });
  const proc = spawnSync(VENV_PYTHON, [PAIRWISE_ORACLE, '--stdin-json'], {
    input: payload,
    encoding: 'utf8',
    cwd: ROOT,
    maxBuffer: SPAWN_MAX_BUFFER,
  });
  if (proc.status !== 0) {
    throw new Error(proc.stderr || proc.stdout || 'pairwise_oracle failed');
  }
  return JSON.parse(proc.stdout.trim());
}

function scoresMatch(jsScore, pyScore) {
  if (jsScore == null || pyScore == null) return jsScore === pyScore;
  return Math.abs(jsScore - pyScore) < 1e-6;
}

function enumerateTiny() {
  const out = [];
  const letters = ['A', 'C', 'G', 'T'];
  const grow = (prefix, depth) => {
    if (prefix.length === depth) {
      out.push(prefix);
      return;
    }
    for (const c of letters) grow(prefix + c, depth);
  };
  for (let d = 1; d <= TINY_MAX_LEN; d++) grow('', d);
  return out;
}

let passed = 0;
let failed = 0;
let skipped = 0;
let compared = 0;
let disagreements = [];

console.log('\nSequence alignment — Biopython cross-validation (global / GENERAL)\n');

const bioReady = existsSync(VENV_PYTHON) && existsSync(PAIRWISE_ORACLE);
if (!bioReady) {
  console.log('  ○ Biopython venv missing — skipping Python oracle comparisons');
  skipped++;
} else {
  // Random short pairs
  for (let i = 0; i < RANDOM_PAIRS; i++) {
    const ref = randSeq(24);
    const query = randSeq(24);
    const js = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
    let py;
    try {
      py = pyOracle(ref, query);
    } catch (err) {
      failed++;
      console.error(`  ✗ oracle spawn: ${err.message}`);
      continue;
    }
    compared++;
    if (scoresMatch(js.score, py.score)) {
      passed++;
    } else {
      failed++;
      disagreements.push({ ref, query, js: js.score, py: py.score });
      if (disagreements.length <= 5) {
        console.error(`  ✗ score mismatch ref=${ref} query=${query} js=${js.score} py=${py.score}`);
      }
    }
  }

  // Exhaustive tiny alphabet (len ≤ 4): batched in one Python invocation
  const tiny = enumerateTiny();
  const tinyCases = [];
  for (const ref of tiny) {
    for (const query of tiny) {
      tinyCases.push({ reference: ref, query, mode: 'global', scores: GENERAL });
    }
  }
  const batchPayload = JSON.stringify({ cases: tinyCases });
  const batchProc = spawnSync(VENV_PYTHON, [PAIRWISE_ORACLE, '--stdin-json'], {
    input: batchPayload,
    encoding: 'utf8',
    cwd: ROOT,
    maxBuffer: SPAWN_MAX_BUFFER,
  });
  if (batchProc.error) {
    failed++;
    console.error(`  ✗ tiny batch oracle spawn error: ${batchProc.error.message}`);
  } else if (batchProc.status !== 0) {
    failed++;
    console.error(`  ✗ tiny batch oracle failed: ${batchProc.stderr?.slice(0, 500) || 'non-zero exit'}`);
  } else {
    const { results } = JSON.parse(batchProc.stdout.trim());
    for (let i = 0; i < tinyCases.length; i++) {
      const { reference: ref, query } = tinyCases[i];
      const js = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
      const py = results[i];
      compared++;
      if (scoresMatch(js.score, py.score)) passed++;
      else {
        failed++;
        disagreements.push({ ref, query, js: js.score, py: py.score, tiny: true });
      }
    }
  }
  console.log(
    `  Compared ${compared} pairs (${RANDOM_PAIRS} random + ${tinyCases.length} tiny exhaustive batched).`
  );
  if (failed === 0) {
    console.log('  ✓ all global GENERAL scores agree with Biopython 1.86');
  } else {
    console.error(`  ✗ ${failed} disagreement(s); first few logged above.`);
  }
}

// Local mode smoke (informational — still compared when venv present)
if (bioReady) {
  let localOk = 0;
  let localBad = 0;
  for (let i = 0; i < 50; i++) {
    const ref = randSeq(16);
    const query = randSeq(16);
    let js;
    try {
      js = alignPairwise({ reference: ref, query, mode: 'local', scores: GENERAL });
    } catch {
      localBad++;
      continue;
    }
    const payload = JSON.stringify({ reference: ref, query, mode: 'local', scores: GENERAL });
    const proc = spawnSync(VENV_PYTHON, [PAIRWISE_ORACLE, '--stdin-json'], {
      input: payload,
      encoding: 'utf8',
      cwd: ROOT,
      maxBuffer: SPAWN_MAX_BUFFER,
    });
    if (proc.status !== 0) {
      localBad++;
      continue;
    }
    const py = JSON.parse(proc.stdout.trim());
    if (scoresMatch(js.score, py.score)) localOk++;
    else localBad++;
  }
  console.log(`  Local mode sample: ${localOk}/50 scores match (${localBad} mismatches — investigate if >0).`);
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);
process.exit(failed ? 1 : 0);