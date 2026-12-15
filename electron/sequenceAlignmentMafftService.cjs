/**
 * MAFFT executable discovery and alignment for Electron main process.
 * Benchy does not bundle MAFFT (GPL); users install via brew/apt or set MAFFT_PATH.
 */
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STORE_KEY = 'sequenceAlignment.mafftBinaryPath';
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

let activeJob = null;

const STRATEGY_FLAGS = {
  auto: ['--auto'],
  ginsi: ['--globalpair', '--maxiterate', '1000'],
  linsi: ['--localpair', '--maxiterate', '1000'],
  einsi: ['--genafpair', '--maxiterate', '1000'],
  fftns2: ['--retree', '2', '--maxiterate', '0'],
};

const STRATEGY_ALIASES = {
  auto: 'auto',
  ginsi: 'ginsi',
  'g-ins-i': 'ginsi',
  linsi: 'linsi',
  'l-ins-i': 'linsi',
  einsi: 'einsi',
  'e-ins-i': 'einsi',
  fftns2: 'fftns2',
  'fft-ns-2': 'fftns2',
};

function normalizeStrategy(strategy) {
  const key = String(strategy ?? 'auto')
    .toLowerCase()
    .replace(/\s+/g, '');
  return STRATEGY_ALIASES[key] ?? 'auto';
}

/**
 * Build argv for spawn (no shell).
 * @param {object} params
 * @returns {string[]}
 */
function buildMafftCommand({
  strategy = 'auto',
  inputPath,
  threads = 1,
  mafftBinary = 'mafft',
}) {
  if (!inputPath) {
    throw new Error('buildMafftCommand requires inputPath.');
  }
  const norm = normalizeStrategy(strategy);
  const flags = STRATEGY_FLAGS[norm] ?? STRATEGY_FLAGS.auto;
  const argv = [mafftBinary, ...flags];
  if (threads > 0) argv.push('--thread', String(threads));
  argv.push(inputPath);
  return argv;
}

function isExecutable(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return fs.existsSync(filePath);
  }
}

function whichMafftOnPath() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('where', ['mafft'], { encoding: 'utf8', timeout: 3000 });
      const line = out.split(/\r?\n/).find((l) => l.trim());
      return line?.trim() || null;
    }
    const out = execFileSync('which', ['mafft'], { encoding: 'utf8', timeout: 3000 });
    return out.trim() || null;
  } catch {
    return null;
  }
}

/**
 * @param {{ readStore?: () => Record<string, unknown> }} deps
 */
