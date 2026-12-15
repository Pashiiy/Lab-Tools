"""
Dense-cluster recall: second-pass detection + LoG safety net.

Targets undercounting in crowded regions without loosening sparse plates.
Accuracy > speed — re-pass is intentionally expensive and ROI-limited.
"""
from __future__ import annotations

import cv2
import numpy as np
from skimage.feature import blob_log

from .candidates import _log_peaks, extract_component_mask, split_merged_region
from .confidence import score_and_threshold
from .preprocessing import IMAGING_GELBOX
from .resolution_enhance import enhance_work_crop, map_colonies_to_original
from .scale_estimate import scale_params
from .stability import stability_detect


def _colony_presence_map(
    shape_hw: tuple[int, int],
    colonies: list[dict],
    radius_mult: float = 1.6,
) -> np.ndarray:
    """Binary map of pixels already covered by a detected colony disk."""
    h, w = shape_hw
    covered = np.zeros((h, w), dtype=np.uint8)
    for c in colonies:
        rad = max(2, int(round(float(c.get("radius") or 4.0) * radius_mult)))
        cv2.circle(covered, (int(round(c["x"])), int(round(c["y"]))), rad, 255, -1)
    return covered


def build_dense_gap_mask(
    binary: np.ndarray,
    work_mask: np.ndarray,
    colonies: list[dict],
    est_radius: float,
) -> np.ndarray:
    """
    Pixels that look colony-like (binary) but sit outside existing detections —
    typical missed seeds inside dense clusters.
    """
    if binary is None or not np.any(binary):
        return np.zeros(work_mask.shape, dtype=np.uint8)
    covered = _colony_presence_map(binary.shape[:2], colonies, radius_mult=1.35)
    gaps = cv2.bitwise_and(binary, cv2.bitwise_not(covered))
    gaps[work_mask == 0] = 0
    # Keep only gap blobs of plausible colony size
    min_a = max(4, int(np.pi * (est_radius * 0.35) ** 2))
    max_a = int(np.pi * (est_radius * 3.5) ** 2)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(gaps, connectivity=8)
    keep = np.zeros_like(gaps)
    for i in range(1, n):
        a = int(stats[i, cv2.CC_STAT_AREA])
        if min_a <= a <= max_a:
            keep[labels == i] = 255
    # Also include neighborhood around gap seeds for context
    if np.any(keep):
        k = max(3, int(round(est_radius * 2.2)) | 1)
        keep = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        keep = cv2.bitwise_and(keep, work_mask)
    return keep


def log_safety_net(
    gray_raw: np.ndarray,
    work_mask: np.ndarray,
    gap_mask: np.ndarray,
    colonies: list[dict],
    params: dict,
    imaging_mode: str,
) -> tuple[list[dict], list[tuple[float, float]]]:
    """
    Multi-scale LoG over dense gap regions — catch colonies that never entered
    the stability binary. Candidates must pass size/contrast gates.
    """
    if gap_mask is None or not np.any(gap_mask) or gray_raw is None:
        return [], []

    est_r = float(params.get("estimated_radius") or 6.0)
    est_a = float(params.get("estimated_area") or max(20.0, np.pi * est_r * est_r))
    log_sigma = float(params.get("log_sigma") or max(1.0, est_r / np.sqrt(2.0)))

    src = gray_raw.astype(np.float32).copy()
    src[gap_mask == 0] = 0
    mx = float(src.max()) or 1.0
    try:
        blobs = blob_log(
            src / mx,
            min_sigma=max(0.6, log_sigma * 0.45),
            max_sigma=max(log_sigma * 1.35, log_sigma + 0.4),
            num_sigma=7,
            threshold=0.055,
            overlap=0.35,
        )
    except Exception:
        return [], []

    existing = _colony_presence_map(gray_raw.shape[:2], colonies, radius_mult=1.15)
    recovered: list[dict] = []
    peak_pts: list[tuple[float, float]] = []
    min_sep = max(1.5, est_r * 0.55)

    for row in blobs:
        y, x, sig = float(row[0]), float(row[1]), float(row[2])
        yi, xi = int(round(y)), int(round(x))
        if not (0 <= yi < gray_raw.shape[0] and 0 <= xi < gray_raw.shape[1]):
            continue
        if gap_mask[yi, xi] == 0 or work_mask[yi, xi] == 0:
            continue
        if existing[yi, xi] > 0:
            continue
        # Local contrast vs ring
        rad = max(2, int(round(sig * np.sqrt(2))))
        y0, y1 = max(0, yi - rad * 2), min(gray_raw.shape[0], yi + rad * 2 + 1)
        x0, x1 = max(0, xi - rad * 2), min(gray_raw.shape[1], xi + rad * 2 + 1)
        patch = gray_raw[y0:y1, x0:x1]
        if patch.size == 0:
            continue
        yy, xx = np.ogrid[y0:y1, x0:x1]
        dist = np.sqrt((yy - yi) ** 2 + (xx - xi) ** 2)
        inner = patch[dist <= rad]
        ring = patch[(dist > rad) & (dist <= rad * 1.8)]
        if not inner.size or not ring.size:
            continue
        contrast = float(np.mean(inner) - np.mean(ring))
        # Float01 vs uint8
        if float(np.nanmax(gray_raw)) <= 1.5:
            if abs(contrast) < 0.04:
                continue
        elif abs(contrast) < 6.0:
            continue
        # NMS vs already recovered
        if any((x - p[0]) ** 2 + (y - p[1]) ** 2 < min_sep * min_sep for p in peak_pts):
            continue
        peak_pts.append((x, y))
        area = float(np.pi * rad * rad)
        recovered.append(
            {
                "x": x,
                "y": y,
                "radius": float(rad),
                "area": min(area, est_a * 2.5),
                "circularity": 0.72,
                "solidity": 0.82,
                "stability": 0.45,
                "confidence": 0.55,
                "colonyType": None if imaging_mode == IMAGING_GELBOX else "uncertain",
                "source": "log_net",
            }
        )

    # Soft confidence gate via score_and_threshold (size/contrast aware)
    if not recovered:
        return [], peak_pts
    scored = score_and_threshold(
        recovered,
        gray_raw if gray_raw.dtype == np.uint8 or float(np.nanmax(gray_raw)) > 1.5 else gray_raw,
        params={
            **params,
            "density_mode": "dense",
            "imaging_mode": imaging_mode,
        },
    )
    for s in scored:
        s["source"] = "log_net"
        if imaging_mode == IMAGING_GELBOX:
            s["colonyType"] = None
    return scored, peak_pts


