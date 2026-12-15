"""
Gel-box fused-colony separation using colony height (brightness) as the
primary signal.

Confirmed: colonies are brighter than background; brightness tracks height
(dome centers are brightest, sloping dimmer toward the base). Even when bases
fuse, each colony typically keeps a local intensity peak with a saddle between.

Signals (gel-box path):
  1. Primary   — intensity-topology watershed (peaks in smoothed brightness)
  2. Secondary — gradient-magnitude ridge at the proposed saddle
  3. Tertiary  — intensity profile dip along the line between peaks

Bias: under-count — disagreement or missing saddle → do not split.
"""
from __future__ import annotations

import cv2
import numpy as np
from skimage.feature import peak_local_max
from skimage.morphology import h_maxima
from skimage.segmentation import watershed


def _as_float01(gray: np.ndarray) -> np.ndarray:
    g = gray.astype(np.float32)
    mx = float(g.max()) if g.size else 1.0
    if mx > 1.5:
        g = g / (mx + 1e-6)
    return np.clip(g, 0.0, 1.0)


def gradient_magnitude(gray: np.ndarray, binary: np.ndarray | None = None) -> np.ndarray:
    """Sobel gradient magnitude; gray may be uint8 or float01."""
    g = _as_float01(gray)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    mag = cv2.magnitude(gx, gy)
    if binary is not None:
        mag = mag.copy()
        mag[binary == 0] = 0
    return mag


def _nms_peaks(
    coords: np.ndarray | list[tuple[int, int]],
    scores: np.ndarray | None,
    min_dist: float,
) -> list[tuple[int, int]]:
    """Greedy non-maximum suppression so each dome keeps one peak."""
    if coords is None or len(coords) == 0:
        return []
    pts = [(int(y), int(x)) for y, x in coords]
    if scores is None:
        order = list(range(len(pts)))
    else:
        order = list(np.argsort(-np.asarray(scores, dtype=np.float64)))
    kept: list[tuple[int, int]] = []
    r2 = float(min_dist) * float(min_dist)
    for i in order:
        y, x = pts[i]
        if any((y - ky) ** 2 + (x - kx) ** 2 < r2 for ky, kx in kept):
            continue
        kept.append((y, x))
    return kept


def intensity_topology_seeds(
    binary: np.ndarray,
    gray: np.ndarray,
    min_dist: float,
    prominence: float | None = None,
) -> list[tuple[int, int]]:
    """
    Primary gel-box split signal: local maxima of smoothed intensity (colony
    height/dome centers) inside the blob, then watershed on inverted intensity.
    """
    if binary is None or not np.any(binary):
        return []

    g = _as_float01(gray)
    # Light smooth — keep dome peaks, suppress pixel noise
    smooth = cv2.GaussianBlur(g, (0, 0), sigmaX=1.2, sigmaY=1.2)
    smooth = smooth.copy()
    smooth[binary == 0] = 0

    vals = smooth[binary > 0]
    if vals.size == 0:
        return []
    dyn = float(vals.max() - vals.min())
    # Stronger prominence so noise on a single dome doesn't spawn extra peaks
    h_val = prominence if prominence is not None else max(0.05, dyn * 0.16)
    peaks_mask = h_maxima(smooth, h=h_val)
    peak_field = smooth.copy()
    peak_field[peaks_mask == 0] = 0

    min_d = max(2, int(round(min_dist)))
    thr = float(np.percentile(vals, 70)) if vals.size else 0.0
    coords = peak_local_max(
        peak_field,
        min_distance=min_d,
        threshold_abs=max(thr * 0.95, float(vals.min()) + dyn * 0.28),
        exclude_border=False,
        labels=binary,
    )
    if len(coords) == 0:
        coords = peak_local_max(
            smooth,
            min_distance=min_d,
            threshold_abs=max(thr, float(vals.mean()) + dyn * 0.15),
            exclude_border=False,
            labels=binary,
        )
    if len(coords) == 0:
        return []

    scores = np.array([float(smooth[int(y), int(x)]) for y, x in coords], dtype=np.float64)
    coords_nms = _nms_peaks(coords, scores, min_dist=max(min_dist, min_d))
    if not coords_nms:
        return []

    markers = np.zeros(binary.shape, dtype=np.int32)
    for i, (y, x) in enumerate(coords_nms, start=1):
        markers[int(y), int(x)] = i

    # Invert brightness so dome peaks are basins; saddles become ridges
    surface = 1.0 - smooth
    surface[binary == 0] = surface.max() + 1.0 if surface.size else 1.0
    labels = watershed(surface, markers=markers, mask=binary.astype(bool))

    seeds: list[tuple[int, int]] = []
    seed_scores: list[float] = []
    for lab in range(1, int(labels.max()) + 1):
        ys, xs = np.where(labels == lab)
        if len(xs) == 0:
            continue
        region = smooth.copy()
        region[labels != lab] = -1.0
        yi, xi = np.unravel_index(int(np.argmax(region)), region.shape)
        if labels[yi, xi] == lab:
            seeds.append((int(yi), int(xi)))
            seed_scores.append(float(smooth[yi, xi]))
        else:
            seeds.append((int(round(ys.mean())), int(round(xs.mean()))))
            seed_scores.append(float(smooth[seeds[-1]]))
    # Final NMS on watershed centers (guards against fragmented labels)
    return _nms_peaks(seeds, np.asarray(seed_scores, dtype=np.float64), min_dist=max(min_dist, min_d))


