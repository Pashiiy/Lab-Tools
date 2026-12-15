/**
 * Deletion evidence classification from flank quality and alignment support.
 * Does not assert experimental confirmation.
 */

/**
 * @param {{
 *   flankIdentity: number|null,
 *   flankAlignedBases: number|null,
 *   minFlankBases?: number,
 *   minFlankIdentity?: number,
 *   hasQuality?: boolean,
 *   meanQual?: number|null,
 *   lowQualityThreshold?: number,
 * }} params
 * @returns {string}
 */
export function classifyDeletionEvidence({
  flankIdentity,
  flankAlignedBases,
  minFlankBases = 15,
  minFlankIdentity = 0.9,
  hasQuality = false,
  meanQual = null,
  lowQualityThreshold = 20,
}) {
  const bases = flankAlignedBases ?? 0;
  const identity = flankIdentity ?? 0;

  if (bases < minFlankBases) {
    return 'insufficient_coverage';
  }

  if (identity < minFlankIdentity) {
    return 'needs_review';
  }

  if (hasQuality && meanQual != null && meanQual < lowQualityThreshold) {
    return 'needs_review';
  }

  if (identity >= minFlankIdentity && bases >= minFlankBases) {
    return 'sequence_supported_candidate';
  }

  return 'needs_review';
}