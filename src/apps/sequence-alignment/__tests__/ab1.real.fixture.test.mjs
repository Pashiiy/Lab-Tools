/**
 * Real AB1 regression against user-supplied SLY6_9-Premixed.ab1 (local-only).
 *
 * Does NOT commit sequence/trace contents. Skips cleanly if the fixture is absent.
 *
 * Expected summary values were independently measured with Biopython 1.86.
 *
 * Run: node src/apps/sequence-alignment/__tests__/ab1.real.fixture.test.mjs
 * Env: BENCHY_AB1_FIXTURE_DIR — default ~/Downloads/30-1404311157_ab1
 */

import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseAb1 } from '../import/ab1.js';
import { biopythonMottTrim } from '../qc/trim.js';

let passed = 0;
let failed = 0;
let skipped = 0;

function assert(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? `  — ${detail}` : ''}`);
  }
}

function skip(name, reason) {
  skipped++;
  console.log(`  ○ ${name} (skipped: ${reason})`);
}

const DEFAULT_DIR = join(homedir(), 'Downloads', '30-1404311157_ab1');
const FIXTURE_DIR = process.env.BENCHY_AB1_FIXTURE_DIR || DEFAULT_DIR;
const FIXTURE = join(FIXTURE_DIR, 'SLY6_9-Premixed.ab1');
const ORACLE = join(FIXTURE_DIR, '.benchy-oracle', 'SLY6_9-Premixed.oracle.json');

const EXPECTED_SHA =
  'f057d1048af2c164a88417600c69f77b2e09aff431e3470a0f26918f0c5c3be5';

console.log('\nSequence alignment — real AB1 fixture (SLY6_9-Premixed)\n');
console.log(`Fixture path: ${FIXTURE}`);

if (!existsSync(FIXTURE)) {
  skip('fixture present', `file not found at ${FIXTURE}`);
  console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);
  process.exit(0);
}

const buf = readFileSync(FIXTURE);
const sha = createHash('sha256').update(buf).digest('hex');

assert('file size 232967', buf.byteLength === 232967, `got ${buf.byteLength}`);
assert('sha256 matches Biopython-measured', sha === EXPECTED_SHA, sha);

const parsed = parseAb1(buf);
assert('parse ok', parsed.ok !== false && !parsed.error, parsed.error || parsed.warnings?.join('; '));
assert('ABIF version 101', parsed.metadata?.version === 101, String(parsed.metadata?.version));
assert('sequence length 568', parsed.sequence?.length === 568, String(parsed.sequence?.length));
assert('quality length 568', parsed.qualities?.length === 568, String(parsed.qualities?.length));
assert('peak length 568', parsed.peakPositions?.length === 568, String(parsed.peakPositions?.length));
assert('FWO GATC', parsed.channelOrder?.join('') === 'GATC', String(parsed.channelOrder));
assert('sample name', parsed.metadata?.sampleName === 'SLY6_9-Premixed', parsed.metadata?.sampleName);
assert('instrument 3730', parsed.metadata?.instrumentModel === '3730', parsed.metadata?.instrumentModel);
assert('basecaller KB 1.4.0', parsed.metadata?.basecallerVersion === 'KB 1.4.0', parsed.metadata?.basecallerVersion);

const qs = parsed.qualities;
assert('Q min 1', Math.min(...qs) === 1, String(Math.min(...qs)));
assert('Q max 62', Math.max(...qs) === 62, String(Math.max(...qs)));
assert('Q20 count 544', qs.filter((q) => q >= 20).length === 544);
assert('Q30 count 535', qs.filter((q) => q >= 30).length === 535);
assert('N count 19', [...parsed.sequence].filter((c) => c === 'N').length === 19);

assert('peaks min 3', Math.min(...parsed.peakPositions) === 3);
assert('peaks max 6791', Math.max(...parsed.peakPositions) === 6791);

assert('analyzed G length 6821', parsed.traces?.G?.length === 6821, String(parsed.traces?.G?.length));
assert('analyzed A length 6821', parsed.traces?.A?.length === 6821);
assert('analyzed T length 6821', parsed.traces?.T?.length === 6821);
assert('analyzed C length 6821', parsed.traces?.C?.length === 6821);
assert('raw DATA1 length 16627', parsed.rawTraces?.[1]?.length === 16627, String(parsed.rawTraces?.[1]?.length));

// Dye mapping: FWO GATC → DATA9=G, DATA10=A, DATA11=T, DATA12=C
assert(
  'DATA9 maps to G',
  parsed.dataByIndex?.[9] &&
    parsed.traces.G.length === parsed.dataByIndex[9].length &&
    parsed.traces.G.every((v, i) => v === parsed.dataByIndex[9][i])
);
assert(
  'DATA10 maps to A',
  parsed.traces.A.every((v, i) => v === parsed.dataByIndex[10][i])
);
assert(
  'DATA11 maps to T',
  parsed.traces.T.every((v, i) => v === parsed.dataByIndex[11][i])
);
assert(
  'DATA12 maps to C',
  parsed.traces.C.every((v, i) => v === parsed.dataByIndex[12][i])
);

const trim = biopythonMottTrim(parsed.sequence, parsed.qualities);
assert('Biopython Mott trim length 550', trim.sequence.length === 550, String(trim.sequence.length));
assert('trim interval [17,567)', trim.trimStart === 17 && trim.trimEnd === 567, `${trim.trimStart},${trim.trimEnd}`);
assert('trim removes 17 from 5′', trim.trimStart === 17);
assert('trim removes 1 from 3′', parsed.sequence.length - trim.trimEnd === 1);
assert('trimmed N count 3', [...trim.sequence].filter((c) => c === 'N').length === 3);

// Exact oracle compare when present (local Biopython dump — not in git)
if (existsSync(ORACLE)) {
  console.log('\nExact oracle comparison');
  const oracle = JSON.parse(readFileSync(ORACLE, 'utf8'));
  assert('oracle sequence exact', parsed.sequence === oracle.sequence);
  assert(
    'oracle qualities exact',
    parsed.qualities.length === oracle.qualities.length &&
      parsed.qualities.every((q, i) => q === oracle.qualities[i])
  );
  assert(
    'oracle peaks exact',
    parsed.peakPositions.every((p, i) => p === oracle.peaks[i])
  );
  assert(
    'oracle DATA9 exact',
    parsed.dataByIndex[9].every((v, i) => v === oracle.DATA9[i])
  );
  assert(
    'oracle DATA10 exact',
    parsed.dataByIndex[10].every((v, i) => v === oracle.DATA10[i])
  );
  assert(
    'oracle DATA11 exact',
    parsed.dataByIndex[11].every((v, i) => v === oracle.DATA11[i])
  );
  assert(
    'oracle DATA12 exact',
    parsed.dataByIndex[12].every((v, i) => v === oracle.DATA12[i])
  );
  assert(
    'oracle DATA1 exact',
    parsed.dataByIndex[1].every((v, i) => v === oracle.DATA1[i])
  );
  assert('oracle trimmed sequence exact', trim.sequence === oracle.trimmed_sequence);
  assert(
    'oracle trimmed qualities exact',
    trim.qualities.every((q, i) => q === oracle.trimmed_qualities[i])
  );
} else {
  skip('exact oracle arrays', `oracle JSON not at ${ORACLE}`);
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);
process.exit(failed ? 1 : 0);
