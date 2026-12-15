"""
Colony detection pipeline — classical OpenCV only.
Bias: under-count rather than over-count. Mask is required.

Threshold-stability sweep + multi-signal candidate matching.
No fused-cluster / area-estimation fallback.
Supports iphone_color and gelbox_grayscale imaging modes.
"""
from __future__ import annotations

import cv2
import numpy as np

from .masking import apply_mask, build_mask_from_spec
from .preprocessing import IMAGING_GELBOX, _to_display_u8, preprocess
from .tiling import run_tiled_detection
from .debug_stages import (
    colorize_labels,
    encode_stage,
    normalize_heatmap,
    overlay_points,
)
from .watershed import separate_touching
from .gelbox_split import (
    distance_watershed_labels,
    gradient_magnitude,
    gradient_watershed_seeds,
    render_profile_debug,
)
from .candidates import split_merged_region


def count_colonies(image_bytes: bytes, mask_spec: dict, debug: bool = False) -> dict:
    if not mask_spec or not isinstance(mask_spec, dict):
        raise ValueError("A mask is required for Auto Count")

    prep = preprocess(image_bytes)
    bgr = prep["bgr"]
    imaging_mode = prep.get("imaging_mode") or "iphone_color"
    bit_depth = int(prep.get("bit_depth") or 8)
    h, w = bgr.shape[:2]

    full_mask = build_mask_from_spec(mask_spec, (h, w))
    if full_mask is None or int(full_mask.sum()) == 0:
        raise ValueError("Invalid or empty mask")

    masked = apply_mask(prep, full_mask)
    gray_raw = masked.get("gray_raw", masked["gray"])
    x0, y0 = masked["x0"], masked["y0"]

    # Plate-wide detection stays at native resolution. Upscale/deconv is applied
    # only inside dense_region_repass ROIs so sparse/moderate plates don't get
    # false peaks from blanket 2× enhancement.
    work_gray = masked["gray"]
    work_raw = gray_raw
    work_mask = masked["work_mask"]
    work_glare = masked["glare_mask"]
    work_hsv = masked["hsv"]

    snaps: dict[str, np.ndarray] = {}
    if debug:
        snaps["masked_input"] = masked["bgr"].copy()
        snaps["illumination"] = _to_display_u8(masked["gray"])
        snaps["denoised"] = _to_display_u8(gray_raw)
        glare_vis = masked["bgr"].copy()
        glare_vis[masked["glare_mask"] > 0] = (0, 0, 255)
        snaps["glare_mask"] = glare_vis
        for key in ("clahe", "sharpened", "gelbox_flat"):
            stage_img = prep.get("stages", {}).get(key)
            if stage_img is not None:
                snaps[key] = stage_img[y0 : y0 + masked["gray"].shape[0], x0 : x0 + masked["gray"].shape[1]]

    tiled = run_tiled_detection(
        work_gray,
        work_raw,
        work_hsv,
        work_glare,
        work_mask,
        imaging_mode=imaging_mode,
        bit_depth=bit_depth,
    )

    colonies_crop = tiled["colonies"]
    binary = tiled["binary"]
    morph = tiled["morph"]
    stab_map = tiled["stability_map"]
    rough = tiled["rough_scale"]
    rough_params = tiled["rough_params"]
    dense_debug = tiled.get("dense_debug")
    if debug and dense_debug and dense_debug.get("enhance_preview") is not None:
        snaps["upscaled_deconv"] = dense_debug["enhance_preview"]

    if debug:
        snaps["binary"] = binary.copy()
        snaps["morph"] = morph.copy()
        snaps["stability"] = cv2.applyColorMap(stab_map, cv2.COLORMAP_VIRIDIS)
        labels_vis, _ = separate_touching(
            binary, masked["work_mask"], params=rough_params, gray_raw=gray_raw
        )
        dist = cv2.distanceTransform(binary, cv2.DIST_L2, 5)
        snaps["distance"] = normalize_heatmap(dist)
        seed_pts = [(int(c["y"]), int(c["x"])) for c in colonies_crop[:1200]]
        snaps["seeds"] = overlay_points(normalize_heatmap(dist), seed_pts)
        snaps["watershed"] = colorize_labels(labels_vis)
        filt = masked["bgr"].copy()
        for c in colonies_crop:
            cv2.circle(filt, (int(c["x"]), int(c["y"])), max(2, int(c["radius"])), (80, 220, 120), 1)
        snaps["filtered"] = filt

        if imaging_mode == IMAGING_GELBOX:
            gray_u8 = _to_display_u8(gray_raw)
            mag = gradient_magnitude(gray_raw, binary)
            snaps["gradient_mag"] = normalize_heatmap(mag)
            min_dist = float(rough_params.get("min_seed_dist") or 4.0)
            h_val = float(rough_params.get("h_maxima") or 0.5)
            from .gelbox_split import intensity_topology_labels

            snaps["watershed_intensity"] = colorize_labels(
                intensity_topology_labels(binary, gray_raw, min_dist)
            )
            snaps["watershed_dist"] = colorize_labels(
                distance_watershed_labels(binary, min_dist, h_val)
            )
            grad_seeds = gradient_watershed_seeds(binary, gray_raw, min_dist, h_val)
            from skimage.segmentation import watershed

            markers = np.zeros(binary.shape, dtype=np.int32)
            for i, (yy, xx) in enumerate(grad_seeds, start=1):
                if 0 <= yy < binary.shape[0] and 0 <= xx < binary.shape[1]:
                    markers[yy, xx] = i
            if markers.max() > 0:
                surface = mag.copy()
                surface[binary == 0] = float(surface.max()) + 1.0 if surface.size else 1.0
                grad_labels = watershed(surface, markers=markers, mask=binary.astype(bool))
                snaps["watershed_grad"] = colorize_labels(grad_labels)
            dbg = getattr(split_merged_region, "_last_debug", None)
            dip_checks = (dbg or {}).get("dip_checks") or []
            snaps["intensity_profiles"] = render_profile_debug(
                binary.shape[:2], dip_checks, gray_u8
            )

        if dense_debug:
            base = masked["bgr"].copy()
            # Pass-1 peaks: cyan, dense re-pass: magenta, LoG net: yellow
            for x, y in dense_debug.get("pass1_peaks") or []:
                cv2.drawMarker(
                    base, (int(x), int(y)), (255, 220, 80), cv2.MARKER_CROSS, 10, 1
                )
            snaps["peaks_pass1"] = base.copy()
            base2 = masked["bgr"].copy()
            for x, y in dense_debug.get("repass_peaks") or []:
                cv2.drawMarker(
                    base2, (int(x), int(y)), (255, 80, 255), cv2.MARKER_TILTED_CROSS, 12, 1
                )
            snaps["peaks_dense_repass"] = base2
            base3 = masked["bgr"].copy()
            for x, y in dense_debug.get("log_peaks") or []:
                cv2.drawMarker(
                    base3, (int(x), int(y)), (80, 255, 255), cv2.MARKER_STAR, 12, 1
                )
            snaps["peaks_log_net"] = base3
            if dense_debug.get("gap_mask") is not None:
                gap_vis = masked["bgr"].copy()
                gap_vis[dense_debug["gap_mask"] > 0] = (40, 40, 200)
                snaps["dense_gaps"] = gap_vis

    colonies = []
    for c in colonies_crop:
        entry = {
            "id": c["id"],
            "x": float(c["x"] + x0),
            "y": float(c["y"] + y0),
            "radius": float(c["radius"]),
            "area": float(c["area"]),
            "circularity": c.get("circularity"),
            "confidence": c.get("confidence"),
        }
        if imaging_mode == IMAGING_GELBOX:
            entry["colonyType"] = None
        else:
            entry["colonyType"] = c.get("colonyType") or "uncertain"
        colonies.append(entry)

    if debug:
        final = prep["bgr"].copy()
        for c in colonies:
            if imaging_mode == IMAGING_GELBOX:
                color = (80, 200, 120)
            else:
                color = {
                    "yeast": (220, 220, 220),
                    "contaminant": (60, 60, 220),
                    "uncertain": (40, 180, 240),
                }.get(c.get("colonyType") or "yeast", (200, 200, 200))
            cv2.circle(final, (int(c["x"]), int(c["y"])), max(2, int(c["radius"])), color, 2)
        snaps["final"] = final

    individually = len(colonies)
    if imaging_mode == IMAGING_GELBOX:
        count_by_type = {"yeast": 0, "contaminant": 0, "uncertain": 0}
    else:
        count_by_type = {"yeast": 0, "contaminant": 0, "uncertain": 0}
        for c in colonies:
            t = c.get("colonyType") or "uncertain"
            if t not in count_by_type:
                t = "uncertain"
                c["colonyType"] = t
            count_by_type[t] += 1

    result = {
        "count": individually,
        "individuallyDetected": individually,
        "estimatedFromClusters": 0,
        "imagingMode": imaging_mode,
        "countByType": count_by_type,
        "scale": {
            "estimatedRadius": rough["radius"],
            "estimatedArea": rough["area"],
            "nSamples": rough["n_samples"],
            "confidence": rough.get("confidence"),
            "densityMode": tiled.get("density_mode"),
            "tileCount": tiled["tile_count"],
        },
        "colonies": colonies,
        "clusters": [],
    }

    if debug:
        order = [
            ("masked_input", "1. Masked input"),
            ("illumination", "2. Illumination-corrected"),
            ("clahe", "2b. CLAHE (gel box)"),
            ("sharpened", "2c. Unsharp mask (gel box)"),
            ("gelbox_flat", "2d. Light flatten (gel box)"),
            ("upscaled_deconv", "2e. Upscaled + deconvolved work crop"),
            ("denoised", "3. Denoised"),
            ("glare_mask", "4. Glare / reflection mask"),
            ("binary", "5. Stability binary (union)"),
            ("morph", "6. Morphological cleanup (mid-threshold)"),
            ("stability", "7. Threshold-stability heatmap"),
            ("dense_gaps", "7b. Dense gap regions (missed-seed mask)"),
            ("distance", "8. Distance transform"),
            ("gradient_mag", "8b. Gradient magnitude (gel box)"),
            ("seeds", "9. Accepted colony centers"),
            ("peaks_pass1", "9a. Pass-1 peaks"),
            ("peaks_dense_repass", "9b. Dense re-pass recovered peaks"),
            ("peaks_log_net", "9c. LoG safety-net peaks"),
            ("watershed", "10. Segmentation viz"),
            ("watershed_intensity", "10a. Intensity-topology watershed (gel box)"),
            ("watershed_dist", "10b. Distance watershed (gel box)"),
            ("watershed_grad", "10c. Gradient watershed (gel box)"),
            ("intensity_profiles", "10d. Intensity-profile checks (gel box)"),
            ("filtered", "11. Filtered detections"),
            ("final", "12. Final overlay"),
        ]
        stages = []
        for key, label in order:
            img = snaps.get(key)
            if img is None:
                continue
            stages.append(encode_stage(key, label, img))
        result["stages"] = stages

    return result
