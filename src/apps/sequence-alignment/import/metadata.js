/**
 * CSV/TSV metadata tables and filename-based suggestions.
 */

const DEFAULT_FILENAME_PATTERNS = [
  {
    regex: /^([A-Za-z0-9]+)_(\d+)-/,
    map: (m) => ({ group: m[1], colony: Number(m[2]) }),
  },
  {
    regex: /^([A-Za-z0-9]+)-(\d+)\./,
    map: (m) => ({ group: m[1], colony: Number(m[2]) }),
  },
  {
    regex: /(?:^|\/)([A-Za-z0-9]+)_(\d+)\.ab1$/i,
    map: (m) => ({ group: m[1], colony: Number(m[2]) }),
  },
];

function splitDelimitedLine(line, delimiter) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/**
 * @param {string} text
 * @returns {{ headers: string[], rows: Record<string, string>[] }}
 */
export function parseCsvMetadata(text) {
  return parseDelimitedMetadata(text, ',');
}

/**
 * @param {string} text
 */
export function parseTsvMetadata(text) {
  return parseDelimitedMetadata(text, '\t');
}

function parseDelimitedMetadata(text, delimiter) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = splitDelimitedLine(lines[0], delimiter);
  const rows = lines.slice(1).map((line) => {
    const cols = splitDelimitedLine(line, delimiter);
    /** @type {Record<string, string>} */
    const row = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? '';
    });
    return row;
  });
  return { headers, rows };
}

/**
 * Filename-derived metadata suggestions only — not authoritative IDs.
 * @param {string} filename
 * @param {{ regex: RegExp, map: (m: RegExpMatchArray) => Record<string, unknown> }[]} [patterns]
 */
export function suggestMetadataFromFilename(filename, patterns = DEFAULT_FILENAME_PATTERNS) {
  const base = filename.replace(/.*[/\\]/, '');
  for (const p of patterns) {
    const m = base.match(p.regex);
    if (m) {
      return { ...p.map(m), source: 'filename', filename: base };
    }
  }
  return { source: 'filename', filename: base };
}