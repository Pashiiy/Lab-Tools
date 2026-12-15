"""Load image, flatten illumination, detect glare, denoise.

Supports:
  - iphone_color: 8-bit BGR (existing path)
  - gelbox_grayscale: 16-bit (or 8-bit) grayscale TIFF via tifffile, full bit depth
"""
from __future__ import annotations

import cv2
import numpy as np

try:
    import tifffile
except ImportError:  # pragma: no cover
    tifffile = None


IMAGING_IPHONE = "iphone_color"
IMAGING_GELBOX = "gelbox_grayscale"


def _is_tiff_magic(data: bytes) -> bool:
    if len(data) < 4:
        return False
    return (
        data[:4] == b"II*\x00"
        or data[:4] == b"MM\x00*"
        or data[:4] == b"II+\x00"  # BigTIFF
        or data[:4] == b"MM\x00+"
    )


def _to_display_u8(gray: np.ndarray) -> np.ndarray:
    """Normalize any gray array to uint8 for on-screen / debug display only."""
    g = np.asarray(gray)
    if g.dtype == np.uint8:
        return g
    g = g.astype(np.float64)
    lo, hi = float(np.percentile(g, 0.5)), float(np.percentile(g, 99.5))
    if hi <= lo:
        lo, hi = float(g.min()), float(g.max())
    if hi <= lo:
        return np.zeros(g.shape, dtype=np.uint8)
    out = (g - lo) / (hi - lo) * 255.0
    return np.clip(out, 0, 255).astype(np.uint8)


def _gray_to_float01(gray: np.ndarray) -> np.ndarray:
    """Preserve full dynamic range as float32 in [0, 1] without early 8-bit crush."""
    g = np.asarray(gray)
    if g.dtype == np.uint8:
        return g.astype(np.float32) / 255.0
    if np.issubdtype(g.dtype, np.floating):
        mx = float(np.nanmax(g)) if g.size else 1.0
        if mx <= 1.0 + 1e-6:
            return np.clip(g.astype(np.float32), 0.0, 1.0)
        # Already scaled somehow — normalize by dtype ceiling if obvious
    info_max = None
    if g.dtype == np.uint16:
        info_max = 65535.0
    elif g.dtype == np.uint32:
        info_max = float(np.iinfo(np.uint32).max)
    if info_max is not None:
        # Use actual data range when image doesn't fill the dtype (common for gel cameras)
        hi = float(g.max()) if g.size else info_max
        hi = max(hi, 1.0)
        return (g.astype(np.float32) / hi).clip(0.0, 1.0)
    hi = float(g.max()) if g.size else 1.0
    hi = max(hi, 1e-6)
    return (g.astype(np.float32) / hi).clip(0.0, 1.0)


def decode_bgr(image_bytes: bytes) -> np.ndarray:
    """Legacy helper — 8-bit BGR for dish suggest / callers that need color."""
    loaded = load_image(image_bytes)
    return loaded["bgr"]


