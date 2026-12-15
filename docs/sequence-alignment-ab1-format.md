# Sequence alignment — ABIF (.ab1) format (Benchy parser)

Benchy’s parser (`src/apps/sequence-alignment/import/ab1.js`) follows the Applied Biosystems ABIF layout as implemented in **Biopython 1.86 `Bio.SeqIO.AbiIO`**.

## Header and directory

| Region | Size | Content |
|--------|------|---------|
| Magic | 4 | `ABIF` |
| Version | 2 | UINT16 big-endian (e.g. `101` → v1.01) |
| Root `tdir` entry | 28 | Directory descriptor for tag table |
| Tag directory | N × 28 | One entry per tag |

### Directory entry (28 bytes, big-endian)

| Offset | Field | Type |
|--------|-------|------|
| 0 | Name | 4 × CHAR (space-padded) |
| 4 | Number | UINT32 (usually `1`) |
| 8 | Element type | UINT16 |
| 10 | Element size | UINT16 |
| 12 | Element count | UINT32 |
| 16 | Data size | UINT32 |
| 20 | Data offset | UINT32 (inline payload when data size ≤ 4) |
| 24 | Data handle | UINT32 |

Element types mirror Biopython `_BYTEFMT` (`BYTE`, `CHAR`, `SHORT`, `WORD`, `PSTRING`, …). Payloads larger than 4 bytes live at `dataOffset`; smaller values are stored inline starting at entry offset + 20.

## Tag preferences (call sets)

Benchy prefers **basecaller** tags over **edited** tags when both exist:

| Role | Preferred | Fallback |
|------|-----------|----------|
| Bases | `PBAS2` | `PBAS1` |
| Qualities | `PCON2` | `PCON1` |
| Peak locations | `PLOC2` | `PLOC1` |

Edited companions are exposed under `parsed.edited` for UI diffing but are not used as the primary sequence.

## Dye order and trace mapping (`FWO_1`)

`FWO_1` is four characters describing the order of dyes in analyzed channels, commonly `GATC`.

Analyzed electropherogram arrays:

| Tag | Typical role |
|-----|----------------|
| `DATA9`–`DATA12` | Basecaller-aligned traces (one per dye position in `FWO_1`) |

Benchy maps index `i` (0..3) in `FWO_1` to `DATA9 + i` and stores traces under keys `G`, `A`, `T`, `C` accordingly.

Raw acquisition channels (when present) use `DATA1`–`DATA4` and are kept in `rawTraces` separately from analyzed `DATA9`–`DATA12` (lengths often differ).

## Missing data policy

The parser **does not fabricate** qualities, peaks, or traces. Warnings explain what is missing; chromatogram UI requires analyzed or raw DATA arrays.

## Oracle generation

For local regression:

```bash
validation/sequence-alignment/.venv/bin/python \
  validation/sequence-alignment/extract_ab1_oracle.py /path/to/read.ab1 \
  -o /path/to/.benchy-oracle/read.oracle.json
```

See `docs/sequence-alignment-ab1-validation.md` for published summary metrics (no sequence content in docs).