/**
 * MAFFT command builders and availability — does not execute alignments in-process.
 */

export const WEB_UNAVAILABLE_REASON =
  'Multiple-sequence alignment (MAFFT) is only available in the Benchy desktop app (Electron), not in the web/PWA build.';

const ELECTRON_UNAVAILABLE_REASON =
  'MAFFT executable not available. Install MAFFT on this machine or set MAFFT_PATH.';

const DEFAULT_REASON =
  'MAFFT binary / Electron sidecar not available in this environment.';

/** @type {Record<string, string[]>} */
export const STRATEGY_FLAGS = {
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

export function normalizeMafftStrategy(strategy) {
  const key = String(strategy ?? 'auto')
    .toLowerCase()
    .replace(/\s+/g, '');
  return STRATEGY_ALIASES[key] ?? 'auto';
}

function electronSequenceAlignmentApi() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.window?.electronAPI?.sequenceAlignment ?? null;
}

function isElectronRenderer() {
  return Boolean(globalThis.window?.isElectron);
}

/**
 * @returns {Promise<{ available: boolean, reason: string, version: string|null, binary?: string|null }>}
 */
export async function detectMafftAvailability() {
  if (!isElectronRenderer()) {
    return {
      available: false,
      reason: WEB_UNAVAILABLE_REASON,
      version: null,
    };
  }

  const api = electronSequenceAlignmentApi();
  if (!api?.mafftVersion) {
    return {
      available: false,
      reason: DEFAULT_REASON,
      version: null,
    };
  }

  try {
    const res = await api.mafftVersion();
    if (res?.available) {
      return {
        available: true,
        reason: '',
        version: res.version ? String(res.version) : 'mafft',
        binary: res.binary ?? null,
      };
    }
    return {
      available: false,
      reason: res?.reason || ELECTRON_UNAVAILABLE_REASON,
      version: null,
      binary: res?.binary ?? null,
    };
  } catch (err) {
    return {
      available: false,
      reason: err?.message || ELECTRON_UNAVAILABLE_REASON,
      version: null,
    };
  }
}

/**
 * Build argv for spawning MAFFT (no shell string concatenation).
 * @param {{
 *   strategy?: string,
 *   inputPath: string,
 *   outputPath?: string,
 *   threads?: number,
 *   mafftBinary?: string,
 * }} params
 * @returns {string[]}
 */
export function buildMafftCommand({
  strategy = 'auto',
  inputPath,
  outputPath,
  threads = 1,
  mafftBinary = 'mafft',
}) {
  if (!inputPath) {
    throw new Error('buildMafftCommand requires inputPath.');
  }
  const norm = normalizeMafftStrategy(strategy);
  const flags = STRATEGY_FLAGS[norm] ?? STRATEGY_FLAGS.auto;
  const argv = [mafftBinary, ...flags];
  if (threads > 0) argv.push('--thread', String(threads));
  argv.push(inputPath);
  void outputPath;
  return argv;
}

/**
 * @param {{
 *   strategy?: string,
 *   fastaText: string,
 *   options?: { threads?: number, timeoutMs?: number },
 * }} params
 * @returns {Promise<
 *   | { unavailable: true, reason: string, version: string|null }
 *   | { unavailable: false, alignedFasta: string, strategy: string, version: string|null, stderr?: string }
 * >}
 */
export async function runMafftAlignment(params = {}) {
  const avail = await detectMafftAvailability();
  if (!avail.available) {
    return {
      unavailable: true,
      reason: avail.reason,
      version: avail.version,
    };
  }

  const api = electronSequenceAlignmentApi();
  const align = api?.mafftAlign;
  if (typeof align !== 'function') {
    throw new Error(
      'MAFFT reported available but no mafftAlign IPC hook is configured.',
    );
  }

  const { fastaText, strategy, options } = params;
  const res = await align({ strategy, fastaText, options });
  if (!res?.success) {
    if (res?.unavailable) {
      return {
        unavailable: true,
        reason: res.error || avail.reason,
        version: avail.version,
      };
    }
    throw new Error(res?.error || 'MAFFT alignment failed.');
  }

  return {
    unavailable: false,
    alignedFasta: res.alignedFasta,
    strategy: res.strategy ?? normalizeMafftStrategy(strategy),
    version: res.version ?? avail.version,
    stderr: res.stderr,
    durationMs: res.durationMs,
    sequenceCount: res.sequenceCount,
  };
}