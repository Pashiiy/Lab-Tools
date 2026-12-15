/**
 * Pairwise scoring presets for the Benchy sequence alignment tool.
 * Gap penalties are expressed as **scores** (negative values).
 * Affine cost for a gap of length k: gapOpen + (k - 1) * gapExtend.
 */

/** General-purpose global alignment (common teaching defaults). */
export const GENERAL = {
  id: 'GENERAL',
  label: 'General',
  match: 2,
  mismatch: -3,
  gapOpen: -8,
  gapExtend: -1,
};

/**
 * Favor large deletions (e.g. plasmid backbone gaps).
 * Uses fractional gap extend; aligner scales by 5 for integer DP.
 */
export const LARGE_DELETION = {
  id: 'LARGE_DELETION',
  label: 'Large deletion',
  match: 2,
  mismatch: -3,
  gapOpen: -8,
  gapExtend: -0.2,
  /** Integer DP scale when fractional scores are present. */
  integerScale: 5,
  /** Scaled integers: match +10, mismatch -15, gapOpen -40, gapExtend -1 */
  scaled: { match: 10, mismatch: -15, gapOpen: -40, gapExtend: -1 },
};

/**
 * SnapGene-inspired lighter penalties (independent implementation;
 * not derived from proprietary SnapGene code).
 */
export const SNAPGENE_INSPIRED = {
  id: 'SNAPGENE_INSPIRED',
  label: 'SnapGene-inspired',
  match: 1,
  mismatch: -2,
  gapOpen: -3,
  gapExtend: -1,
};

/** Default pairwise mode when none specified. */
export const DEFAULT_MODE = 'global';

/**
 * Documented MAFFT / Benchling-style MSA parameters (not used by JS pairwise).
 * Reserved for future Electron MAFFT sidecar integration.
 */
export const MAFFT_BENCHLING_STYLE = {
  algorithm: 'mafft',
  /** `--auto` strategy selection */
  strategy: 'auto',
  /** FFT-NS-2 vs L-INS-i etc. chosen by MAFFT from sequence count/length */
  maxiterate: 1000,
  /** gap open / offset (MAFFT 7 `--op` / `--ep` semantics) */
  gapOpen: 1.53,
  gapExtend: 0.123,
  /** treat uppercase as aligned anchors when importing aligned FASTA */
  preserveCaseAnchors: true,
  notes:
    'Benchling-style workflows often use MAFFT-FFT-NS-2 for speed or L-INS-i for accuracy; pairwise Gotoh remains the primary variant caller input.',
};

export const SCORING_PRESETS = {
  GENERAL,
  LARGE_DELETION,
  SNAPGENE_INSPIRED,
};

/** Default preset object. */
export const DEFAULT_SCORES = GENERAL;