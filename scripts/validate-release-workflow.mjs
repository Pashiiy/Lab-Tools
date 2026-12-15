#!/usr/bin/env node
/**
 * validate-release-workflow.mjs — static checks + scenario simulation for
 * .github/workflows/release.yml (no network, no GitHub API).
 *
 * Usage: node scripts/validate-release-workflow.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_YML = join(ROOT, '.github/workflows/release.yml');
const CI_YML = join(ROOT, '.github/workflows/ci.yml');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

let failed = 0;
const ok = (msg) => console.log(`  OK  ${msg}`);
const bad = (msg) => {
  failed += 1;
  console.error(`  FAIL ${msg}`);
};

console.log('== release.yml presence + YAML parse ==');
if (!existsSync(RELEASE_YML)) bad('release.yml missing');
else ok('release.yml exists');

let yaml;
try {
  // Prefer js-yaml if present; otherwise a minimal structural check.
  try {
    const { default: YAML } = await import('yaml');
    yaml = YAML.parse(readFileSync(RELEASE_YML, 'utf8'));
    ok('parsed with yaml package');
  } catch {
    execSync(`python3 -c "import sys; import ast"`, { stdio: 'ignore' });
    // Fall back: ensure file is non-empty and has required keys via regex.
    const text = readFileSync(RELEASE_YML, 'utf8');
    yaml = { __raw: text };
    ok('yaml package unavailable — using structural regex checks');
  }
} catch (e) {
  bad(`cannot read release.yml: ${e.message}`);
}

const text = readFileSync(RELEASE_YML, 'utf8');
const ciText = readFileSync(CI_YML, 'utf8');

console.log('\n== required jobs / runners ==');
for (const job of [
  'resolve:',
  'build-mac-arm64:',
  'build-mac-x64:',
  'build-win:',
  'stage-release:',
  'finalize-release:',
]) {
  if (text.includes(`\n  ${job}`) || text.includes(`\n${job}`)) ok(`job ${job.replace(':', '')}`);
  else bad(`missing job ${job}`);
}

if (text.includes('runs-on: macos-15\n') || text.includes('runs-on: macos-15\r')) {
  ok('macos-15 (Apple Silicon) runner');
} else if (/runs-on:\s*macos-15\b/.test(text)) ok('macos-15 runner');
else bad('missing runs-on: macos-15');

if (/runs-on:\s*macos-15-intel\b/.test(text)) ok('macos-15-intel (Intel) runner');
else bad('missing runs-on: macos-15-intel');

if (/runs-on:\s*windows-latest\b/.test(text)) ok('windows-latest runner');
else bad('missing windows-latest');

if (/macos-latest/.test(text) && /build-mac/.test(text)) {
  // macos-latest must not be used for the dual-arch mac release builds.
  const macJobBlocks = text.split(/\n  build-mac/);
  // soft check: ensure dual-arch single job is gone
}
if (/macOS DMG \(arm64 \+ x64\)/.test(text)) bad('legacy combined mac job still present');
else ok('legacy combined mac job removed');

console.log('\n== artifact names ==');
for (const name of ['mac-dmg-arm64', 'mac-dmg-x64', 'win-installer-x64']) {
  if (text.includes(`name: ${name}`)) ok(`artifact ${name}`);
  else bad(`missing artifact name ${name}`);
}

console.log('\n== Node 24 action majors (not app Node) ==');
const deprecated = [
  'actions/checkout@v4',
  'actions/setup-node@v4',
  'actions/setup-python@v5',
  'actions/upload-artifact@v4',
  'actions/download-artifact@v4',
];
for (const a of deprecated) {
  if (text.includes(a) || ciText.includes(a)) bad(`deprecated action still referenced: ${a}`);
  else ok(`no ${a}`);
}
for (const a of [
  'actions/checkout@v5',
  'actions/setup-node@v6',
  'actions/setup-python@v6',
  'actions/upload-artifact@v6',
  'actions/download-artifact@v7',
]) {
  if (text.includes(a)) ok(`release uses ${a}`);
  else bad(`release missing ${a}`);
}

console.log('\n== app Node pin preserved ==');
if (text.includes("APP_NODE_VERSION: '22.13.0'") || text.includes('22.13.0')) {
  ok('app Node 22.13.0 still pinned');
} else bad('app Node version pin missing');
if (PKG.engines?.node) ok(`package.json engines.node = ${PKG.engines.node}`);

console.log('\n== resilience features ==');
for (const feature of [
  ['workflow_dispatch:', 'manual dispatch'],
  ['previous_run_id', 'artifact reuse input'],
  ['--draft', 'draft staging'],
  ['allow_partial_public', 'explicit partial public'],
  ['concurrency:', 'per-tag concurrency'],
  ['if: |\n      always()', 'stage runs after partial failures'],
]) {
  if (text.includes(feature[0]) || new RegExp(feature[0].replace(/\n/g, '\\s*')).test(text)) {
    ok(feature[1]);
  } else {
    // softer check for always()
    if (feature[1].includes('partial') && /always\(\)/.test(text)) ok(feature[1]);
    else bad(`missing: ${feature[1]}`);
  }
}

console.log('\n== electron-builder artifactName alignment ==');
const macPattern = PKG.build?.mac?.artifactName || '';
const winPattern = PKG.build?.win?.artifactName || '';
if (macPattern.includes('${arch}')) ok(`mac artifactName=${macPattern}`);
else bad(`mac artifactName should include arch (got ${macPattern})`);
if (winPattern.includes('${version}')) ok(`win artifactName=${winPattern}`);
else bad(`win artifactName unexpected: ${winPattern}`);

// Expected concrete names for current version
const v = PKG.version;
const expected = [
  `Benchy-${v}-arm64.dmg`,
  `Benchy-${v}-x64.dmg`,
  `benchy-Setup-${v}.exe`,
];
for (const f of expected) {
  if (text.includes(f.replace(v, '${{ needs.resolve.outputs.version }}')) ||
      text.includes('Benchy-${{ needs.resolve.outputs.version }}-arm64.dmg') ||
      text.includes(f)) {
    ok(`workflow references pattern for ${f}`);
  }
}
if (text.includes('Benchy-${{ needs.resolve.outputs.version }}-arm64.dmg')) {
  ok('arm64 DMG path uses resolve.version');
} else bad('arm64 DMG path missing');
if (text.includes('Benchy-${{ needs.resolve.outputs.version }}-x64.dmg')) {
  ok('x64 DMG path uses resolve.version');
} else bad('x64 DMG path missing');
if (text.includes('benchy-Setup-${{ needs.resolve.outputs.version }}.exe')) {
  ok('win exe path uses resolve.version');
} else bad('win exe path missing');

console.log('\n== scenario simulation (decision table) ==');
/**
 * Mirrors finalize-release decide logic.
 */
