"""
Resolution enhancement for gel-box / low-MP plate crops.

Upscale + optional Richardson–Lucy deconvolution before peak detection.
Coordinates produced in the enhanced space must be divided by `factor`
before mapping back to the original crop / full-image frame.
"""
from __future__ import annotations

import cv2
import numpy as np

# Tunables validated against accuracy harness (sp8/sp9 dense gel-box plates).
DEFAULT_UPSCALE = 2.0
DEFAULT_PSF_SIGMA = 1.1
DEFAULT_RL_ITERS = 8


def _to_float01(gray: np.ndarray) -> np.ndarray:
    g = gray.astype(np.float32)
    mx = float(g.max()) if g.size else 1.0
    if mx > 1.5:
        g = g / (mx + 1e-6)
    return np.clip(g, 0.0, 1.0)


def _gaussian_psf(sigma: float, size: int | None = None) -> np.ndarray:
    s = max(0.4, float(sigma))
    k = size if size is not None else max(3, int(round(s * 6)) | 1)
    ax = np.arange(k) - k // 2
    xx, yy = np.meshgrid(ax, ax)
    psf = np.exp(-(xx**2 + yy**2) / (2.0 * s * s))
    psf = psf.astype(np.float32)
    psf /= float(psf.sum()) + 1e-12
    return psf


def deconvolve_richardson_lucy(
    gray01: np.ndarray,
    psf_sigma: float = DEFAULT_PSF_SIGMA,
    iterations: int = DEFAULT_RL_ITERS,
) -> np.ndarray:
    """Recover smeared detail via Richardson–Lucy (skimage). Falls back to input on error."""
    try:
        from skimage.restoration import richardson_lucy
    except ImportError:
        return gray01
    src = _to_float01(gray01)
    psf = _gaussian_psf(psf_sigma)
    try:
        out = richardson_lucy(src, psf, num_iter=int(iterations), clip=True)
        return np.clip(out.astype(np.float32), 0.0, 1.0)
    except Exception:
        return src


def upscale_gray(gray: np.ndarray, factor: float, method: str = "lanczos") -> np.ndarray:
    """Edge-preserving upscale. method: 'lanczos' | 'cubic'."""
    if factor <= 1.01:
        return gray
    h, w = gray.shape[:2]
    nh, nw = int(round(h * factor)), int(round(w * factor))
    interp = cv2.INTER_LANCZOS4 if method == "lanczos" else cv2.INTER_CUBIC
    # OpenCV needs 8U/16U/32F; keep dtype family
    if gray.dtype == np.uint8:
        return cv2.resize(gray, (nw, nh), interpolation=interp)
    if gray.dtype == np.uint16:
        return cv2.resize(gray, (nw, nh), interpolation=interp)
    g = gray.astype(np.float32)
    return cv2.resize(g, (nw, nh), interpolation=interp)


def upscale_mask(mask: np.ndarray, factor: float) -> np.ndarray:
    if factor <= 1.01:
        return mask
    h, w = mask.shape[:2]
    nh, nw = int(round(h * factor)), int(round(w * factor))
    out = cv2.resize(mask, (nw, nh), interpolation=cv2.INTER_NEAREST)
    return out


def reapply_gelbox_contrast(gray01: np.ndarray, *, mild: bool = False) -> np.ndarray:
    """CLAHE + conservative unsharp at the working resolution (post-upscale)."""
    from skimage.exposure import equalize_adapthist

    g = _to_float01(gray01)
    clip = 0.012 if mild else 0.02
    amount = 0.28 if mild else 0.55
    clahe = equalize_adapthist(g.astype(np.float64), clip_limit=clip, nbins=256).astype(np.float32)
    blur = cv2.GaussianBlur(clahe, (0, 0), sigmaX=1.2 if mild else 1.4, sigmaY=1.2 if mild else 1.4)
    sharp = np.clip(clahe + amount * (clahe - blur), 0.0, 1.0).astype(np.float32)
    return sharp


def enhance_work_crop(
    gray: np.ndarray,
    gray_raw: np.ndarray,
    work_mask: np.ndarray,
    glare_mask: np.ndarray,
    hsv: np.ndarray,
    *,
    factor: float = DEFAULT_UPSCALE,
    use_deconv: bool = True,
    psf_sigma: float = DEFAULT_PSF_SIGMA,
    upscale_method: str = "lanczos",
    as_uint8: bool = False,
) -> dict:
    """
    Upscale (+ optional deconvolution) the masked work crop.

    Returns enhanced arrays and the scale factor used. Caller must divide
    detection coordinates by `factor` before adding the original crop offset.
    When as_uint8=True (8-bit gel-box previews), output uint8 and milder contrast
    so the float tophat path does not flood false peaks.
    """
    factor = float(factor)
    if factor <= 1.01:
        return {
            "gray": gray,
            "gray_raw": gray_raw,
            "work_mask": work_mask,
            "glare_mask": glare_mask,
            "hsv": hsv,
            "factor": 1.0,
            "preview_u8": None,
            "method": "none",
        }

    # Prefer float01 intensity for gel-box math
    raw01 = _to_float01(gray_raw)
    flat01 = _to_float01(gray)

    if use_deconv:
        raw01 = deconvolve_richardson_lucy(raw01, psf_sigma=psf_sigma)
        flat01 = deconvolve_richardson_lucy(flat01, psf_sigma=psf_sigma * 0.9)

    raw_up = upscale_gray(raw01, factor, method=upscale_method)
    flat_up = upscale_gray(flat01, factor, method=upscale_method)
    # Re-sharpen at new resolution so peak finding has more pixels between domes
    raw_up = reapply_gelbox_contrast(raw_up, mild=as_uint8)
    flat_up = reapply_gelbox_contrast(flat_up, mild=as_uint8)

    wm = upscale_mask(work_mask, factor)
    gl = upscale_mask(glare_mask, factor)
    hsv_up = cv2.resize(
        hsv,
        (int(round(hsv.shape[1] * factor)), int(round(hsv.shape[0] * factor))),
        interpolation=cv2.INTER_LINEAR,
    )

    preview = (np.clip(raw_up, 0, 1) * 255).astype(np.uint8)
    if as_uint8:
        raw_out = preview
        flat_out = (np.clip(flat_up, 0, 1) * 255).astype(np.uint8)
    else:
        raw_out = raw_up
        flat_out = flat_up

    return {
        "gray": flat_out,
        "gray_raw": raw_out,
        "work_mask": wm,
        "glare_mask": gl,
        "hsv": hsv_up,
        "factor": factor,
        "preview_u8": preview,
        "method": f"deconv+{upscale_method}" if use_deconv else upscale_method,
    }


def map_colonies_to_original(colonies: list[dict], factor: float) -> list[dict]:
    """Map detections from enhanced crop space back to original crop pixels."""
    if factor <= 1.01 or not colonies:
        return colonies
    inv = 1.0 / float(factor)
    out = []
    for c in colonies:
        entry = dict(c)
        entry["x"] = float(c["x"]) * inv
        entry["y"] = float(c["y"]) * inv
        if c.get("radius") is not None:
            entry["radius"] = float(c["radius"]) * inv
        if c.get("area") is not None:
            entry["area"] = float(c["area"]) * inv * inv
        out.append(entry)
    return out
