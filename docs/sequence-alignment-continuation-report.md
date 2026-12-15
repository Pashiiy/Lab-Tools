# Sequence Alignment — Continuation Completion Report

**Date:** 2026-03-09  
**Tool:** `sequence-alignment`  
**Scope:** Native AB1, independent validation, MAFFT Electron path, figures expansion

---

## Critical defect discovered and fixed

### ABIF directory parser (blocking)

The previous JavaScript ABIF parser used an incorrect directory-entry layout (`elementType` at +6, conflated size/count, `dataOffset` read from the wrong header field). Against real Applied Biosystems files it returned **empty sequences** and “tags not found” warnings.

**Correction:** Rewrote `src/apps/sequence-alignment/import/ab1.js` to match the ABIF specification / Biopython `AbiIO` layout:

| Field | Offset |
|-------|-------:|
| Tag name | 0 |
| Tag number | 4 |
| Element type | 8 |
| Element size | 10 |
| Element count | 12 |
| Data size | 16 |
| Data offset / inline | 20 |
| Data handle | 24 |

Inline payloads (`dataSize ≤ 4`) are read from the entry’s data-offset field. Prefer **PBAS2/PCON2/PLOC2**. Map **DATA9–12** via **FWO_1**. Keep **DATA1–4** as raw traces separately.

### Mott trimming

Replaced an approximate Mott implementation with **`biopythonMottTrim`**, reproducing Biopython 1.86 `_abi_trim` (cutoff 0.05, cumulative score rules, segment ≤20 untrimmed).

---

## SLY6_9-Premixed.ab1 acceptance (local fixture)

| Check | Result |
|-------|--------|
| Size 232,967 | Pass |
| SHA-256 `f057d104…c3be5` | Pass |
| 568 bases / qualities / peaks | Pass |
| Q20=544, Q30=535, N=19 | Pass |
| FWO_=GATC → DATA9=G … DATA12=C | Pass |
| DATA9–12 length 6,821; DATA1 length 16,627 | Pass |
| Biopython Mott trim → 550 bp, `[17,567)` | Pass |
| Exact array equality vs Biopython 1.86 oracle | Pass (local `.benchy-oracle`, not in git) |
| All 30 experimental AB1s parse | Pass (0 failures) |

**Privacy:** AB1 binaries and oracles remain outside the repository (gitignored `*.ab1` except synthetic `minimal.ab1`).

---

## Independent alignment validation

| Suite | Result |
|-------|--------|
| `npm run test:seq-align` | **204 passed**, 0 failed (includes real AB1 when fixture present) |
| `npm run test:seq-align:cross` | **7,456** global GENERAL score agreements vs Biopython 1.86; 0 failed |
| Local mode spot check | 50/50 scores match (informational) |
| Parasail | **Not installed** — skipped |
| Semi-global vs Biopython | Documented semantic mismatch risk — not forced equal |

---

## MAFFT

| Item | Status |
|------|--------|
| Electron IPC (`sequenceAlignment:mafft*`) | Implemented |
| Safe argv strategies (auto/G-INS-i/L-INS-i/E-INS-i/FFT-NS-2) | Validated (unit tests) |
| System binary discovery | Implemented |
| Bundled binary | **Not shipped** (GPL redistrib documented) |
| Binary on this machine | **Not found** — UI shows unavailable until `brew install mafft` or `MAFFT_PATH` |
| Web/PWA | Explicit unavailable |

---

## UI / workflow status

| Capability | Status |
|------------|--------|
| Drag-drop AB1 (native, no FASTA conversion) | Implemented |
| Canvas chromatogram (analyzed traces, Q track, RC remap) | Implemented |
| Biopython-compatible + window/fixed/manual trim | Implemented |
| Pairwise global/semi-global/local + orientation | Validated |
| Variant / junction / motif / colony tabs | Implemented |
| Figures gallery (11 panels incl. D/E frequency, Phred, coverage) | Implemented |
| CSV / FASTA / ZIP export | Implemented |
| Linked deletion→chromatogram junction (flanking bases) | Implemented |
| Full mandatory figure list (26+) | Partial — see progress doc |
| Workers / memory guards | Planned |
| Reference `3050 3051` end-to-end | **Blocked** until user supplies reference FASTA (not fabricated) |

---

## Commands

```bash
npm run test:seq-align          # core + AB1 + MAFFT argv
npm run test:seq-align:ab1      # SLY6_9 local fixture
npm run test:seq-align:cross    # Biopython pairwise oracle
```

Optional oracle regenerate:

```bash
validation/sequence-alignment/.venv/bin/python \
  validation/sequence-alignment/extract_ab1_oracle.py \
  ~/Downloads/30-1404311157_ab1/SLY6_9-Premixed.ab1 \
  -o ~/Downloads/30-1404311157_ab1/.benchy-oracle/SLY6_9-Premixed.oracle.json
```

---

## Remaining blockers / next priorities

1. Install MAFFT locally and validate real MSA outputs on the 30-read set.  
2. Provide reference sequence `3050 3051` (932 bp) for end-to-end experimental regression.  
3. Parasail cross-check environment.  
4. Remaining publication figures (arc, logos, violin, feature disruption, scoring sensitivity).  
5. Web Workers for batch AB1 + alignment; blob-backed AB1 persistence in `.benchy`.  
6. Split-alignment / DNA folding (Stage I).

---

## Docs updated

- `docs/sequence-alignment-ab1-format.md`
- `docs/sequence-alignment-ab1-validation.md`
- `docs/sequence-alignment-quality-control.md`
- `docs/sequence-alignment-cross-validation.md`
- `docs/sequence-alignment-validation-matrix.md`
- `docs/sequence-alignment-mafft-integration.md`
- `docs/sequence-alignment-known-limitations.md`
- `docs/sequence-alignment-progress.md`
- `docs/design-decisions.md`
