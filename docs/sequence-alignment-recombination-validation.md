# Recombination / parental-origin validation

## Automated tests

Run with the sequence-alignment test chain:

```bash
npm run test:seq-align
```

Dedicated file: `src/apps/sequence-alignment/__tests__/recombination.test.mjs`

All fixtures use **synthetic** DNA (`synthDna`); no real unpublished sequences.

| Fixture | Intent |
|---------|--------|
| 1 | Identical parents → zero markers, `insufficient`, no invented switches |
| 2 | Chimeric read (A then B) → `single_switch`, one transition, uncertainty between flanking markers |
| 3 | A–B–A observations → `conversion_compatible` + conversion-compatible tract |
| 4 | One low-Q conflicting marker → does not produce `multiple_switches` (high switch penalty) |
| 5 | Opposite single-switch reads → `sequence_compatible_reciprocal` pair |
| 6 | Two distant markers → wide uncertainty span; no `breakpoint` / midpoint-as-truth field |

## Manual checks (when wiring UI)

- Parent alignment uses existing Gotoh global aligner and GENERAL scores.
- Excluded markers (`excludeMarker`) are omitted from DP.
- Paint track marks ambiguous bands between flanking markers at switches.
- UI copy must avoid claiming gene conversion **proven** or reciprocal products from **one** molecular event.

## Cross-validation

Pairwise oracle scripts under `validation/sequence-alignment/` cover alignment math only; recombination logic is validated via the fixtures above.