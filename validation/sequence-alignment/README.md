# Sequence alignment — local validation

Independent regression tooling for Benchy `sequence-alignment`. Nothing here ships in the Electron build; it lives beside the app for oracle generation and cross-checks.

## Prerequisites

- **Node** ≥ 22 (repo root `npm install` already done for app tests)
- **Biopython 1.86** in a local venv (not committed):

```bash
cd validation/sequence-alignment
python3 -m venv .venv
.venv/bin/pip install biopython==1.86
```

The venv path is gitignored. CI does not require it; Python-backed checks **skip** cleanly when `.venv` is absent.

## Real AB1 fixtures (local only)

Unpublished `.ab1` reads must **never** be copied into git. Point tests at your machine:

```bash
export BENCHY_AB1_FIXTURE_DIR="/path/to/30-1404311157_ab1"
npm run test:seq-align:ab1
```

Optional exact array compare: generate an oracle next to the read (also gitignored via `**/.benchy-oracle/`):

```bash
.venv/bin/python extract_ab1_oracle.py \
  "$BENCHY_AB1_FIXTURE_DIR/SLY6_9-Premixed.ab1" \
  -o "$BENCHY_AB1_FIXTURE_DIR/.benchy-oracle/SLY6_9-Premixed.oracle.json"
```

## Scripts

| Script | Purpose |
|--------|---------|
| `extract_ab1_oracle.py` | Biopython 1.86 JSON oracle (sequence, Q, peaks, DATA1–4/9–12, abi-trim) |
| `pairwise_oracle.py` | `Bio.Align.PairwiseAligner` CLI/stdin JSON oracle |
| `run_cross_validation.mjs` | Random + exhaustive tiny pairs: JS Gotoh vs Biopython scores |

## npm scripts (repo root)

```bash
npm run test:seq-align          # unit + integration (includes AB1 real fixture when present)
npm run test:seq-align:ab1      # SLY6_9 local AB1 regression only
npm run test:seq-align:cross    # pairwise score cross-validation
```

## Docs

See `docs/sequence-alignment-*.md` for the validation matrix, AB1 format notes, QC algorithms, cross-validation policy, and known limitations.