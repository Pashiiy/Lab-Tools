/**
 * ABIF (.ab1 / .abi) parser — Applied Biosystems File Format.
 *
 * Directory entry layout matches the ABIF specification and Biopython AbiIO:
 *   name(4s) number(I) type(H) elemSize(H) count(I) dataSize(I) dataOffset(I) handle(I)
 *
 * Prefers PBAS2 / PCON2 / PLOC2 (basecaller) over tag-1 edited sets.
 * Maps DATA9–12 → A/C/G/T using FWO_1. Raw DATA1–4 kept separately.
 * Never fabricates missing qualities or chromatograms.
 */

const MAX_ELEMENTS = 50_000_000;
const MAX_DIR_ENTRIES = 100_000;
const MAX_PAYLOAD = 200_000_000;

/** ABIF element type codes (Biopython _BYTEFMT). */
export const ABIF_TYPE = {
  BYTE: 1,
  CHAR: 2,
  WORD: 3,
  SHORT: 4,
  LONG: 5,
  FLOAT: 7,
  DOUBLE: 8,
  DATE: 10,
  TIME: 11,
  BOOL: 13,
  PSTRING: 18,
  CSTRING: 19,
};

const TYPE_SIZE = {
  1: 1,
  2: 1,
  3: 2,
  4: 2,
  5: 4,
  7: 4,
  8: 8,
  10: 4,
  11: 4,
  13: 1,
};

function assertBounds(offset, length, fileLen, label) {
  if (offset < 0 || length < 0 || offset + length > fileLen) {
    throw new Error(`ABIF bounds error (${label}): offset=${offset} length=${length} file=${fileLen}`);
  }
}

function readTagName(view, offset) {
  let name = '';
  for (let i = 0; i < 4; i++) name += String.fromCharCode(view.getUint8(offset + i));
  return name;
}

/**
 * Parse one 28-byte directory entry at absolute file offset.
 * @returns {{ name, number, elementType, elementSize, elementCount, dataSize, dataOffset, handle, entryOffset }}
 */
export function readDirectoryEntry(view, entryOffset) {
  assertBounds(entryOffset, 28, view.byteLength, 'dir entry');
  return {
    name: readTagName(view, entryOffset),
    number: view.getUint32(entryOffset + 4, false),
    elementType: view.getUint16(entryOffset + 8, false),
    elementSize: view.getUint16(entryOffset + 10, false),
    elementCount: view.getUint32(entryOffset + 12, false),
    dataSize: view.getUint32(entryOffset + 16, false),
    dataOffset: view.getUint32(entryOffset + 20, false),
    handle: view.getUint32(entryOffset + 24, false),
    entryOffset,
  };
}

/**
 * Resolve payload offset: inline when dataSize ≤ 4 (stored in dataOffset field at entry+20).
 */
export function resolvePayloadOffset(entry) {
  if (entry.dataSize <= 4) return entry.entryOffset + 20;
  return entry.dataOffset;
}

function readRawBytes(view, entry) {
  if (entry.dataSize === 0) return new Uint8Array(0);
  if (entry.elementCount > MAX_ELEMENTS || entry.dataSize > MAX_PAYLOAD) {
    throw new Error(
      `ABIF allocation refused for ${entry.name}${entry.number}: count=${entry.elementCount} size=${entry.dataSize}`
    );
  }
  const off = resolvePayloadOffset(entry);
  assertBounds(off, entry.dataSize, view.byteLength, `${entry.name}${entry.number}`);
  return new Uint8Array(view.buffer, view.byteOffset + off, entry.dataSize);
}

