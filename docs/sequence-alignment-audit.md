# Sequence Alignment & Rearrangement Analyzer — Implementation Audit

**Date:** 2026-03-09  
**Status:** Phase 0 complete — proceeding to Phase 1  
**Tool id:** `sequence-alignment`  
**Source root:** `src/apps/sequence-alignment/`

---

## 1. Repository findings

| Area | Finding |
|------|---------|
| Product | Benchy `1.1.21` — Bloom Lab scientific workspace |
| Frontend | React 19.2 + Vite 8, **JSX only** (no TypeScript) |
| Shell | No React Router; tabs via `useTabManager` + `TOOLS[id].component` |
| Tool registration | Manual: `toolRegistry.js`, `sidebarNav.js`, `toolManifest.js`, `ToolIcons.jsx` |
| Design tokens | `--lt-*` in `src/shared/theme.css`; Carolina blue `#4B9CD3` confirmed |
| Theme | `html[data-theme=dark\|light]` via `useGlobalTheme` |
| Charting | Recharts 3.8; PNG via `shared/viz/exportChartPng.js`; SVG/PDF in figure-studio |
| Persistence | `.benchy` JSON + `useToolSnapshot`; IndexedDB / Electron KV |
| Backend | Colony Counter FastAPI/PyInstaller sidecar only |
| Existing DNA tools | **None** (no FASTA/AB1/MAFFT/Parasail). Endpoint “rearrangement” is colony repair scoring |
| Tests | Node-native `.test.mjs` (`npm run test:gel`, etc.) — no Vitest |
| Packaging | Electron 42 + Vercel static/PWA dual target |
| Accessibility | Partial ARIA; `prefers-reduced-motion`; follow shell patterns |

---

## 2. Reuse vs new components

### Reuse

- Shell: `AppShell`, `Sidebar`, `TopBar`, tab manager
- UI: `ToolHeader`, `LtTabs`, `ToolActionBar`, `FileDropZone`, `lt-btn` / `lt-input`
- Theme tokens (`--lt-*`)
- Persistence: `useToolSnapshot`, `.benchy` tool state slot
- Viz export: `exportNodeAsPng`, Recharts + figure-studio patterns
- File helpers: `fileDialog.js`, `trackRecentFile.js`
- Help: `helpRegistry` + JSON content pattern
- Electron IPC pattern from colony counter (for optional MAFFT sidecar)

### New (required)

- Entire `src/apps/sequence-alignment/` computational stack
- Pure-JS pairwise Gotoh aligner (web + Electron)
- FASTA / aligned FASTA / GenBank / AB1 parsers
- Coordinate maps, variant calling, normalization, junction/motif/repeat modules
- Alignment workspace UI + scientific figure builders
- Optional Electron MAFFT sidecar (`backend/sequence_alignment/`) — unavailable on web until WASM or install path exists
- Help content, progress docs, test fixtures

### Do not rebuild

- Shell architecture, `.benchy` schema container, global theme, other tools’ math

---

## 3. Computational execution strategy

See `docs/design-decisions.md` → **Sequence alignment compute architecture**.

| Capability | Engine | Availability |
|------------|--------|--------------|
| Global / semi-global / local pairwise | Pure JS Gotoh affine-gap (validated fixtures) | Web + Electron |
| Orientation detection | Dual-orientation pairwise comparison | Web + Electron |
| MSA (MAFFT v7) | Local Electron sidecar / installed `mafft` | Electron when present; **explicitly unavailable** on web |
| AB1 / FASTA / GenBank | Pure JS parsers | Web + Electron |
| Cross-validation | Optional Biopython PairwiseAligner / Parasail (Electron) | Optional; not required for primary path |

**Principles**

- Local processing by default; no third-party upload of sequence data
- Never silently substitute an inaccurate algorithm when MAFFT/Parasail unavailable
- Scientific math lives in testable modules under `engine/`, `variant/`, etc. — not in React components
- Dual alignment strategy: independent pairwise (primary variants) + optional MSA (comparative view) + reference-indexed combined pairwise view

---

## 4. Coordinate conventions

- **Internal:** zero-based half-open intervals `[start, end)`
- **UI:** one-based inclusive biological bases
- **Insertions / breakpoints:** explicit interbase coordinates
- Alignment-column ≠ reference coordinate (mandatory invariant)

---

## 5. Module layout

```
src/apps/sequence-alignment/
  SequenceAlignmentApp.jsx
  sequence-alignment.css
  hooks/useSequenceAlignment.js
  constants/          # scoring presets, thresholds
  engine/             # DNA utils, Gotoh pairwise, orientation, CIGAR, maps
  import/             # FASTA, GenBank, AB1, aligned FASTA, metadata
  qc/                 # trimming, identity metrics
  variant/            # detect, normalize, complex grouping, reconstruct
  junction/           # microhomology, inspector helpers
  motif/              # search, discovery, enrichment
  repeat/             # direct/inverted/homopolymer
  consensus/          # colony / technical replicate
  stats/              # Fisher, ranks, FDR, permutation helpers
  viz/                # figure data builders (Recharts-ready)
  export/             # FASTA/CSV/ZIP/report
  persistence/        # snapshot build/hydrate
  components/         # Setup, Alignment, QC, Variants, … views
  __tests__/          # Node .test.mjs + synthetic fixtures
```

---

## 6. Integration checklist

1. Register tool in `toolRegistry.js`, `sidebarNav.js`, `toolManifest.js`, `ToolIcons.jsx`
2. Help JSON + `helpRegistry.js`
3. `useToolSnapshot(instanceId, 'sequence-alignment', getSnapshot)`
4. `npm run test:seq-align` script
5. Update roadmap / project-overview when Phase 1+ land
6. Document MAFFT packaging if/when sidecar is bundled

---

## 7. License notes

- Pure JS aligner: Benchy-owned code
- MAFFT (BSD-like): review redistribution before bundling binary
- Parasail (BSD/MIT variants): review if bundled
- Biopython (Biopython License): optional Electron validation only
- Do not copy Benchling/SnapGene proprietary assets or code

---

## 8. Risks / blockers

| Risk | Mitigation |
|------|------------|
| Architecture rule “no new backend” | Design decision documents Electron sidecar as colony-counter peer; pairwise is in-process JS |
| Web without MAFFT | UI marks MSA unavailable; pairwise analysis remains fully functional |
| Large DP memory | Estimate cost; refuse unbounded NW on huge plasmids; seed-and-extend planned Phase 6+ |
| Private SLY2/SLY6 data | Never commit; user-local regression only |
| GPL alignment tools | Prefer MAFFT/Parasail licenses; do not bundle GPL without product approval |