def load_image(image_bytes: bytes) -> dict:
    """
    Decode upload bytes.

    Returns:
      imaging_mode, gray_native (full depth), bgr (uint8 preview), is_tiff
    """
    if not image_bytes:
        raise ValueError("Could not decode image")

    if _is_tiff_magic(image_bytes) and tifffile is not None:
        import io

        arr = tifffile.imread(io.BytesIO(image_bytes))
        if arr is None:
            raise ValueError("Could not decode TIFF")
        # Squeeze singleton channel dims; take first page/plane if stacked
        while arr.ndim > 2 and arr.shape[0] == 1:
            arr = arr[0]
        if arr.ndim == 3 and arr.shape[-1] in (3, 4):
            # Color TIFF — treat as iPhone-style color path
            if arr.dtype != np.uint8:
                # Late 8-bit only for OpenCV color ops that require it
                chans = []
                for c in range(min(3, arr.shape[-1])):
                    chans.append(_to_display_u8(arr[..., c]))
                rgb = np.stack(chans, axis=-1)
            else:
                rgb = arr[..., :3]
            bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
            gray_native = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
            return {
                "imaging_mode": IMAGING_IPHONE,
                "gray_native": gray_native,
                "bgr": bgr,
                "is_tiff": True,
                "bit_depth": 8,
            }
        if arr.ndim == 3:
            # Multi-page or CYX — use first 2D plane
            arr = arr[0]
        if arr.ndim != 2:
            raise ValueError(f"Unsupported TIFF shape: {arr.shape}")
        gray_native = arr  # keep uint16 / float as-is
        bit_depth = 16 if gray_native.dtype == np.uint16 else (8 if gray_native.dtype == np.uint8 else int(gray_native.dtype.itemsize * 8))
        preview = _to_display_u8(gray_native)
        bgr = cv2.cvtColor(preview, cv2.COLOR_GRAY2BGR)
        return {
            "imaging_mode": IMAGING_GELBOX,
            "gray_native": gray_native,
            "bgr": bgr,
            "is_tiff": True,
            "bit_depth": bit_depth,
        }

    # Non-TIFF (or tifffile missing): OpenCV decode
    buf = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if bgr is None:
        raw = cv2.imdecode(buf, cv2.IMREAD_UNCHANGED)
        if raw is None:
            raise ValueError("Could not decode image")
        if raw.ndim == 2:
            gray_native = raw
            preview = _to_display_u8(gray_native)
            bgr = cv2.cvtColor(preview, cv2.COLOR_GRAY2BGR)
            return {
                "imaging_mode": IMAGING_GELBOX,
                "gray_native": gray_native,
                "bgr": bgr,
                "is_tiff": False,
                "bit_depth": 16 if gray_native.dtype == np.uint16 else 8,
            }
        if raw.ndim == 3 and raw.shape[2] >= 3:
            bgr = raw[:, :, :3]
            if bgr.dtype != np.uint8:
                # Late 8-bit conversion — OpenCV color pipeline requires uint8 BGR
                bgr = np.stack([_to_display_u8(bgr[..., c]) for c in range(3)], axis=-1)
        else:
            raise ValueError("Could not decode image")

    gray_native = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    # Gel-box captures saved as PNG/JPEG (e.g. harness fixtures) are near-grayscale RGB —
    # route them to gelbox_grayscale so height/intensity logic applies.
    if _is_effectively_grayscale(bgr):
        return {
            "imaging_mode": IMAGING_GELBOX,
            "gray_native": gray_native,
            "bgr": bgr,
            "is_tiff": False,
            "bit_depth": 8,
        }
    return {
        "imaging_mode": IMAGING_IPHONE,
        "gray_native": gray_native,
        "bgr": bgr,
        "is_tiff": False,
        "bit_depth": 8,
    }


def _is_effectively_grayscale(bgr: np.ndarray, sat_cut: float = 22.0) -> bool:
    """True when the frame has negligible chroma (gel-box preview / mono PNG)."""
    if bgr is None or bgr.ndim != 3:
        return True
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    sat = hsv[:, :, 1]
    # Subsample for speed on large plates
    step = max(1, int(np.sqrt(sat.size / 8000)))
    sample = sat[::step, ::step]
    return float(np.median(sample)) < sat_cut and float(np.percentile(sample, 90)) < sat_cut * 1.8