function decodeTagData(view, entry) {
  const raw = readRawBytes(view, entry);
  const { elementType: code, elementCount: n } = entry;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);

  switch (code) {
    case ABIF_TYPE.BYTE:
    case ABIF_TYPE.BOOL: {
      const out = new Array(Math.min(n, raw.length));
      for (let i = 0; i < out.length; i++) out[i] = raw[i];
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.CHAR: {
      // Character array — used for PBAS, PCON (as bytes), FWO_
      const chars = [];
      for (let i = 0; i < Math.min(n, raw.length); i++) {
        chars.push(String.fromCharCode(raw[i]));
      }
      return chars.join('');
    }
    case ABIF_TYPE.WORD: {
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = dv.getUint16(i * 2, false);
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.SHORT: {
      const out = new Int16Array(n);
      for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, false);
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.LONG: {
      const out = new Int32Array(n);
      for (let i = 0; i < n; i++) out[i] = dv.getInt32(i * 4, false);
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.FLOAT: {
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = dv.getFloat32(i * 4, false);
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.DOUBLE: {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = dv.getFloat64(i * 8, false);
      return n === 1 ? out[0] : out;
    }
    case ABIF_TYPE.PSTRING: {
      // Pascal string: first byte length
      if (raw.length === 0) return '';
      const len = raw[0];
      let s = '';
      for (let i = 1; i <= len && i < raw.length; i++) s += String.fromCharCode(raw[i]);
      return s;
    }
    case ABIF_TYPE.CSTRING: {
      let s = '';
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] === 0) break;
        s += String.fromCharCode(raw[i]);
      }
      return s;
    }
    case ABIF_TYPE.DATE:
    case ABIF_TYPE.TIME:
      return raw;
    default:
      return raw;
  }
}

/**
 * Build tag map keyed as "NAME#" (Biopython style) and also "NAME_#".
 */
export function parseAbifDirectory(view) {
  if (view.byteLength < 34) throw new Error('File too small for ABIF header.');

  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  if (magic !== 'ABIF') throw new Error(`Not an ABIF file (magic="${magic}").`);

  const version = view.getUint16(4, false);
  // Root directory entry starts at offset 6 (packed with version in Biopython header).
  const root = readDirectoryEntry(view, 6);
  if (root.name !== 'tdir') {
    // Some writers still place tdir at 6; tolerate name mismatch only if counts look sane.
  }

  const elemSize = root.elementSize || 28;
  const numEntries = root.elementCount;
  const dirOffset = root.dataOffset;

  if (numEntries > MAX_DIR_ENTRIES) {
    throw new Error(`ABIF directory too large: ${numEntries} entries`);
  }
  assertBounds(dirOffset, numEntries * elemSize, view.byteLength, 'directory table');

  const tags = new Map();
  const entries = [];
  for (let i = 0; i < numEntries; i++) {
    const entry = readDirectoryEntry(view, dirOffset + i * elemSize);
    const key = `${entry.name}${entry.number}`;
    let value;
    try {
      value = decodeTagData(view, entry);
    } catch (err) {
      value = { __parseError: String(err.message || err) };
    }
    const record = { ...entry, value };
    tags.set(key, record);
    entries.push(record);
  }

  return { magic, version, root, tags, entries };
}

function asString(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) {
    return String.fromCharCode(...value);
  }
  if (ArrayBuffer.isView(value)) {
    return String.fromCharCode(...new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  }
  return String(value);
}

function asByteArray(value) {
  if (value == null) return null;
  if (typeof value === 'string') {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) out[i] = value.charCodeAt(i) & 0xff;
    return out;
  }
  if (Array.isArray(value)) return value.map((v) => Number(v) & 0xff);
  if (ArrayBuffer.isView(value)) return Array.from(value);
  if (typeof value === 'number') return [value & 0xff];
  return null;
}

function asIntArray(value) {
  if (value == null) return null;
  if (typeof value === 'number') return [value];
  if (ArrayBuffer.isView(value)) return Array.from(value);
  if (Array.isArray(value)) return value.map((v) => Number(v));
  if (typeof value === 'string') {
    // PCON sometimes decoded as char string
    return asByteArray(value);
  }
  return null;
}