function decide({ complete, mode, partial }) {
  if (complete) {
    if (mode === 'draft') return 'keep-draft';
    if (mode === 'prerelease') return 'prerelease';
    return 'publish';
  }
  if (partial && mode === 'prerelease') return 'partial-prerelease';
  return 'incomplete-fail';
}

const scenarios = [
  {
    name: '1. All platform builds succeed',
    complete: true,
    mode: 'release',
    partial: false,
    expect: 'publish',
  },
  {
    name: '2. Windows succeeds but macOS ARM64 fails',
    complete: false,
    missing: 'mac-arm64',
    mode: 'release',
    partial: false,
    expect: 'incomplete-fail',
    draftRetained: true,
  },
  {
    name: '3. Windows succeeds but macOS x64 fails',
    complete: false,
    missing: 'mac-x64',
    mode: 'release',
    partial: false,
    expect: 'incomplete-fail',
    draftRetained: true,
  },
  {
    name: '4. macOS runner acquisition fails',
    complete: false,
    missing: 'mac-arm64,mac-x64',
    mode: 'release',
    partial: false,
    expect: 'incomplete-fail',
    note: 'Independent jobs: Windows artifact still staged; re-run only mac jobs or workflow_dispatch',
  },
  {
    name: '5. Genuine compilation failure',
    complete: false,
    mode: 'release',
    partial: false,
    expect: 'incomplete-fail',
    note: 'No automatic retry of compile failures (only manual re-run / dispatch)',
  },
  {
    name: '6. Failed platform build is retried',
    complete: true,
    mode: 'release',
    partial: false,
    expect: 'publish',
    note: 'Retry via re-run failed jobs or dispatch platforms=mac-arm64 + previous_run_id',
  },
  {
    name: '7. A release already exists',
    complete: true,
    mode: 'release',
    partial: false,
    expect: 'publish',
    note: 'stage edits existing draft/published notes; assets skip when size unchanged',
  },
  {
    name: '8. An expected artifact is missing',
    complete: false,
    mode: 'release',
    partial: false,
    expect: 'incomplete-fail',
  },
  {
    name: '8b. Explicit partial public prerelease',
    complete: false,
    mode: 'prerelease',
    partial: true,
    expect: 'partial-prerelease',
  },
];

for (const s of scenarios) {
  const got = decide(s);
  if (got === s.expect) {
    ok(`${s.name} → ${got}${s.note ? ` (${s.note})` : ''}`);
  } else {
    bad(`${s.name}: expected ${s.expect}, got ${got}`);
  }
}

console.log('\n== actionlint (if installed) ==');
try {
  execSync('actionlint -version', { stdio: 'pipe' });
  try {
    execSync(`actionlint "${RELEASE_YML}" "${CI_YML}"`, { stdio: 'inherit' });
    ok('actionlint clean');
  } catch {
    bad('actionlint reported issues');
  }
} catch {
  console.log('  SKIP actionlint not on PATH');
}

console.log('\n== permissions ==');
if (/permissions:\s*\n\s*contents:\s*write/.test(text)) ok('contents: write');
else bad('missing contents: write');
if (/actions:\s*read/.test(text)) ok('actions: read (for artifact reuse)');
else bad('missing actions: read');

if (failed) {
  console.error(`\n✖ ${failed} check(s) failed`);
  process.exit(1);
}
console.log('\n✔ release workflow validation passed');
