/**
 * Parental-origin paint track on the shared alignment axis (0-based half-open intervals).
 */

/**
 * @param {{
 *   markers: Array<{ id: string, sharedCol: number, excluded?: boolean }>,
 *   originResult: ReturnType<import('./originInference.js').inferParentalOrigin>,
 *   sharedLength: number
 * }} params
 */
export function buildOriginPaintTrack({ markers, originResult, sharedLength }) {
  const len = Math.max(0, sharedLength | 0);
  /** @type {Array<{ start: number, end: number, state: 'A'|'B'|'shared'|'missing'|'ambiguous' }>} */
  const tracks = [];
  if (len === 0) return tracks;

  const active = originResult._activeMarkers ?? markers.filter((m) => !m.excluded);
  const path = originResult._markerPath ?? [];
  const transitions = originResult.transitions ?? [];

  const transitionCols = new Set();
  for (const tr of transitions) {
    for (let c = tr.uncertainty.minSharedCol; c <= tr.uncertainty.maxSharedCol; c++) {
      transitionCols.add(c);
    }
  }

  let cursor = 0;
  let segIdx = 0;

  const pushRun = (start, end, state) => {
    if (end <= start) return;
    const last = tracks[tracks.length - 1];
    if (last && last.state === state && last.end === start) {
      last.end = end;
    } else {
      tracks.push({ start, end, state });
    }
  };

  for (let i = 0; i < active.length; i++) {
    const m = active[i];
    const col = m.sharedCol;

    if (col > cursor) {
      pushRun(cursor, col, 'shared');
    }

    const parentState = path[i] === 1 ? 'B' : path[i] === 0 ? 'A' : 'missing';
    const isAmbiguousBand =
      transitionCols.has(col) ||
      transitions.some(
        (tr) => col > tr.uncertainty.minSharedCol && col < tr.uncertainty.maxSharedCol,
      );
    const state = isAmbiguousBand ? 'ambiguous' : parentState;
    pushRun(col, col + 1, state);
    cursor = col + 1;

    if (
      segIdx < (originResult.segments?.length ?? 0) - 1 &&
      i === originResult.segments[segIdx].endMarkerIndex
    ) {
      const tr = transitions[segIdx];
      if (tr && tr.uncertainty.maxSharedCol >= tr.uncertainty.minSharedCol) {
        const ambStart = tr.uncertainty.minSharedCol + 1;
        const ambEnd = tr.uncertainty.maxSharedCol;
        if (ambEnd > ambStart && ambStart >= cursor) {
          if (ambStart > cursor) pushRun(cursor, ambStart, 'shared');
          pushRun(ambStart, ambEnd, 'ambiguous');
          cursor = Math.max(cursor, ambEnd);
        }
      }
      segIdx++;
    }
  }

  if (cursor < len) {
    pushRun(cursor, len, 'shared');
  }

  return tracks;
}