function pickCallSet(tags, warnings) {
  const has = (name, num) => tags.has(`${name}${num}`) && !tags.get(`${name}${num}`).value?.__parseError;

  const prefer2 = has('PBAS', 2) && has('PCON', 2) && has('PLOC', 2);
  const prefer1 = has('PBAS', 1) && has('PCON', 1) && has('PLOC', 1);

  if (prefer2) {
    return {
      set: 2,
      reason: 'Preferred basecaller set PBAS2/PCON2/PLOC2',
      sequence: asString(tags.get('PBAS2').value) || '',
      qualities: asByteArray(tags.get('PCON2').value),
      peaks: asIntArray(tags.get('PLOC2').value),
    };
  }
  if (has('PBAS', 2)) {
    warnings.push('PBAS2 present but PCON2/PLOC2 incomplete; using available tag-2 fields with fallbacks.');
    return {
      set: 2,
      reason: 'PBAS2 with partial tag-2 companions',
      sequence: asString(tags.get('PBAS2').value) || '',
      qualities: has('PCON', 2)
        ? asByteArray(tags.get('PCON2').value)
        : has('PCON', 1)
          ? asByteArray(tags.get('PCON1').value)
          : null,
      peaks: has('PLOC', 2)
        ? asIntArray(tags.get('PLOC2').value)
        : has('PLOC', 1)
          ? asIntArray(tags.get('PLOC1').value)
          : null,
    };
  }
  if (prefer1 || has('PBAS', 1)) {
    warnings.push('Using PBAS1/PCON1/PLOC1 (edited or only available call set).');
    return {
      set: 1,
      reason: 'Fallback to tag-1 call set',
      sequence: asString(tags.get('PBAS1')?.value) || '',
      qualities: has('PCON', 1) ? asByteArray(tags.get('PCON1').value) : null,
      peaks: has('PLOC', 1) ? asIntArray(tags.get('PLOC1').value) : null,
    };
  }
  warnings.push('No PBAS base calls found.');
  return { set: null, reason: 'missing', sequence: '', qualities: null, peaks: null };
}

function mapAnalyzedTraces(tags, dyeOrder, warnings) {
  const analyzed = { A: null, C: null, G: null, T: null };
  const rawSlots = { 1: null, 2: null, 3: null, 4: null };
  const byDataIndex = {};

  for (let i = 1; i <= 12; i++) {
    const tag = tags.get(`DATA${i}`);
    if (!tag || tag.value?.__parseError) continue;
    const arr = asIntArray(tag.value);
    byDataIndex[i] = arr;
    if (i <= 4) rawSlots[i] = arr;
  }

  const hasAnalyzed = [9, 10, 11, 12].every((i) => byDataIndex[i]);
  if (hasAnalyzed && dyeOrder && dyeOrder.length >= 4) {
    for (let i = 0; i < 4; i++) {
      const base = dyeOrder[i];
      analyzed[base] = byDataIndex[9 + i];
    }
  } else if (hasAnalyzed) {
    warnings.push('Analyzed DATA9–12 present but dye order invalid; traces stored unmapped.');
  } else if ([1, 2, 3, 4].some((i) => byDataIndex[i])) {
    warnings.push('Analyzed DATA9–12 unavailable; raw DATA1–4 retained separately.');
  } else {
    warnings.push('No DATA fluorescence channels found; traces unavailable.');
  }

  return {
    analyzed: hasAnalyzed ? analyzed : null,
    raw: [1, 2, 3, 4].some((i) => rawSlots[i]) ? rawSlots : null,
    byDataIndex,
  };
}

/**
 * @param {ArrayBuffer|Uint8Array|Buffer} input
 * @returns {object} parsed AB1 sample payload
 */