def intensity_topology_labels(
    binary: np.ndarray,
    gray: np.ndarray,
    min_dist: float,
) -> np.ndarray:
    """Label map from intensity-topology watershed (debug viz)."""
    if binary is None or not np.any(binary):
        return np.zeros(binary.shape if binary is not None else (1, 1), dtype=np.int32)
    g = _as_float01(gray)
    smooth = cv2.GaussianBlur(g, (0, 0), sigmaX=1.2, sigmaY=1.2)
    seeds = intensity_topology_seeds(binary, gray, min_dist)
    markers = np.zeros(binary.shape, dtype=np.int32)
    for i, (y, x) in enumerate(seeds, start=1):
        if 0 <= y < binary.shape[0] and 0 <= x < binary.shape[1]:
            markers[y, x] = i
    if markers.max() == 0:
        return markers
    surface = 1.0 - smooth
    surface[binary == 0] = surface.max() + 1.0
    return watershed(surface, markers=markers, mask=binary.astype(bool))


def gradient_watershed_seeds(
    binary: np.ndarray,
    gray: np.ndarray,
    min_dist: float,
    h_val: float | None = None,
) -> list[tuple[int, int]]:
    """
    Secondary signal: watershed on gradient magnitude (ridges at seams).
    Markers seeded from intensity peaks when available, else distance peaks.
    """
    if binary is None or not np.any(binary):
        return []
    mag = gradient_magnitude(gray, binary)
    surface = mag.copy()
    surface[binary == 0] = surface.max() + 1.0 if surface.size else 1.0

    # Prefer intensity peaks as markers (height-aware); fall back to distance
    intensity_seeds = intensity_topology_seeds(binary, gray, min_dist)
    if intensity_seeds:
        coords = intensity_seeds
    else:
        dist = cv2.distanceTransform(binary, cv2.DIST_L2, 5)
        if not np.any(dist):
            return []
        hv = h_val if h_val is not None else max(0.35, float(np.percentile(dist[dist > 0], 30)) * 0.08)
        peaks = h_maxima(dist, h=hv)
        dist_p = dist.copy()
        dist_p[peaks == 0] = 0
        thr = max(0.8, float(np.percentile(dist[dist > 0], 40)) if np.any(dist > 0) else 0.8)
        coords = [
            (int(y), int(x))
            for y, x in peak_local_max(
                dist_p,
                min_distance=max(1, int(round(min_dist))),
                threshold_abs=thr,
                exclude_border=False,
                labels=binary,
            )
        ]
    if not coords:
        return []

    markers = np.zeros(binary.shape, dtype=np.int32)
    for i, (y, x) in enumerate(coords, start=1):
        markers[int(y), int(x)] = i

    labels = watershed(surface, markers=markers, mask=binary.astype(bool))
    seeds: list[tuple[int, int]] = []
    for lab in range(1, int(labels.max()) + 1):
        ys, xs = np.where(labels == lab)
        if len(xs) == 0:
            continue
        seeds.append((int(round(ys.mean())), int(round(xs.mean()))))
    return seeds


