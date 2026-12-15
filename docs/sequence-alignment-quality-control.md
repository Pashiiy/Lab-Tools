# Sequence alignment — quality control / trimming

## Biopython Mott (`abi-trim`) — default for AB1

Implementation: `biopythonMottTrim` in `src/apps/sequence-alignment/qc/trim.js`.

This reproduces **Biopython 1.86** `Bio.SeqIO.AbiIO._abi_trim`:

- Per-base score increment: `cutoff - 10^(-Q/10)` with default `cutoff = 0.05`
- Reads ≤ 20 bp are returned **untrimmed**
- Cumulative score starts at 0; index 0 is never chosen as trim start solely from negative run
- Trim start: first index where cumulative score becomes **> 0**
- Trim end: index of maximum cumulative score (half-open end)

Validated on **SLY6_9-Premixed** (trim length 550, interval [17, 567)).

## Sliding-window trim — separate algorithm

`slidingWindowTrim` applies a **mean quality** threshold over a fixed window. It is **not** labeled as Mott and does not claim Biopython parity.

Use when you want a simple Q-window clip; do not expect identical endpoints vs `abi-trim`.

## Fixed / manual trim

`fixedTrim` and `manualTrim` apply explicit coordinate cuts for reviewer overrides. They do not inspect quality scores.

## Variant calling boundary

Trimming adjusts which bases are visible for display and downstream manual review. Variant detection runs on **alignment coordinates** from pairwise Gotoh, not on trim endpoints directly — but partial reads and low-Q tails can affect alignments if not trimmed first.