def _preprocess_iphone(bgr: np.ndarray) -> dict:
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gray_raw = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    _h, s, v = cv2.split(hsv)
    cand = ((v >= 250) & (s <= 18)).astype(np.uint8) * 255
    glare = np.zeros_like(cand)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(cand, connectivity=8)
    min_glare_area = max(400, int(gray_raw.size * 0.0015))
    for i in range(1, n):
        if int(stats[i, cv2.CC_STAT_AREA]) >= min_glare_area:
            glare[labels == i] = 255
    glare = cv2.dilate(glare, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), iterations=1)

    k = max(31, (min(gray_raw.shape) // 12) | 1)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    background = cv2.morphologyEx(gray_raw, cv2.MORPH_OPEN, kernel)
    flat = gray_raw.astype(np.float32) - background.astype(np.float32) + 128.0
    flat = np.clip(flat, 0, 255).astype(np.uint8)

    den = cv2.bilateralFilter(flat, d=7, sigmaColor=45, sigmaSpace=45)
    raw_den = cv2.bilateralFilter(gray_raw, d=7, sigmaColor=40, sigmaSpace=40)

    return {
        "bgr": bgr,
        "gray": den,
        "gray_raw": raw_den,
        "hsv": hsv,
        "glare_mask": glare,
        "imaging_mode": IMAGING_IPHONE,
        "gray_native": gray_raw,
        "stages": {},
    }


def _clahe_float01(gray01: np.ndarray) -> np.ndarray:
    """CLAHE on float/16-bit-capable data via skimage (avoids silent 8-bit clip)."""
    from skimage.exposure import equalize_adapthist

    # equalize_adapthist expects [0,1] float
    return equalize_adapthist(gray01.astype(np.float64), clip_limit=0.02, nbins=256).astype(
        np.float32
    )


def _unsharp_mask(gray01: np.ndarray, amount: float = 0.6, radius: float = 1.5) -> np.ndarray:
    """Conservative unsharp mask — boost colony edge seams without inventing noise."""
    blur = cv2.GaussianBlur(gray01, (0, 0), sigmaX=radius, sigmaY=radius)
    sharp = gray01 + amount * (gray01 - blur)
    return np.clip(sharp, 0.0, 1.0).astype(np.float32)


def _preprocess_gelbox(gray_native: np.ndarray, bgr_preview: np.ndarray) -> dict:
    """
    Gel-box path: CLAHE + light sharpen + light flatten/denoise on full-depth float.
    Color/HSV classification is skipped downstream; hsv is a placeholder from preview.

    8-bit PNG/JPEG gel-box exports are noisier and invent false peaks under the
    float tophat sweep — keep enhancement mild and hand uint8 gray to detection
    (true 16-bit TIFF stays float01 end-to-end).
    """
    gray01 = _gray_to_float01(gray_native)
    is_8bit = gray_native.dtype == np.uint8 or (
        gray_native.dtype != np.uint16 and int(gray_native.dtype.itemsize) <= 1
    )
    # Milder enhance on 8-bit previews; fuller on native 16-bit
    clahe_in = cv2.bilateralFilter(gray01, d=5, sigmaColor=0.08, sigmaSpace=5)
    if is_8bit:
        # equalize_adapthist clip is fixed in helper — soften via blend instead
        clahe_full = _clahe_float01(clahe_in)
        clahe = (0.55 * clahe_in + 0.45 * clahe_full).astype(np.float32)
        sharpened = _unsharp_mask(clahe, amount=0.28, radius=1.2)
        flatten_amt = 0.35
    else:
        clahe = _clahe_float01(clahe_in)
        sharpened = _unsharp_mask(clahe, amount=0.55, radius=1.4)
        flatten_amt = 0.55

    # Lighter background flatten than iPhone (even lighting, mild vignetting only)
    k = max(21, (min(sharpened.shape) // 18) | 1)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    # morphologyEx needs compatible depth — work in float32 scaled to ~[0,255] temporarily
    # for OpenCV morph, then return to [0,1]. Documented late scale for morph kernel only.
    sharp_u8ish = (sharpened * 255.0).astype(np.float32)
    background = cv2.morphologyEx(sharp_u8ish, cv2.MORPH_OPEN, kernel)
    # Smaller correction magnitude than iPhone (+128 full subtract)
    flat = sharp_u8ish - flatten_amt * (background - float(np.median(background)))
    flat01 = np.clip(flat / 255.0, 0.0, 1.0).astype(np.float32)

    den = cv2.bilateralFilter(flat01, d=5, sigmaColor=0.06, sigmaSpace=5)

    # gray_raw stays closer to CLAHE+sharpen (colony peaks) for tophat / split checks
    raw_den = cv2.bilateralFilter(sharpened, d=5, sigmaColor=0.05, sigmaSpace=5)

    glare = np.zeros(gray01.shape, dtype=np.uint8)  # no specular flash on gel box
    hsv = cv2.cvtColor(bgr_preview, cv2.COLOR_BGR2HSV)

    stages = {
        "clahe": _to_display_u8(clahe),
        "sharpened": _to_display_u8(sharpened),
        "gelbox_flat": _to_display_u8(den),
    }

    if is_8bit:
        # uint8 detection path matches phone tophat gates (avoids float FP flood)
        gray_out: np.ndarray = _to_display_u8(den)
        raw_out: np.ndarray = _to_display_u8(raw_den)
    else:
        gray_out = den
        raw_out = raw_den

    return {
        "bgr": bgr_preview,
        "gray": gray_out,
        "gray_raw": raw_out,
        "hsv": hsv,
        "glare_mask": glare,
        "imaging_mode": IMAGING_GELBOX,
        "gray_native": gray_native,
        "stages": stages,
    }


def preprocess(image_bytes: bytes) -> dict:
    loaded = load_image(image_bytes)
    mode = loaded["imaging_mode"]
    if mode == IMAGING_GELBOX:
        out = _preprocess_gelbox(loaded["gray_native"], loaded["bgr"])
    else:
        out = _preprocess_iphone(loaded["bgr"])
    out["bit_depth"] = loaded.get("bit_depth", 8)
    out["is_tiff"] = loaded.get("is_tiff", False)
    return out
