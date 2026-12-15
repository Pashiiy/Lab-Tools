# Parental-origin methods (sequence-alignment)

## Overview

Modules under `src/apps/sequence-alignment/recombination/` infer which parental reference best explains each part of a read, using **informative markers** from a global pairwise alignment of Parent A (reference) and Parent B (query) via `alignPairwise` and the **GENERAL** scoring preset.

## Marker construction (`markers.js`)

- Walk aligned columns on the shared axis.
- **Substitution markers:** both columns are unambiguous A/C/G/T and differ.
- **Indel markers (relative to A):** insertion (gap in A, base in B) or deletion (base in A, gap in B).
- Identical informative columns are not markers.
- `identicalFraction` = identical informative columns / all informative columns.

## Origin inference (`originInference.js`)

Quality-aware **Viterbi segmentation** with two hidden states (parent A vs parent B).

### Emissions

| Mode | Rule |
|------|------|
| **Phred** (`mode: 'phred'`, `quality` set) | \(e = 10^{-Q/10}\); \(P(\text{match}\|\text{expected}) = 1-e\); \(P(\text{other base}) = e/3\) |
| **FASTA** (`mode: 'fasta'`, `quality` null) | Boltzmann weights from GENERAL scores (match +2, mismatch −3); normalized among expected / other / conflict. **No fabricated Q.** |

`mappingAmbiguous: true` → observation skipped (no emission).

### Transitions

DP scores use **log₁₀** probabilities so emissions and `switchPenalty` share units.

- Stay: cost 0.
- Switch: \(-\texttt{switchPenalty}\) (default 8).

### Outputs

- **Segments** of constant parent state over marker indices.
- **Transitions** with **uncertainty intervals** `[minSharedCol, maxSharedCol]` between the last upstream and first downstream informative marker. No precise breakpoint inside identical DNA.
- **Classification:** `parent_A_like`, `parent_B_like`, `single_switch`, `conversion_compatible`, `multiple_switches`, `ambiguous`, or `insufficient`.

## Related modules

- `conversionTracts.js` — A–B–A / B–A–B internal segments (`conversion_compatible_tract`; not `gene_conversion_proven`).
- `reciprocalProducts.js` — pairs of single-switch reads with opposite directions and overlapping uncertainty (`sequence_compatible_reciprocal`; not same physical event).
- `classifyPattern.js` — plain + technical labels for UI.
- `paintTracks.js` — shared-axis paint intervals (`A`, `B`, `shared`, `ambiguous`, `missing`).

## Limitations

Parental-origin inference from markers does **not** detect paranemic crossover (PX) topology or prove a specific repair pathway.