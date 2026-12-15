# Sequence alignment — cross-validation (JS vs Biopython)

## Scope

| Engine | Location | Role |
|--------|----------|------|
| Benchy Gotoh | `src/apps/sequence-alignment/engine/pairwiseAligner.js` | Production pairwise aligner |
| Biopython | `validation/sequence-alignment/pairwise_oracle.py` | Regression oracle |

Automated runner: `validation/sequence-alignment/run_cross_validation.mjs` (`npm run test:seq-align:cross`).

## What is compared

- **Mode:** `global` (primary gate)
- **Scores:** `GENERAL` preset (`match=2`, `mismatch=-3`, `gapOpen=-8`, `gapExtend=-1`)
- **Metric:** alignment **score** only (aligned strings may differ when ties exist)
- **Volume:** 400 random pairs (max length 24) + exhaustive all pairs over `{A,C,G,T}` with lengths **1–3** (batched oracle; subset of the ≤4 space for runtime/buffer limits)

Local mode: informational sample of 50 random pairs (logged; not a release gate).

## Biopython gap scoring convention

`Bio.Align.PairwiseAligner` (1.86):

- `match_score` / `mismatch_score`: substitution scores
- `open_gap_score` / `extend_gap_score`: affine gap **penalties** (negative, same sign as Benchy)

Affine gap cost for length `k ≥ 1`: `open + (k - 1) * extend`.

Benchy uses the same affine definition in `scoreAlignedPair` / Gotoh DP.

## Known oracle gaps

| Benchy mode | Biopython `PairwiseAligner` |
|-------------|----------------------------|
| `global` | `mode='global'` — **compared** |
| `local` | `mode='local'` — spot-checked |
| `semi_global` | **No native equivalent** — free gaps at reference start (Gotoh row 0) differ from Biopython global end-gap treatment |

Do not expect automated parity tests for `semi_global` until a documented emulation strategy exists.

## AB1 oracles

AB1 cross-check is separate: `ab1.real.fixture.test.mjs` + optional `extract_ab1_oracle.py` JSON. Pairwise cross-validation does not read `.ab1` files.

## Environment

Requires local venv at `validation/sequence-alignment/.venv` with `biopython==1.86`. Missing venv → cross-validation **skips** (exit 0 with skip message).