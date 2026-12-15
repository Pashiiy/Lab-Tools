# Sequence alignment — AB1 validation (SLY6_9)

**Oracle:** Biopython **1.86** (`Bio.SeqIO.read(..., "abi")`)  
**Read:** `SLY6_9-Premixed.ab1` (user-local; not in git)  
**Default path:** `~/Downloads/30-1404311157_ab1/SLY6_9-Premixed.ab1`  
**Test:** `src/apps/sequence-alignment/__tests__/ab1.real.fixture.test.mjs`

## Published summary metrics only

| Metric | Value |
|--------|-------|
| File size (bytes) | 232 967 |
| SHA-256 | `f057d1048af2c164a88417600c69f77b2e09aff431e3470a0f26918f0c5c3be5` |
| ABIF version | 101 |
| Sample name | SLY6_9-Premixed |
| Instrument model | 3730 |
| Basecaller | KB 1.4.0 |
| FWO_1 channel order | GATC |
| Sequence length | 568 |
| Quality length | 568 |
| Peak index length | 568 |
| Q min / max | 1 / 62 |
| Bases with Q ≥ 20 | 544 |
| Bases with Q ≥ 30 | 535 |
| `N` count | 19 |
| Peak index min / max | 3 / 6791 |
| Analyzed trace length (G/A/T/C) | 6821 each |
| Raw DATA1 length | 16627 |
| Biopython Mott trim length | 550 |
| Trim interval (half-open) | [17, 567) |
| Trimmed `N` count | 3 |

No base or trace **content** is recorded in repository documentation.

## Exact oracle mode

When `BENCHY_AB1_FIXTURE_DIR/.benchy-oracle/SLY6_9-Premixed.oracle.json` exists (generated via `extract_ab1_oracle.py`), the test performs **42** exact array comparisons (sequence, qualities, peaks, DATA1 and DATA9–12, trimmed sequence/qualities).

**Status:** AB1 parser **validated** against Biopython 1.86 for this read.