export function parseAb1(input) {
  const warnings = [];
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input);

  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const { magic, version, tags } = parseAbifDirectory(view);

    let dyeOrder = null;
    const fwo = tags.get('FWO_1');
    if (fwo && !fwo.value?.__parseError) {
      const orderStr = asString(fwo.value)?.toUpperCase().replace(/[^ACGT]/g, '') ?? '';
      if (orderStr.length >= 4) {
        dyeOrder = [...orderStr.slice(0, 4)];
      } else {
        warnings.push(`FWO_1 present but invalid ("${orderStr}"); channel mapping unavailable.`);
      }
    } else {
      warnings.push('FWO_1 missing; analyzed channel mapping unavailable.');
    }

    const callSet = pickCallSet(tags, warnings);
    const sequence = (callSet.sequence || '').toUpperCase().replace(/\0/g, '');
    let qualities = callSet.qualities;
    let peaks = callSet.peaks;

    if (qualities && sequence && qualities.length !== sequence.length) {
      warnings.push(
        `Quality length (${qualities.length}) ≠ sequence length (${sequence.length}); truncating to min.`
      );
      const n = Math.min(qualities.length, sequence.length);
      qualities = qualities.slice(0, n);
    }
    if (peaks && sequence && peaks.length !== sequence.length) {
      warnings.push(
        `Peak length (${peaks.length}) ≠ sequence length (${sequence.length}); truncating to min.`
      );
      peaks = peaks.slice(0, Math.min(peaks.length, sequence.length));
    }

    const traces = mapAnalyzedTraces(tags, dyeOrder, warnings);

    // Edited vs basecaller companions when both exist
    const edited = {
      sequence: tags.has('PBAS1') ? (asString(tags.get('PBAS1').value) || '').toUpperCase() : null,
      qualities: tags.has('PCON1') ? asByteArray(tags.get('PCON1').value) : null,
      peaks: tags.has('PLOC1') ? asIntArray(tags.get('PLOC1').value) : null,
    };

    const metadata = {
      magic,
      version,
      displayVersion: `${Math.floor(version / 100)}.${String(version % 100).padStart(2, '0')}`,
      sampleName: asString(tags.get('SMPL1')?.value) ?? null,
      instrumentModel: asString(tags.get('MODL1')?.value) ?? null,
      basecallerVersion: asString(tags.get('SVER2')?.value) ?? null,
      softwareVersion: asString(tags.get('SVER1')?.value) ?? null,
      dyeOrder: dyeOrder ? dyeOrder.join('') : null,
      selectedCallSet: callSet.set,
      selectedCallSetReason: callSet.reason,
    };

    const q20 = qualities ? qualities.filter((q) => q >= 20).length : null;
    const q30 = qualities ? qualities.filter((q) => q >= 30).length : null;

    return {
      ok: true,
      sequence,
      qualities,
      peakPositions: peaks,
      traces: traces.analyzed,
      rawTraces: traces.raw,
      dataByIndex: traces.byDataIndex,
      channelOrder: dyeOrder,
      edited,
      metadata,
      qualitySummary: qualities
        ? {
            length: qualities.length,
            min: Math.min(...qualities),
            max: Math.max(...qualities),
            q20,
            q30,
            nCount: [...sequence].filter((c) => c === 'N').length,
          }
        : null,
      warnings,
      tagsAvailable: [...tags.keys()],
    };
  } catch (err) {
    return {
      ok: false,
      sequence: '',
      qualities: null,
      peakPositions: null,
      traces: null,
      rawTraces: null,
      dataByIndex: null,
      channelOrder: null,
      edited: null,
      metadata: {},
      qualitySummary: null,
      warnings: [String(err.message || err)],
      tagsAvailable: [],
      error: String(err.message || err),
    };
  }
}

