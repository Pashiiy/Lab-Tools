/**
 * Browser-side SHA-256 of raw file bytes (AB1 integrity / provenance).
 * @param {Uint8Array} uint8Array
 * @returns {Promise<string|null>} lowercase hex or null if crypto.subtle unavailable
 */
export async function sha256Hex(uint8Array) {
  if (!uint8Array?.length) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  try {
    const digest = await subtle.digest('SHA-256', uint8Array);
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}