#!/usr/bin/env python3
"""
Extract a Biopython 1.86 ABI oracle JSON from a local .ab1 file.

For local regression only — do not commit generated oracles or unpublished reads.

Usage:
  validation/sequence-alignment/.venv/bin/python \\
    validation/sequence-alignment/extract_ab1_oracle.py \\
    /path/to/read.ab1 \\
    [-o /path/to/read.oracle.json]

Stdout is used when -o is omitted.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from Bio import SeqIO
from Bio.SeqIO.AbiIO import _abi_trim


def _bytes_field(raw: dict, key: str) -> str | None:
    val = raw.get(key)
    if val is None:
        return None
    if isinstance(val, (bytes, bytearray)):
        return val.decode("ascii", errors="replace")
    return None


def extract_oracle(ab1_path: Path) -> dict:
    record = SeqIO.read(str(ab1_path), "abi")
    raw = record.annotations.get("abif_raw", {})

    sequence = str(record.seq).upper()
    qualities = list(record.letter_annotations.get("phred_quality", []))
    peaks_tag = raw.get("PLOC2") or raw.get("PLOC1")
    peaks = list(peaks_tag) if peaks_tag is not None else []

    trimmed = _abi_trim(record)
    trimmed_seq = str(trimmed.seq)
    trimmed_quals = list(trimmed.letter_annotations.get("phred_quality", []))

    def data_array(index: int) -> list[int] | None:
        key = f"DATA{index}"
        val = raw.get(key)
        if val is None:
            return None
        return [int(x) for x in val]

    file_bytes = ab1_path.read_bytes()

    metadata = {
        "source_file": ab1_path.name,
        "file_size": len(file_bytes),
        "sha256": hashlib.sha256(file_bytes).hexdigest(),
        "abif_version": record.annotations.get("abif_raw", {}).get("Vers1"),
        "sample_name": _bytes_field(raw, "SMPL1"),
        "instrument_model": _bytes_field(raw, "MODL1"),
        "basecaller_version": _bytes_field(raw, "SVER2"),
        "software_version": _bytes_field(raw, "SVER1"),
        "fwo_1": (
            raw.get("FWO_1").decode("ascii", errors="replace")
            if isinstance(raw.get("FWO_1"), (bytes, bytearray))
            else None
        ),
        "biopython_version": "1.86",
        "trim_algorithm": "Bio.SeqIO.AbiIO._abi_trim (abi-trim)",
    }

    oracle = {
        "metadata": metadata,
        "sequence": sequence,
        "qualities": qualities,
        "peaks": peaks,
        "trimmed_sequence": trimmed_seq,
        "trimmed_qualities": trimmed_quals,
        "trim_start": None,
        "trim_end": None,
        "DATA1": data_array(1),
        "DATA2": data_array(2),
        "DATA3": data_array(3),
        "DATA4": data_array(4),
        "DATA9": data_array(9),
        "DATA10": data_array(10),
        "DATA11": data_array(11),
        "DATA12": data_array(12),
    }

    # Infer half-open trim interval from lengths vs original (matches Benchy tests)
    if qualities and trimmed_quals:
        # Re-find interval by scanning prefix/suffix lengths when unique
        n = len(sequence)
        ts = len(trimmed_seq)
        if ts <= n:
            # Common case: single contiguous trim
            for start in range(n - ts + 1):
                if sequence[start : start + ts] == trimmed_seq:
                    oracle["trim_start"] = start
                    oracle["trim_end"] = start + ts
                    break

    return oracle


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract AB1 oracle JSON via Biopython 1.86")
    parser.add_argument("ab1_path", type=Path, help="Path to .ab1 file")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        help="Output JSON path (default: stdout)",
    )
    args = parser.parse_args()

    if not args.ab1_path.is_file():
        print(f"error: not a file: {args.ab1_path}", file=sys.stderr)
        return 1

    try:
        oracle = extract_oracle(args.ab1_path)
    except Exception as exc:  # noqa: BLE001 — CLI surface
        print(f"error: {exc}", file=sys.stderr)
        return 1

    payload = json.dumps(oracle, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
        print(f"wrote {args.output}", file=sys.stderr)
    else:
        print(payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())