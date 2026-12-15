/**
 * MAFFT argv builder tests (no binary required).
 * Run: node src/apps/sequence-alignment/__tests__/mafft.test.mjs
 */
import {
  buildMafftCommand,
  normalizeMafftStrategy,
  STRATEGY_FLAGS,
} from '../engine/mafft.js';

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

function argvTail(argv) {
  return argv.slice(1);
}

console.log('\nSequence alignment — MAFFT argv\n');

console.log('strategy normalization');
{
  assert('auto', normalizeMafftStrategy('auto') === 'auto');
  assert('g-ins-i alias', normalizeMafftStrategy('g-ins-i') === 'ginsi');
  assert('fft-ns-2 alias', normalizeMafftStrategy('fft-ns-2') === 'fftns2');
}

console.log('buildMafftCommand — auto');
{
  const argv = buildMafftCommand({
    strategy: 'auto',
    inputPath: '/tmp/in.fasta',
    mafftBinary: '/usr/local/bin/mafft',
  });
  assert('binary first', argv[0] === '/usr/local/bin/mafft');
  assert('ends with input path', argv[argv.length - 1] === '/tmp/in.fasta');
  assert('--auto present', argv.includes('--auto'));
  assert('--thread default', argv.includes('--thread') && argv.includes('1'));
}

console.log('buildMafftCommand — strategies');
for (const [strategy, flags] of Object.entries(STRATEGY_FLAGS)) {
  const argv = buildMafftCommand({
    strategy,
    inputPath: 'seq.fasta',
    threads: 4,
  });
  const tail = argvTail(argv);
  assert(
    `${strategy} flags`,
    JSON.stringify(tail.slice(0, flags.length)) === JSON.stringify(flags),
  );
  assert(`${strategy} thread 4`, tail.includes('--thread') && tail.includes('4'));
  assert(`${strategy} input`, tail[tail.length - 1] === 'seq.fasta');
}

console.log('buildMafftCommand — fftns2 maxiterate 0');
{
  const argv = buildMafftCommand({ strategy: 'fftns2', inputPath: 'a.fasta' });
  const i = argv.indexOf('--maxiterate');
  assert('maxiterate flag', i >= 0);
  assert('maxiterate value 0', argv[i + 1] === '0');
}

console.log('buildMafftCommand — requires inputPath');
{
  let threw = false;
  try {
    buildMafftCommand({ strategy: 'auto' });
  } catch (e) {
    threw = e.message.includes('inputPath');
  }
  assert('throws without inputPath', threw);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);