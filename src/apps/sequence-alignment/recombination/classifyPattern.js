/** Plain-language and technical labels for origin inference results. */

const PLAIN_LABELS = {
  parent_A_like: 'Mostly Parent A',
  parent_B_like: 'Mostly Parent B',
  single_switch: 'One possible switch',
  conversion_compatible: 'Patch from other parent (compatible)',
  multiple_switches: 'Multiple switches',
  ambiguous: 'Unclear origin',
  insufficient: 'Not enough differences',
};

const TECHNICAL_LABELS = {
  parent_A_like: 'parent_A_like',
  parent_B_like: 'parent_B_like',
  single_switch: 'single_switch',
  conversion_compatible: 'conversion_compatible',
  multiple_switches: 'multiple_switches',
  ambiguous: 'ambiguous',
  insufficient: 'insufficient',
};

/**
 * @param {ReturnType<import('./originInference.js').inferParentalOrigin>} originResult
 */
export function classifyOriginPattern(originResult) {
  const key = originResult?.classification ?? 'insufficient';
  return {
    technical: TECHNICAL_LABELS[key] ?? 'insufficient',
    plain: PLAIN_LABELS[key] ?? PLAIN_LABELS.insufficient,
    switchCount: originResult?.switchCount ?? 0,
    weakTransitions: (originResult?.transitions ?? []).filter((t) => t.weak).length,
  };
}