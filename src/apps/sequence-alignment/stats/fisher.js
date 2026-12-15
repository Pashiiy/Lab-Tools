/**
 * Small-count Fisher exact and simple effect-size summaries.
 */

function logFactorial(n) {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}

function hypergeomLogProb(a, b, c, d) {
  const n = a + b + c + d;
  const row1 = a + b;
  const col1 = a + c;
  const logC = logFactorial(n) - logFactorial(a) - logFactorial(b) - logFactorial(c) - logFactorial(d);
  const logHyp =
    logC +
    logFactorial(col1) +
    logFactorial(n - col1) -
    logFactorial(row1) -
    logFactorial(n - row1) -
    logFactorial(a) -
    logFactorial(c);
  return logHyp;
}

/**
 * Two-sided Fisher exact on 2×2 table [[a,b],[c,d]].
 * @param {{ a: number, b: number, c: number, d: number }} table
 */
export function fisherExact2x2({ a, b, c, d }) {
  const obs = [a, b, c, d];
  const row1 = a + b;
  const col1 = a + c;
  const n = row1 + c + d;
  const obsLogP = hypergeomLogProb(a, b, c, d);

  const minA = Math.max(0, row1 - (n - col1));
  const maxA = Math.min(row1, col1);

  let twoSided = 0;
  for (let ai = minA; ai <= maxA; ai++) {
    const bi = row1 - ai;
    const ci = col1 - ai;
    const di = n - row1 - ci;
    if (bi < 0 || ci < 0 || di < 0) continue;
    const lp = hypergeomLogProb(ai, bi, ci, di);
    if (lp <= obsLogP + 1e-12) {
      twoSided += Math.exp(lp);
    }
  }

  return {
    pValue: Math.min(1, twoSided),
    observed: { a, b, c, d },
  };
}

/**
 * @param {{ a: number, b: number, c: number, d: number }} table
 */
export function riskDifference({ a, b, c, d }) {
  const n1 = a + b;
  const n2 = c + d;
  if (n1 === 0 || n2 === 0) return { estimate: null, note: 'zero denominator row' };
  const p1 = a / n1;
  const p2 = c / n2;
  const rd = p1 - p2;
  const se = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return {
    estimate: rd,
    ci95: [rd - 1.96 * se, rd + 1.96 * se],
    note: 'Wald CI (descriptive)',
  };
}

/**
 * @param {{ a: number, b: number, c: number, d: number }} table
 */
export function oddsRatio({ a, b, c, d }) {
  const cc = 0.5;
  const or = ((a + cc) * (d + cc)) / ((b + cc) * (c + cc));
  const logOr = Math.log(or);
  const se = Math.sqrt(1 / (a + cc) + 1 / (b + cc) + 1 / (c + cc) + 1 / (d + cc));
  return {
    estimate: or,
    logOR: logOr,
    ci95: [Math.exp(logOr - 1.96 * se), Math.exp(logOr + 1.96 * se)],
    note: 'Haldane–Anscombe 0.5 continuity; CI on log scale',
  };
}