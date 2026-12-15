#!/usr/bin/env python3
"""
Biopython 1.86 PairwiseAligner oracle for Benchy cross-validation.

Gap scoring convention (Biopython ≥1.79):
  - match_score / mismatch_score: substitution scores (match typically positive)
  - open_gap_score / extend_gap_score: usually **negative** penalties, aligned with
    Benchy's affine model: cost(k) = open + (k-1)*extend for k≥1

Modes:
  - global: full Needleman–Wunsch (both end gaps penalized)
  - local: Smith–Waterman

Benchy also implements semi_global (free gaps at reference start; penalized at ends).
Biopython does not expose an identical semi-global mode — cross-validation documents
global and local first; semi_global is JS-only unless you emulate with end-gap overrides.

Usage (stdin JSON):
  echo '{"reference":"ACGT","query":"ACG","mode":"global","scores":{"match":2,"mismatch":-3,"gapOpen":-8,"gapExtend":-1}}' \\
    | validation/sequence-alignment/.venv/bin/python validation/sequence-alignment/pairwise_oracle.py

Or CLI:
  .../pairwise_oracle.py --reference ACGT --query ACG --mode global \\
    --match 2 --mismatch -3 --gap-open -8 --gap-extend -1
"""

from __future__ import annotations

import argparse
import json
import sys

from Bio.Align import PairwiseAligner


def configure_aligner(mode: str, scores: dict) -> PairwiseAligner:
    aligner = PairwiseAligner()
    aligner.mode = mode
    # Ignore Benchy preset metadata (id, label, …) if present in JSON payloads.
    aligner.match_score = float(scores["match"])
    aligner.mismatch_score = float(scores["mismatch"])
    aligner.open_gap_score = float(scores.get("gapOpen", scores.get("open_gap_score", -8)))
    aligner.extend_gap_score = float(scores.get("gapExtend", scores.get("extend_gap_score", -1)))
    return aligner


def align_pair(reference: str, query: str, mode: str, scores: dict) -> dict:
    ref = "".join(reference.upper().split())
    q = "".join(query.upper().split())
    aligner = configure_aligner(mode, scores)
    if not ref or not q:
        return {
            "score": None,
            "aligned_reference": "",
            "aligned_query": "",
            "mode": mode,
            "scores": scores,
            "engine": "Biopython.PairwiseAligner",
            "biopython_version": "1.86",
        }

    alignment = aligner.align(ref, q)[0]
    aligned_ref = str(alignment[0])
    aligned_query = str(alignment[1])

    return {
        "score": float(alignment.score),
        "aligned_reference": aligned_ref,
        "aligned_query": aligned_query,
        "mode": mode,
        "scores": scores,
        "engine": "Biopython.PairwiseAligner",
        "biopython_version": "1.86",
        "limitations": (
            "semi_global (Benchy Gotoh free-start) is not a native PairwiseAligner mode; "
            "compare global/local only in automated cross-validation."
            if mode == "semi_global"
            else None
        ),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pairwise alignment oracle (Biopython 1.86)")
    parser.add_argument("--reference", "-r", help="Reference sequence")
    parser.add_argument("--query", "-q", help="Query sequence")
    parser.add_argument("--mode", "-m", default="global", choices=["global", "local", "semi_global"])
    parser.add_argument("--match", type=float, default=2)
    parser.add_argument("--mismatch", type=float, default=-3)
    parser.add_argument("--gap-open", type=float, default=-8)
    parser.add_argument("--gap-extend", type=float, default=-1)
    parser.add_argument("--stdin-json", action="store_true", help="Read one JSON object from stdin")
    args = parser.parse_args()

    if args.stdin_json or (not args.reference and not args.query):
        try:
            payload = json.load(sys.stdin)
        except json.JSONDecodeError as exc:
            print(json.dumps({"error": str(exc)}))
            return 1

        if isinstance(payload.get("cases"), list):
            scores_default = {
                "match": args.match,
                "mismatch": args.mismatch,
                "gapOpen": args.gap_open,
                "gapExtend": args.gap_extend,
            }
            results = []
            for case in payload["cases"]:
                mode = case.get("mode", "global")
                scores = {**scores_default, **(case.get("scores") or {})}
                results.append(
                    align_pair(
                        case.get("reference", ""),
                        case.get("query", ""),
                        mode,
                        scores,
                    )
                )
            print(json.dumps({"results": results}))
            return 0

        reference = payload.get("reference", "")
        query = payload.get("query", "")
        mode = payload.get("mode", "global")
        scores = payload.get("scores") or {}
        scores.setdefault("match", args.match)
        scores.setdefault("mismatch", args.mismatch)
        scores.setdefault("gapOpen", args.gap_open)
        scores.setdefault("gapExtend", args.gap_extend)
    else:
        reference = args.reference or ""
        query = args.query or ""
        mode = args.mode
        scores = {
            "match": args.match,
            "mismatch": args.mismatch,
            "gapOpen": args.gap_open,
            "gapExtend": args.gap_extend,
        }

    if mode == "semi_global":
        result = align_pair(reference, query, "global", scores)
        result["mode_requested"] = "semi_global"
        result["warning"] = "Returned global alignment; semi_global not native in Biopython."
    else:
        result = align_pair(reference, query, mode, scores)

    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())