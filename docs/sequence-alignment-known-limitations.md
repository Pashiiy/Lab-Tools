# Sequence alignment — known limitations

## External tooling

| Item | Status | Notes |
|------|--------|-------|
| MAFFT binary / Electron sidecar | **blocked** | No bundled MAFFT; `runMafftAlignment` reports unavailable on web/default builds |
| Parasail | **planned** | Not installed; no SIMD cross-check yet |
| Biopython | **local dev only** | Venv under `validation/sequence-alignment/.venv`; not a runtime dependency |

## Alignment semantics

- **semi_global** (free gaps at reference start) is implemented in Gotoh but is **not** identical to Biopython `PairwiseAligner` global/local modes.
- **Circular** alignment uses a doubled-reference heuristic (`circular.test.mjs`); not a full seed-and-extend circular aligner.
- **MAFFT_BENCHLING_STYLE** constants document intended MSA parameters; JS pairwise does not call MAFFT.

## ABIF / chromatograms

- Parser validated vs Biopython 1.86 for local fixture **SLY6_9**; other instruments may expose optional tags Benchy does not surface in UI.
- Without `DATA9`–`DATA12` (and valid `FWO_1`), chromatograms are unavailable — by design, no synthetic traces.
- Repository excludes real `.ab1` reads except `minimal.ab1` test fixture.

## Import / genomics features

- GenBank feature parsing is basic; complex joins and remote accession fetch are not implemented.
- Aligned FASTA import is heuristic; coordinate mapping must be validated per workflow.

## QC

- Sliding-window trim ≠ Biopython Mott; only `biopythonMottTrim` claims abi-trim parity.

## Privacy / regression packs

- Private SLY2/SLY6 plate sets remain **user-local** (`BENCHY_AB1_FIXTURE_DIR`); not committed.