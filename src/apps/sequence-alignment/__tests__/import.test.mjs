/**
 * Import parser tests.
 * Run: node src/apps/sequence-alignment/__tests__/import.test.mjs
 */
import { parseFasta, serializeFasta, detectDuplicateHeaders } from '../import/fasta.js';
import { parseAlignedFasta, isAlignedFasta, extractUngappedReference } from '../import/alignedFasta.js';
import { parseGenbank, genbankIntervalToInternal } from '../import/genbank.js';
import { parseAb1, writeMinimalAb1 } from '../import/ab1.js';
import { parseTsvMetadata, suggestMetadataFromFilename } from '../import/metadata.js';
import { createSampleId } from '../import/ids.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(__dirname, 'fixtures');

let passed = 0;
let failed = 0;

function assert(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? `  — ${detail}` : ''}`);
  }
}

console.log('\nSequence alignment — import parsers\n');

console.log('FASTA full headers with spaces');
{
  const text = `>SLY2 colony 1 premixed sample id=42
ACGT
GGCC`;
  const recs = parseFasta(text);
  assert('one record', recs.length === 1);
  assert('full header preserved', recs[0].header === 'SLY2 colony 1 premixed sample id=42');
  assert('sequence concatenated', recs[0].sequence === 'ACGTGGCC');
  const round = parseFasta(serializeFasta(recs));
  assert('roundtrip header', round[0].header === recs[0].header);
  const dups = detectDuplicateHeaders([
    { header: 'a' },
    { header: 'b' },
    { header: 'a' },
  ]);
  assert('duplicate headers', dups.length === 1);
}

console.log('\nAligned FASTA validation');
{
  const ok = `>ref
AC-GT
>q
ACAGT`;
  const parsed = parseAlignedFasta(ok);
  assert('equal columns', parsed.columnCount === 5);
  assert('ungapped ref', extractUngappedReference(parsed.sequences[0].sequence) === 'ACGT');
  const bad = parseAlignedFasta(`>a\nAC-G\n>b\nACGTT\n`);
  assert('length mismatch warning', bad.warnings.some((w) => /differs/i.test(w)));
  assert('isAlignedFasta heuristic', isAlignedFasta(ok));
}

console.log('\nGenBank simple feature');
{
  const gb = `LOCUS       TESTREF             120 bp    linear   UNK 01-JAN-2020
FEATURES             Location/Qualifiers
     CDS             341..400
                     /gene="testG"
ORIGIN
        1 acgtacgtac gtacgtacgt acgtacgtac gtacgtacgt acgtacgtac gtacgtacgt
//
`;
  const rec = parseGenbank(gb);
  assert('topology linear', rec.topology === 'linear');
  assert('sequence length >0', rec.sequence.length >= 60);
  const cds = rec.features.find((f) => f.type === 'CDS');
  assert('CDS feature', !!cds);
  const iv = genbankIntervalToInternal(341, 400);
  assert('internal CDS start 340', cds.start === 340 && cds.end === 400);
  assert('gene qualifier', cds.name === 'testG');
}

console.log('\nMetadata CSV/TSV and filename');
{
  const meta = parseTsvMetadata('sample\tgroup\tcolony\nx\tSLY2\t1\n');
  assert('TSV row', meta.rows[0].group === 'SLY2');
  const sug = suggestMetadataFromFilename('SLY2_1-Premixed.ab1');
  assert('filename group SLY2', sug.group === 'SLY2' && sug.colony === 1);
}

console.log('\nIDs');
{
  const a = createSampleId();
  const b = createSampleId();
  assert('uuid-like', typeof a === 'string' && a.length >= 32);
  assert('unique', a !== b);
}

console.log('\nAB1 minimal synthetic ABIF');
{
  const buf = writeMinimalAb1({
    sequence: 'ACGT',
    channelOrder: 'GATC',
    qualities: [10, 15, 20, 25],
  });
  mkdirSync(fixtureDir, { recursive: true });
  writeFileSync(join(fixtureDir, 'minimal.ab1'), Buffer.from(buf));
  const parsed = parseAb1(buf);
  assert('sequence ACGT', parsed.sequence === 'ACGT');
  assert('qualities length', parsed.qualities?.length === 4);
  assert('channel order from FWO_', parsed.channelOrder?.join('') === 'GATC');
  assert('analyzed G from DATA9 (FWO GATC)', parsed.traces?.G != null);
  assert('raw DATA1 retained separately', parsed.rawTraces?.[1] != null);
  assert('malformed tiny file not crash', parseAb1(new Uint8Array(10)).qualities === null);
  assert('invalid magic', parseAb1(new TextEncoder().encode('XXXX........')).ok === false || parseAb1(new TextEncoder().encode('XXXX........')).sequence === '');
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);