# Sequence alignment — validation matrix

**Last updated:** 2026-03-09

| Capability | Automated test | External oracle | Status |
|------------|----------------|-----------------|--------|
| Gotoh pairwise (global/local/semi_global) | `alignment.fixtures.test.mjs`, `variants.test.mjs` | Biopython `PairwiseAligner` global/local via `npm run test:seq-align:cross` | **validated** (global/local scores vs Bio 1.86) |
| Scoring presets (GENERAL, LARGE_DELETION, …) | Fixture rescoring | Partial (cross-val uses GENERAL only) | **implemented_unvalidated** (fractional extend presets) |
| FASTA / GenBank import | `import.test.mjs` | — | **implemented_unvalidated** |
| ABIF (.ab1) parser | `import.test.mjs` (minimal writer), `ab1.malformed.test.mjs` | Biopython 1.86 `SeqIO.read(..., "abi")` | **validated** (structure + SLY6_9 summary) |
| ABIF exact arrays | `ab1.real.fixture.test.mjs` (when local oracle JSON present) | `extract_ab1_oracle.py` | **validated** (local-only, 42/42 checks with oracle) |
| Biopython Mott trim (`abi-trim`) | Real fixture trim bounds | `_abi_trim` | **validated** (SLY6_9) |
| Sliding-window Q trim | — | — | **implemented_unvalidated** |
| Variant calling | `variants.test.mjs` | — | **validated** (unit) |
| Circular M-lite | `circular.test.mjs` | — | **experimental** |
| MAFFT MSA | — | MAFFT CLI | **blocked** (no bundled binary) |
| Parasail SIMD aligner | — | — | **planned** (not installed) |

## Commands

```bash
npm run test:seq-align           # full JS suite + malformed AB1 + real AB1 (skip if missing)
npm run test:seq-align:ab1       # local SLY6_9 regression only
npm run test:seq-align:cross     # JS vs Biopython pairwise scores (needs .venv)
```

## Local-only assets (never commit)

- Unpublished `.ab1` reads (`*.ab1` gitignored except `minimal.ab1`)
- `validation/sequence-alignment/.venv/`
- `**/.benchy-oracle/` JSON dumps
- `validation/sequence-alignment/local-fixtures/`