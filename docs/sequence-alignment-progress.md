# Sequence Alignment — progress (Phases 0–7)

**Last updated:** 2026-12-15 (Parents workspace + simplified Setup)  
**Tool:** `sequence-alignment` (Benchy)  
**Continuation report:** `docs/sequence-alignment-continuation-report.md`  
**Recombination design:** `docs/sequence-alignment-recombination-design.md`

Statuses: `validated` · `implemented_unvalidated` · `experimental` · `planned` · `blocked`

## Test suite

| Suite | File | Role |
|-------|------|------|
| Pairwise fixtures A–H, L, Q | `alignment.fixtures.test.mjs` | Gotoh, orientation, CIGAR, coordinates |
| Variants | `variants.test.mjs` | Deletion / insertion / substitution calling |
| Import | `import.test.mjs` | FASTA, metadata, AB1 smoke |
| Junction / motif | `junction_motif.test.mjs` | Microhomology, motif helpers |
| Circular M-lite | `circular.test.mjs` | Doubled-ref origin-crossing read |
| AB1 malformed | `ab1.malformed.test.mjs` | Truncated / bad magic / garbage |
| AB1 real (SLY6_9) | `ab1.real.fixture.test.mjs` | Biopython 1.86 summary + optional oracle |
| MAFFT argv | `mafft.test.mjs` | Strategy flags / spawn argv (no binary) |
| Pairwise cross-val | `validation/.../run_cross_validation.mjs` | JS Gotoh vs Biopython (optional venv) |

Run: `npm run test:seq-align` · `npm run test:seq-align:ab1` · `npm run test:seq-align:cross`

**Current totals (this machine):** `npm run test:seq-align` → **227 passed** (includes 23 recombination fixtures); `npm run test:seq-align:cross` → **7,456** Biopython global score agreements.

## Phase 0 — Shell, persistence, tool registration

| Item | Status |
|------|--------|
| Tool registration + tabs + snapshot | `validated` |
| Help JSON | `implemented_unvalidated` |

## Phase 1 — Engine & import

| Item | Status |
|------|--------|
| Gotoh pairwise aligner | `validated` |
| Orientation detection | `validated` |
| CIGAR + coordinate maps | `validated` |
| Circular alignment + rotate / interval map | `experimental` (M-lite fixture) |
| Reference-indexed combined rows | `implemented_unvalidated` |
| MAFFT detect + argv builder | `validated` (unit tests) |
| FASTA / GenBank / AB1 import | `validated` (AB1 vs Biopython 1.86 — SLY6_9; minimal + malformed tests) |
| Aligned FASTA import | `implemented_unvalidated` |

## Phase 2 — QC, variants, export

| Item | Status |
|------|--------|
| Alignment metrics | `implemented_unvalidated` |
| Variant detect / normalize | `validated` (unit tests) |
| Deletion evidence classifier | `implemented_unvalidated` |
| Export FASTA / CSV tables / ZIP bundle + provenance | `implemented_unvalidated` |
| Chromatogram viewer (canvas, AB1 analyzed traces) | `implemented_unvalidated` (UX); data path `validated` via AB1 oracle |
| Biopython-compatible Mott trim | `validated` (SLY6_9 exact) |

## Phase 3 — Junctions, colonies, figures

| Item | Status |
|------|--------|
| Junction microhomology | `implemented_unvalidated` |
| Colony reconcile + IUPAC consensus | `implemented_unvalidated` |
| Deletion map / breakpoint hist / coverage viz builders | `implemented_unvalidated` |
| Phred / deletion-size / MH / rearrangement-class viz builders | `implemented_unvalidated` |
| Figures gallery (selectable panels + CSV/PNG export) | `implemented_unvalidated` |
| Breakpoints tab (standalone histograms) | `implemented_unvalidated` |

### Figures tab — implemented vs planned

| Figure | Status |
|--------|--------|
| Deletion location map | Implemented |
| Breakpoint start/end frequency (Recharts, unit: reads) | Implemented |
| Per-base D(x)/E(x) with gaps when E=0 | Implemented (binned when ref is long) |
| Coverage retained / deleted / uncovered | Implemented (binned when ref is long) |
| Individual deletion size bars | Implemented |
| Deletion size histogram | Implemented |
| Start vs end scatter | Implemented |
| Read quality table + AB1 Phred line chart | Implemented |
| Raw vs trimmed length comparison | Implemented (when trim differs from full read) |
| Microhomology length histogram | Implemented |
| Junction signature class bars | Implemented |
| Per-figure CSV export | Implemented |
| Panel PNG export (html2canvas) | Implemented |
| MAFFT / MSA summary figures | Planned (no MAFFT result charts) |
| Fisher / enrichment volcano or forest plots | Planned (stats stay on Statistics tab for now) |
| Synchronized cross-filter brushing between figures | Planned |
| SVG vector export for Recharts | Planned (PNG only today) |

## Phase 3b — Parents / sequence exchange (2026-12-15)

| Item | Status |
|------|--------|
| Simplified Setup (paste / file / pick reference) | `implemented_unvalidated` |
| Plain-language tabs (Quality, Changes, Parents, Stats) | `implemented_unvalidated` |
| Multiple Parent A/B references | `implemented_unvalidated` |
| Informative marker discovery | `validated` (synthetic fixtures) |
| Parental-origin DP + uncertainty intervals | `validated` (synthetic fixtures) |
| Conversion-compatible tracts | `validated` (synthetic) |
| Reciprocal-compatible pairs | `validated` (synthetic) |
| Origin paint tracks | `implemented_unvalidated` |
| Split alignment / physical evidence workspace | `planned` |
| PX topology claims | **Never** — explicitly disclaimed |

## Phase 4 — Motifs, repeats, stats

| Item | Status |
|------|--------|
| Motif search / discovery / enrichment | `experimental` |
| Repeat detection | `experimental` |
| Fisher / FDR / deletion frequency | `implemented_unvalidated` |

## Phase 5 — MSA & Electron sidecar

| Item | Status |
|------|--------|
| MAFFT Electron IPC + system binary | `implemented_unvalidated` (not bundled; see `sequence-alignment-mafft-integration.md`) |
| `runMafftAlignment` / Setup **Run MAFFT MSA** | `implemented_unvalidated` (explicit unavailable on web) |

## Phase 6 — Advanced alignment

| Item | Status |
|------|--------|
| Seed-and-extend / split align | `planned` |
| DNA folding / secondary structure | `planned` |
| Biopython pairwise cross-check | `validated` (global GENERAL via `test:seq-align:cross`) |
| Parasail SIMD cross-check | `planned` (not installed) |

## Phase 7 — Production hardening

| Item | Status |
|------|--------|
| Large-plasmid memory guards | `planned` |
| Full GenBank join / complement features | `planned` (limited joins today) |
| Private SLY2/SLY6 regression pack | `implemented_unvalidated` (local AB1 dir + gitignored oracles; SLY6_9 validated) |

## Validation docs

- `docs/sequence-alignment-validation-matrix.md`
- `docs/sequence-alignment-ab1-format.md`
- `docs/sequence-alignment-ab1-validation.md`
- `docs/sequence-alignment-quality-control.md`
- `docs/sequence-alignment-cross-validation.md`
- `docs/sequence-alignment-known-limitations.md`
- `validation/sequence-alignment/README.md`

## Known limitations

See `docs/sequence-alignment-known-limitations.md` (MAFFT blocked, Parasail not installed, semi_global vs Biopython, circular heuristic, local-only AB1 regression).