def dense_region_repass(
    gray: np.ndarray,
    gray_raw: np.ndarray,
    work_mask: np.ndarray,
    glare: np.ndarray,
    binary: np.ndarray,
    colonies: list[dict],
    global_est: dict,
    imaging_mode: str,
    *,
    upscale_factor: float = 2.0,
    use_deconv: bool = True,
    bit_depth: int = 8,
) -> dict:
    """
    Targeted second pass on dense gap regions with tighter seed spacing,
    local upscale/deconv, aggressive stability, and LoG safety net.
    """
    est_r = float(global_est.get("radius") or 6.0)
    gap = build_dense_gap_mask(binary, work_mask, colonies, est_r)
    debug = {
        "gap_mask": gap,
        "pass1_peaks": [(float(c["x"]), float(c["y"])) for c in colonies],
        "repass_peaks": [],
        "log_peaks": [],
    }
    if not np.any(gap):
        return {"colonies": [], "debug": debug}

    # Bounding boxes of gap components → process as mini-tiles
    n, labels, stats, _ = cv2.connectedComponentsWithStats(
        (gap > 0).astype(np.uint8) * 255, connectivity=8
    )
    # Merge nearby gap islands into ROIs by dilating labels' bboxes
    rois: list[tuple[int, int, int, int]] = []
    pad = max(12, int(round(est_r * 4)))
    h, w = work_mask.shape[:2]
    for i in range(1, n):
        a = int(stats[i, cv2.CC_STAT_AREA])
        if a < 8:
            continue
        x, y, bw, bh = (
            int(stats[i, cv2.CC_STAT_LEFT]),
            int(stats[i, cv2.CC_STAT_TOP]),
            int(stats[i, cv2.CC_STAT_WIDTH]),
            int(stats[i, cv2.CC_STAT_HEIGHT]),
        )
        x0 = max(0, x - pad)
        y0 = max(0, y - pad)
        x1 = min(w, x + bw + pad)
        y1 = min(h, y + bh + pad)
        rois.append((x0, y0, x1, y1))

    # Merge overlapping ROIs
    rois = _merge_rois(rois)
    recovered: list[dict] = []
    base_params = scale_params(global_est)
    base_params["density_mode"] = "dense"
    base_params["imaging_mode"] = imaging_mode
    base_params["bit_depth"] = int(bit_depth)
    base_params["fill_ratio"] = 0.4
    # Aggressive seed spacing for dense re-pass
    base_params["min_seed_dist"] = max(1.2, float(base_params["min_seed_dist"]) * 0.55)
    base_params["h_maxima"] = max(0.2, float(base_params["h_maxima"]) * 0.65)
    base_params["min_area"] = max(4.0, float(base_params["min_area"]) * 0.7)
    enhance_preview = None
    as_u8 = imaging_mode == IMAGING_GELBOX and int(bit_depth) <= 8

    for x0, y0, x1, y1 in rois:
        if (x1 - x0) < 12 or (y1 - y0) < 12:
            continue
        gr = gray_raw[y0:y1, x0:x1]
        g = gray[y0:y1, x0:x1]
        wm = work_mask[y0:y1, x0:x1]
        gl = glare[y0:y1, x0:x1]
        gp = gap[y0:y1, x0:x1]
        # Local work mask = gap dilated ∩ work
        local_wm = cv2.bitwise_and(wm, cv2.dilate(gp, np.ones((5, 5), np.uint8)))
        if np.count_nonzero(local_wm) < 20:
            continue

        # Upscale/deconv only this dense ROI (costly but accurate)
        enh = enhance_work_crop(
            g,
            gr,
            local_wm,
            gl,
            np.zeros((*g.shape, 3), dtype=np.uint8),
            factor=upscale_factor if imaging_mode == IMAGING_GELBOX else 1.0,
            use_deconv=use_deconv and imaging_mode == IMAGING_GELBOX,
            as_uint8=as_u8,
        )
        if enhance_preview is None and enh.get("preview_u8") is not None:
            enhance_preview = enh["preview_u8"]
        sf = float(enh["factor"])
        params = scale_params(global_est, scale_factor=sf)
        params["density_mode"] = "dense"
        params["imaging_mode"] = imaging_mode
        params["bit_depth"] = int(bit_depth)
        params["fill_ratio"] = 0.45
        params["min_seed_dist"] = max(1.0, float(params["min_seed_dist"]) * 0.5)
        params["h_maxima"] = max(0.15, float(params["h_maxima"]) * 0.6)
        params["min_area"] = max(3.0, float(params["min_area"]) * 0.65)
        params["max_area_keep"] = float(params["estimated_area"] * 100.0)

        stable, binary_u, _morph, _stab = stability_detect(
            enh["gray_raw"], enh["glare_mask"], enh["work_mask"], params=params
        )
        regions: list[dict] = []
        for s in stable:
            # 16-bit gel-box: split concave mid-size; 8-bit only when needs_split
            try_split = bool(s.get("needs_split"))
            if (
                not try_split
                and imaging_mode == IMAGING_GELBOX
                and int(bit_depth) > 8
                and float(s.get("circularity") or 1) < 0.7
            ):
                try_split = True
            if try_split:
                comp = extract_component_mask(
                    binary_u, float(s["x"]), float(s["y"]), search_r=max(s["radius"] * 2.5, 6.0)
                )
                if comp is None:
                    continue
                parts = split_merged_region(comp, enh["gray_raw"], params=params)
                # LoG boost if still under-split vs area
                if parts and len(parts) == 1:
                    area = float(np.count_nonzero(comp))
                    expected = area / max(float(params["estimated_area"]), 1.0)
                    if expected >= 2.0:
                        log_pts = _log_peaks(enh["gray_raw"], comp, float(params["log_sigma"]) * 0.75)
                        if len(log_pts) >= 2:
                            share = area / float(len(log_pts))
                            r_share = float(np.sqrt(share / np.pi))
                            parts = [
                                {
                                    "x": float(x),
                                    "y": float(y),
                                    "radius": r_share,
                                    "area": share,
                                    "circularity": 0.7,
                                    "solidity": 0.75,
                                    "stability": float(s.get("stability") or 0.4),
                                    "split_votes": 2,
                                }
                                for y, x in log_pts
                            ]
                regions.extend(parts)
            else:
                regions.append(
                    {
                        "x": float(s["x"]),
                        "y": float(s["y"]),
                        "radius": float(s["radius"]),
                        "area": float(s["area"]),
                        "circularity": float(s.get("circularity") or 0.65),
                        "solidity": float(s.get("solidity") or 0.75),
                        "stability": float(s.get("stability") or 0.4),
                    }
                )

        for r in regions:
            r["colonyType"] = None if imaging_mode == IMAGING_GELBOX else "uncertain"

        scored = score_and_threshold(
            regions,
            enh["gray"],
            params={**params, "density_mode": "dense", "imaging_mode": imaging_mode},
        )
        scored = map_colonies_to_original(scored, sf)
        for c in scored:
            c["x"] = float(c["x"] + x0)
            c["y"] = float(c["y"] + y0)
            c["source"] = "dense_repass"
            if imaging_mode == IMAGING_GELBOX:
                c["colonyType"] = None
            recovered.append(c)
            debug["repass_peaks"].append((c["x"], c["y"]))

    # Plate-level LoG net on remaining gaps (native resolution)
    still_gap = build_dense_gap_mask(binary, work_mask, colonies + recovered, est_r)
    log_cols, log_pts = log_safety_net(
        gray_raw, work_mask, still_gap, colonies + recovered, base_params, imaging_mode
    )
    debug["log_peaks"] = [(float(x), float(y)) for x, y in log_pts]
    debug["enhance_preview"] = enhance_preview
    recovered.extend(log_cols)

    return {"colonies": recovered, "debug": debug}


def _merge_rois(rois: list[tuple[int, int, int, int]]) -> list[tuple[int, int, int, int]]:
    if not rois:
        return []
    boxes = sorted(rois, key=lambda b: (b[1], b[0]))
    out = [boxes[0]]
    for x0, y0, x1, y1 in boxes[1:]:
        px0, py0, px1, py1 = out[-1]
        if x0 <= px1 + 8 and y0 <= py1 + 8 and x1 >= px0 - 8 and y1 >= py0 - 8:
            out[-1] = (min(px0, x0), min(py0, y0), max(px1, x1), max(py1, y1))
        else:
            out.append((x0, y0, x1, y1))
    return out
