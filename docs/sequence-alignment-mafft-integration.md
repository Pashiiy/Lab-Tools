# Sequence Alignment — MAFFT integration (Electron)

**Last updated:** 2026-03-09

## Summary

Multiple-sequence alignment (MSA) uses a **system-installed MAFFT** binary invoked from the Electron main process. The renderer never spawns shells or concatenates command strings. On the **Vercel web / PWA** build, MAFFT is **explicitly unavailable** with a fixed user-visible reason — pairwise Gotoh alignment remains available.

## Discovery order

1. `process.env.MAFFT_PATH` (main process)
2. User-configured path in Electron KV store (`sequenceAlignment.mafftBinaryPath`) via IPC `sequenceAlignment:mafftSetBinaryPath`
3. `/opt/homebrew/bin/mafft`, `/usr/local/bin/mafft`
4. `which mafft` (or `where mafft` on Windows)

`sequenceAlignment:mafftVersion` runs `mafft --version` on the resolved binary.

## IPC (preload → main)

| Channel | Purpose |
|---------|---------|
| `sequenceAlignment:mafftVersion` | Resolve binary + version string |
| `sequenceAlignment:mafftAlign` | `{ strategy, fastaText, options? }` → aligned FASTA on stdout |
| `sequenceAlignment:mafftSetBinaryPath` | Persist optional user binary path |
| `sequenceAlignment:mafftCancel` | SIGTERM on in-flight alignment (best-effort) |

Preload surface: `window.electronAPI.sequenceAlignment.*` (see `electron/preload.cjs`).

## Strategies (MAFFT 7 flags)

| UI id | argv flags |
|-------|------------|
| `auto` | `--auto` |
| `ginsi` | `--globalpair --maxiterate 1000` |
| `linsi` | `--localpair --maxiterate 1000` |
| `einsi` | `--genafpair --maxiterate 1000` |
| `fftns2` | `--retree 2 --maxiterate 0` |

Argv construction is shared conceptually between `src/apps/sequence-alignment/engine/mafft.js` (renderer/tests) and `electron/sequenceAlignmentMafftService.cjs` (main spawn). Threads: `--thread N` (default 1).

## Execution flow

1. Renderer builds multi-FASTA (reference + trimmed samples) via `serializeFasta`.
2. Main writes a temp directory, rewrites headers to stable `benchy_seq_0001` IDs, spawns `mafft` with an argv array, captures stdout/stderr, enforces timeout (default 10 min), deletes temps.
3. Result stored in tool state as `msa` / `msaRun` — **separate** from pairwise `alignments` / `analysisRun`.

## GPL / redistribution

**Benchy does not bundle MAFFT.** MAFFT is GPL-licensed; shipping the binary inside the Electron installer would trigger distribution obligations Benchy has not taken on. Users install MAFFT themselves (Homebrew, apt, conda, etc.) or set `MAFFT_PATH`. A future option could document optional user-provided paths or a validated WASM port (see `docs/design-decisions.md`).

## Code map

| File | Role |
|------|------|
| `electron/sequenceAlignmentMafftService.cjs` | Discovery, spawn, temp FASTA |
| `electron/main.cjs` | IPC handlers |
| `electron/preload.cjs` | `contextBridge` API |
| `src/apps/sequence-alignment/engine/mafft.js` | Availability + argv + `runMafftAlignment` |
| `src/apps/sequence-alignment/hooks/useSequenceAlignment.js` | `runMafftMsa`, async availability probe |
| `src/apps/sequence-alignment/components/SetupView.jsx` | Run MAFFT MSA control |

## Tests

- `src/apps/sequence-alignment/__tests__/mafft.test.mjs` — argv arrays (no binary)
- Full seq-align suite: `npm run test:seq-align`

End-to-end MAFFT alignment is manual/Electron-only when `mafft` is installed locally.