def distance_watershed_labels(
    binary: np.ndarray,
    min_dist: float,
    h_val: float,
) -> np.ndarray:
    """Distance-transform watershed label map (legacy debug comparison)."""
    if binary is None or not np.any(binary):
        return np.zeros(binary.shape if binary is not None else (1, 1), dtype=np.int32)
    dist = cv2.distanceTransform(binary, cv2.DIST_L2, 5)
    peaks = h_maxima(dist, h=h_val)
    dist_p = dist.copy()
    dist_p[peaks == 0] = 0
    thr = max(0.8, float(np.percentile(dist[dist > 0], 40)) if np.any(dist > 0) else 0.8)
    coords = peak_local_max(
        dist_p,
        min_distance=max(1, int(round(min_dist))),
        threshold_abs=thr,
        exclude_border=False,
        labels=binary,
    )
    markers = np.zeros(binary.shape, dtype=np.int32)
    for i, (y, x) in enumerate(coords, start=1):
        markers[int(y), int(x)] = i
    if markers.max() == 0:
        return markers
    surface = dist.max() - dist
    surface[binary == 0] = dist.max() + 1
    return watershed(surface, markers=markers, mask=binary.astype(bool))


def intensity_profile_dip(
    gray: np.ndarray,
    c1: tuple[float, float],
    c2: tuple[float, float],
    binary: np.ndarray | None = None,
    dip_frac: float = 0.18,
    band: int = 1,
) -> dict:
    """
    Sample intensity along the line between two dome peaks.

    For bright-on-dark gel-box colonies, a real fusion saddle is a dip between
    the two bright centers. Require dip ≥ dip_frac × local contrast.
    """
    g = _as_float01(gray)

    x0, y0 = float(c1[0]), float(c1[1])
    x1, y1 = float(c2[0]), float(c2[1])
    n = max(8, int(np.hypot(x1 - x0, y1 - y0)))
    xs = np.linspace(x0, x1, n)
    ys = np.linspace(y0, y1, n)
    vals = []
    h, w = g.shape[:2]
    for x, y in zip(xs, ys):
        xi, yi = int(round(x)), int(round(y))
        if not (0 <= yi < h and 0 <= xi < w):
            continue
        if binary is not None and binary[yi, xi] == 0:
            continue
        y0b, y1b = max(0, yi - band), min(h, yi + band + 1)
        x0b, x1b = max(0, xi - band), min(w, xi + band + 1)
        patch = g[y0b:y1b, x0b:x1b]
        vals.append(float(np.mean(patch)) if patch.size else float(g[yi, xi]))

    if len(vals) < 6:
        return {"ok": False, "dip": 0.0, "profile": vals, "reason": "short_profile"}

    arr = np.array(vals, dtype=np.float64)
    # Ends ≈ dome interiors (bright); seam ≈ mid saddle (dimmer)
    end_level = float(
        np.mean([arr[: max(2, len(arr) // 5)].mean(), arr[-max(2, len(arr) // 5) :].mean()])
    )
    mid = arr[len(arr) // 3 : 2 * len(arr) // 3]
    mid_min = float(np.min(mid))
    local_range = float(np.percentile(arr, 90) - np.percentile(arr, 10))
    local_range = max(local_range, 1e-4)
    dip = end_level - mid_min
    ok = dip >= dip_frac * local_range
    return {
        "ok": bool(ok),
        "dip": float(dip),
        "local_range": float(local_range),
        "profile": vals,
        "reason": "dip_ok" if ok else "dip_too_small",
    }


def gradient_ridge_at_saddle(
    gray: np.ndarray,
    c1: tuple[float, float],
    c2: tuple[float, float],
    binary: np.ndarray | None = None,
) -> bool:
    """Secondary check: gradient magnitude near the midpoint should be elevated."""
    mag = gradient_magnitude(gray, binary)
    mx = int(round((c1[0] + c2[0]) / 2.0))
    my = int(round((c1[1] + c2[1]) / 2.0))
    h, w = mag.shape[:2]
    if not (0 <= my < h and 0 <= mx < w):
        return False
    y0, y1 = max(0, my - 2), min(h, my + 3)
    x0, x1 = max(0, mx - 2), min(w, mx + 3)
    mid_mag = float(np.mean(mag[y0:y1, x0:x1]))
    # Compare to mean mag near the two peaks (should be lower at dome interiors)
    vals = []
    for cx, cy in (c1, c2):
        xi, yi = int(round(cx)), int(round(cy))
        if 0 <= yi < h and 0 <= xi < w:
            vals.append(float(mag[yi, xi]))
    peak_mag = float(np.mean(vals)) if vals else 0.0
    # Also require mid above in-blob median gradient
    if binary is not None and np.any(binary):
        blob_med = float(np.median(mag[binary > 0]))
    else:
        blob_med = float(np.median(mag)) if mag.size else 0.0
    return mid_mag >= max(peak_mag * 1.15, blob_med * 1.05, 1e-6)


def agree_seed_sets(
    seeds_a: list[tuple[int, int]],
    seeds_b: list[tuple[int, int]],
    match_r: float,
) -> tuple[list[tuple[float, float]], list[tuple[float, float]], list[tuple[float, float]]]:
    """Cross-check two seed lists → (agreed, only_a, only_b) as (x,y)."""
    used_b = [False] * len(seeds_b)
    agreed: list[tuple[float, float]] = []
    only_a: list[tuple[float, float]] = []
    r2 = match_r * match_r
    for ya, xa in seeds_a:
        best_j = None
        best_d = r2
        for j, (yb, xb) in enumerate(seeds_b):
            if used_b[j]:
                continue
            d = (ya - yb) ** 2 + (xa - xb) ** 2
            if d <= best_d:
                best_d = d
                best_j = j
        if best_j is not None:
            used_b[best_j] = True
            yb, xb = seeds_b[best_j]
            agreed.append(((xa + xb) / 2.0, (ya + yb) / 2.0))
        else:
            only_a.append((float(xa), float(ya)))
    only_b = [(float(xb), float(yb)) for j, (yb, xb) in enumerate(seeds_b) if not used_b[j]]
    return agreed, only_a, only_b


def verified_split_centers(
    binary: np.ndarray,
    gray: np.ndarray,
    dist_seeds: list[tuple[int, int]] | None,
    min_dist: float,
    h_val: float,
    dip_frac: float = 0.18,
) -> tuple[list[tuple[float, float]], dict]:
    """
    Primary: intensity-topology peaks (colony height).
    Secondary: gradient ridge / gradient watershed agreement.
    Tertiary: intensity-profile saddle between peaks.
    Prefer not splitting when signals disagree.

    ``dist_seeds`` is unused for the decision (kept for API compatibility / debug).
    """
    del h_val  # distance h-maxima no longer drives the primary path
    intensity_seeds = intensity_topology_seeds(binary, gray, min_dist)
    grad_seeds = gradient_watershed_seeds(binary, gray, min_dist)
    match_r = max(2.0, min_dist * 0.9)
    agreed, only_int, only_grad = agree_seed_sets(intensity_seeds, grad_seeds, match_r)

    debug = {
        "intensity_seeds": intensity_seeds,
        "grad_seeds": grad_seeds,
        "dist_seeds": dist_seeds or [],
        "agreed": agreed,
        "only_intensity": only_int,
        "only_grad": only_grad,
        "dip_checks": [],
        "gradient_mag": gradient_magnitude(gray, binary),
    }

    # Candidates start from intensity peaks (primary). Gradient agreement boosts confidence.
    if len(intensity_seeds) < 2:
        if intensity_seeds:
            y, x = intensity_seeds[0]
            return [(float(x), float(y))], debug
        ys, xs = np.where(binary > 0)
        if len(xs):
            return [(float(xs.mean()), float(ys.mean()))], debug
        return [], debug

    # Pairwise verify every intensity-peak pair: need saddle dip; prefer also gradient ridge
    peaks_xy = [(float(x), float(y)) for y, x in intensity_seeds]
    n = len(peaks_xy)
    # Union-find style: keep a peak only if linked by a verified split edge to another
    linked = [False] * n
    edge_ok: list[tuple[int, int]] = []

    for i in range(n):
        for j in range(i + 1, n):
            a, b = peaks_xy[i], peaks_xy[j]
            dip = intensity_profile_dip(gray, a, b, binary, dip_frac=dip_frac)
            ridge = gradient_ridge_at_saddle(gray, a, b, binary)
            # High confidence: dip + (gradient ridge OR seed-set agreement near both)
            a_agreed = any(
                (a[0] - ax) ** 2 + (a[1] - ay) ** 2 <= match_r * match_r for ax, ay in agreed
            )
            b_agreed = any(
                (b[0] - ax) ** 2 + (b[1] - ay) ** 2 <= match_r * match_r for ax, ay in agreed
            )
            both_agreed = a_agreed and b_agreed
            accept = bool(dip["ok"]) and (ridge or both_agreed)
            # Strict under-count: dip alone is not enough if gradient disagrees,
            # unless the intensity peaks are strongly separated by dip_frac*1.35
            if dip["ok"] and not ridge and not both_agreed:
                strong_dip = dip["dip"] >= (dip_frac * 1.35) * max(dip.get("local_range") or 1e-4, 1e-4)
                accept = strong_dip
            debug["dip_checks"].append(
                {
                    "a": a,
                    "b": b,
                    "ok": accept,
                    "dip": dip["dip"],
                    "dip_raw_ok": dip["ok"],
                    "ridge": ridge,
                    "reason": dip["reason"] if not accept else "verified",
                }
            )
            if accept:
                linked[i] = True
                linked[j] = True
                edge_ok.append((i, j))

    if not any(linked):
        # No verified split — single irregular/fused-looking colony
        ys, xs = np.where(binary > 0)
        if len(xs):
            return [(float(xs.mean()), float(ys.mean()))], debug
        return [], debug

    # Keep peaks that participate in at least one verified edge
    out = [peaks_xy[i] for i in range(n) if linked[i]]
    # If only one peak linked somehow, collapse
    if len(out) < 2:
        ys, xs = np.where(binary > 0)
        if len(xs):
            return [(float(xs.mean()), float(ys.mean()))], debug
        return out
    return out, debug


def render_profile_debug(
    shape_hw: tuple[int, int],
    dip_checks: list[dict],
    gray_u8: np.ndarray | None = None,
) -> np.ndarray:
    """BGR viz of intensity-profile checks (green=accepted seam, red=rejected)."""
    h, w = shape_hw
    if gray_u8 is not None:
        base = cv2.cvtColor(gray_u8, cv2.COLOR_GRAY2BGR) if gray_u8.ndim == 2 else gray_u8.copy()
    else:
        base = np.zeros((h, w, 3), dtype=np.uint8)
    for c in dip_checks:
        a, b = c["a"], c["b"]
        color = (80, 220, 80) if c.get("ok") else (60, 60, 220)
        cv2.line(base, (int(a[0]), int(a[1])), (int(b[0]), int(b[1])), color, 1, cv2.LINE_AA)
        mx = int((a[0] + b[0]) / 2)
        my = int((a[1] + b[1]) / 2)
        cv2.circle(base, (mx, my), 3, color, -1)
    return base