/** @internal Minimal ABIF writer with correct 28-byte directory entries (for unit tests). */
export function writeMinimalAb1({
  sequence = 'ACGT',
  qualities = [20, 25, 30, 28],
  channelOrder = 'GATC',
  peaks = [100, 200, 300, 400],
  analyzedTraceValues = [10, 20, 30, 40, 50],
  rawTraceValues = [1, 2, 3, 4],
  sampleName = 'test',
} = {}) {
  const entries = [];
  const payloads = [];

  const addEntry = (name, number, elementType, elementCount, dataBytes) => {
    const dataSize = dataBytes.length;
    const elementSize = TYPE_SIZE[elementType] ?? 1;
    entries.push({
      name,
      number,
      elementType,
      elementSize,
      elementCount,
      dataSize,
      inline: dataSize <= 4 ? dataBytes : null,
      payload: dataSize > 4 ? dataBytes : null,
    });
  };

  const encStr = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
  const encBytes = (arr) => Uint8Array.from(arr);
  const encShorts = (arr) => {
    const buf = new ArrayBuffer(arr.length * 2);
    const dv = new DataView(buf);
    arr.forEach((v, i) => dv.setInt16(i * 2, v, false));
    return new Uint8Array(buf);
  };

  // FWO_ inline 4 chars
  addEntry('FWO_', 1, ABIF_TYPE.CHAR, 4, encStr(channelOrder.slice(0, 4)));
  addEntry('PBAS', 1, ABIF_TYPE.CHAR, sequence.length, encStr(sequence));
  addEntry('PBAS', 2, ABIF_TYPE.CHAR, sequence.length, encStr(sequence));
  addEntry('PCON', 1, ABIF_TYPE.CHAR, qualities.length, encBytes(qualities));
  addEntry('PCON', 2, ABIF_TYPE.CHAR, qualities.length, encBytes(qualities));
  addEntry('PLOC', 1, ABIF_TYPE.SHORT, peaks.length, encShorts(peaks));
  addEntry('PLOC', 2, ABIF_TYPE.SHORT, peaks.length, encShorts(peaks));
  addEntry('SMPL', 1, ABIF_TYPE.PSTRING, sampleName.length + 1, encBytes([sampleName.length, ...encStr(sampleName)]));

  for (let i = 1; i <= 4; i++) {
    addEntry('DATA', i, ABIF_TYPE.SHORT, rawTraceValues.length, encShorts(rawTraceValues.map((v) => v + i)));
  }
  for (let i = 9; i <= 12; i++) {
    addEntry(
      'DATA',
      i,
      ABIF_TYPE.SHORT,
      analyzedTraceValues.length,
      encShorts(analyzedTraceValues.map((v) => v + i * 10))
    );
  }

  const DIR_COUNT = entries.length;
  const HEADER = 34; // ABIF(4) + version+tdir packed root (30) — root entry at 6, 28 bytes → ends 34
  // Simpler: ABIF(4)+version(2)+root dir entry(28) = 34, directory follows at 34
  const dirOffset = 34;
  const dirBytes = DIR_COUNT * 28;

  // First pass: assign payload offsets after directory
  let payloadCursor = dirOffset + dirBytes;
  const packed = entries.map((e) => {
    if (e.inline) {
      return { ...e, dataOffset: 0, payloadOffset: null };
    }
    const off = payloadCursor;
    payloadCursor += e.payload.length;
    // 4-byte align
    while (payloadCursor % 4 !== 0) payloadCursor++;
    return { ...e, dataOffset: off, payloadOffset: off };
  });

  const total = new Uint8Array(payloadCursor);
  const view = new DataView(total.buffer);

  // magic + version
  total[0] = 0x41;
  total[1] = 0x42;
  total[2] = 0x49;
  total[3] = 0x46;
  view.setUint16(4, 101, false);

  // root tdir entry at offset 6
  const writeEntry = (offset, name, number, elementType, elementSize, elementCount, dataSize, dataOffset) => {
    for (let i = 0; i < 4; i++) total[offset + i] = (name + '    ').charCodeAt(i);
    view.setUint32(offset + 4, number, false);
    view.setUint16(offset + 8, elementType, false);
    view.setUint16(offset + 10, elementSize, false);
    view.setUint32(offset + 12, elementCount, false);
    view.setUint32(offset + 16, dataSize, false);
    view.setUint32(offset + 20, dataOffset, false);
    view.setUint32(offset + 24, 0, false);
  };

  writeEntry(6, 'tdir', 1, 1, 28, DIR_COUNT, DIR_COUNT * 28, dirOffset);

  packed.forEach((e, i) => {
    const off = dirOffset + i * 28;
    if (e.inline) {
      writeEntry(off, e.name, e.number, e.elementType, e.elementSize, e.elementCount, e.dataSize, 0);
      // inline bytes into dataOffset field
      for (let j = 0; j < e.inline.length && j < 4; j++) {
        total[off + 20 + j] = e.inline[j];
      }
    } else {
      writeEntry(
        off,
        e.name,
        e.number,
        e.elementType,
        e.elementSize,
        e.elementCount,
        e.dataSize,
        e.dataOffset
      );
      total.set(e.payload, e.payloadOffset);
    }
  });

  return total.buffer;
}