function createSequenceAlignmentMafftService(deps = {}) {
  const readStore = deps.readStore ?? (() => ({}));

  function getConfiguredUserPath() {
    const val = readStore()[STORE_KEY];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  }

  function resolveMafftBinary() {
    const candidates = [];
    if (process.env.MAFFT_PATH) candidates.push(process.env.MAFFT_PATH);
    const userPath = getConfiguredUserPath();
    if (userPath) candidates.push(userPath);
    candidates.push('/opt/homebrew/bin/mafft', '/usr/local/bin/mafft');
    const fromPath = whichMafftOnPath();
    if (fromPath) candidates.push(fromPath);

    for (const c of candidates) {
      if (isExecutable(c)) return c;
    }
    return null;
  }

  async function getMafftVersion() {
    const binary = resolveMafftBinary();
    if (!binary) {
      return {
        available: false,
        version: null,
        binary: null,
        reason:
          'MAFFT executable not found. Install MAFFT (e.g. brew install mafft), set MAFFT_PATH, or configure a binary path in sequence alignment settings.',
      };
    }
    try {
      const { stdout, stderr } = await runProcessOnce([binary, '--version'], {
        timeoutMs: 15000,
      });
      const text = (stdout || stderr || '').trim();
      const firstLine = text.split(/\r?\n/)[0] || 'mafft';
      return {
        available: true,
        version: firstLine,
        binary,
        reason: '',
      };
    } catch (err) {
      return {
        available: false,
        version: null,
        binary,
        reason: `MAFFT at ${binary} failed --version: ${err.message || String(err)}`,
      };
    }
  }

  function setMafftBinaryPath(binaryPath, setStoreValue) {
    const trimmed = typeof binaryPath === 'string' ? binaryPath.trim() : '';
    if (!trimmed) {
      setStoreValue(STORE_KEY, null);
      return { success: true, binary: null };
    }
    if (!isExecutable(trimmed)) {
      return {
        success: false,
        error: `Path is not an executable MAFFT binary: ${trimmed}`,
      };
    }
    setStoreValue(STORE_KEY, trimmed);
    return { success: true, binary: trimmed };
  }

  function parseFastaRecords(text) {
    const records = [];
    let header = null;
    const lines = String(text ?? '').split(/\r?\n/);
    const seqLines = [];
    const flush = () => {
      if (header == null) return;
      records.push({
        header: header.startsWith('>') ? header.slice(1).trim() : header.trim(),
        sequence: seqLines.join('').replace(/\s/g, '').toUpperCase(),
      });
      header = null;
      seqLines.length = 0;
    };
    for (const line of lines) {
      if (line.startsWith('>')) {
        flush();
        header = line;
      } else if (header != null) {
        seqLines.push(line);
      }
    }
    flush();
    return records;
  }

  function writeStableFasta(records, destPath) {
    const chunks = [];
    records.forEach((rec, i) => {
      const id = `benchy_seq_${String(i + 1).padStart(4, '0')}`;
      const label = rec.header ? `${id} ${rec.header}` : id;
      chunks.push(`>${label}\n${rec.sequence}\n`);
    });
    fs.writeFileSync(destPath, chunks.join(''), 'utf8');
  }

  function runProcessOnce(argv, { timeoutMs = DEFAULT_TIMEOUT_MS, label = 'mafft' } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(argv[0], argv.slice(1), {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => {
        stdout += c;
      });
      child.stderr.on('data', (c) => {
        stderr += c;
      });
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              child.kill('SIGTERM');
              reject(new Error(`${label} timed out after ${timeoutMs}ms`));
            }, timeoutMs)
          : null;
      child.on('error', (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code, signal) => {
        if (timer) clearTimeout(timer);
        if (code === 0) {
          resolve({ stdout, stderr, exitCode: code, signal });
        } else {
          const detail = stderr.trim() || stdout.trim() || `exit ${code}`;
          reject(
            new Error(
              `${label} failed (code=${code}${signal ? `, signal=${signal}` : ''}): ${detail}`,
            ),
          );
        }
      });
    });
  }

  async function runMafftAlign({
    strategy = 'auto',
    fastaText,
    options = {},
    jobId = null,
  } = {}) {
    if (!fastaText || !String(fastaText).trim()) {
      return { success: false, error: 'fastaText is required.' };
    }
    const binary = resolveMafftBinary();
    if (!binary) {
      return {
        success: false,
        unavailable: true,
        error: 'MAFFT executable not found on this system.',
      };
    }

    const records = parseFastaRecords(fastaText);
    if (records.length < 2) {
      return {
        success: false,
        error: 'MAFFT MSA needs at least two sequences in FASTA input.',
      };
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'benchy-mafft-'));
    const inputPath = path.join(tmpDir, 'input.fasta');
    const timeoutMs =
      typeof options.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    const threads =
      typeof options.threads === 'number' && options.threads >= 0 ? options.threads : 1;

    writeStableFasta(records, inputPath);
    const argv = buildMafftCommand({
      strategy,
      inputPath,
      threads,
      mafftBinary: binary,
    });

    const started = Date.now();
    let child = null;
    try {
      const result = await new Promise((resolve, reject) => {
        child = spawn(argv[0], argv.slice(1), {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        activeJob = { jobId, child, tmpDir };
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (c) => {
          stdout += c;
        });
        child.stderr.on('data', (c) => {
          stderr += c;
        });
        const timer =
          timeoutMs > 0
            ? setTimeout(() => {
                child.kill('SIGTERM');
                reject(new Error(`MAFFT alignment timed out after ${timeoutMs}ms`));
              }, timeoutMs)
            : null;
        child.on('error', (err) => {
          if (timer) clearTimeout(timer);
          reject(err);
        });
        child.on('close', (code, signal) => {
          if (timer) clearTimeout(timer);
          if (code === 0) {
            resolve({ stdout, stderr, exitCode: code, signal });
          } else {
            const detail = stderr.trim() || stdout.trim() || `exit ${code}`;
            reject(
              new Error(
                `MAFFT failed (code=${code}${signal ? `, signal=${signal}` : ''}): ${detail}`,
              ),
            );
          }
        });
      });

      const versionInfo = await getMafftVersion();
      return {
        success: true,
        alignedFasta: result.stdout.trim(),
        stderr: result.stderr,
        exitCode: result.exitCode,
        binary,
        strategy: normalizeStrategy(strategy),
        version: versionInfo.version,
        durationMs: Date.now() - started,
        sequenceCount: records.length,
      };
    } finally {
      activeJob = null;
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        /* ignore cleanup errors */
      }
    }
  }

  function cancelActiveMafftAlign() {
    if (!activeJob?.child) return { success: false, reason: 'no_active_job' };
    try {
      activeJob.child.kill('SIGTERM');
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message || String(err) };
    }
  }

  return {
    STORE_KEY,
    buildMafftCommand,
    normalizeStrategy,
    resolveMafftBinary,
    getMafftVersion,
    setMafftBinaryPath,
    runMafftAlign,
    cancelActiveMafftAlign,
  };
}

module.exports = {
  createSequenceAlignmentMafftService,
  buildMafftCommand,
  normalizeStrategy,
  STRATEGY_FLAGS,
};