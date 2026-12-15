import { useMemo } from 'react';
import { fisherExact2x2, oddsRatio } from '../stats/fisher.js';

export default function StatisticsView({ samples, variants, reference }) {
  const summary = useMemo(() => {
    const dels = (variants ?? []).filter((v) => v.type === 'deletion');
    const bySample = new Map();
    for (const v of dels) {
      bySample.set(v.sampleId, (bySample.get(v.sampleId) ?? 0) + 1);
    }
    const groups = new Map();
    for (const s of samples) {
      const g = s.group || '(ungrouped)';
      if (!groups.has(g)) groups.set(g, { n: 0, withDel: 0 });
      const row = groups.get(g);
      row.n++;
      if ((bySample.get(s.id) ?? 0) > 0) row.withDel++;
    }
    const lines = [];
    lines.push(
      `Reference ${reference?.name ?? '—'}: ${reference?.sequence?.length ?? 0} bp; ${samples.length} sample(s); ${dels.length} deletion event(s) across all alignments.`
    );
    for (const [g, row] of groups) {
      lines.push(
        `Group ${g}: ${row.withDel}/${row.n} samples with ≥1 deletion (${row.n ? ((row.withDel / row.n) * 100).toFixed(1) : 0}%).`
      );
    }
    let fisher = null;
    const keys = [...groups.keys()].filter((k) => k !== '(ungrouped)');
    if (keys.length === 2) {
      const [g1, g2] = keys;
      const a = groups.get(g1).withDel;
      const b = groups.get(g1).n - a;
      const c = groups.get(g2).withDel;
      const d = groups.get(g2).n - c;
      if (a + b >= 2 && c + d >= 2) {
        const fe = fisherExact2x2({ a, b, c, d });
        const or = oddsRatio({ a, b, c, d });
        fisher = { p: fe.pValue, oddsRatio: or.estimate };
      }
    }
    return { lines, fisher, groups };
  }, [samples, variants, reference]);

  if (!samples.length) {
    return <p className="sa-empty">Import samples to see descriptive statistics.</p>;
  }

  return (
    <div className="sa-stats">
      <ul className="sa-stats__lines">
        {summary.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {summary.fisher ? (
        <p className="sa-meta">
          Two-group deletion presence (Fisher exact): p = {summary.fisher.p.toExponential(2)}
          {summary.fisher.oddsRatio != null
            ? ` · odds ratio ${summary.fisher.oddsRatio.toFixed(2)}`
            : ''}
        </p>
      ) : (
        <p className="sa-meta">
          Fisher exact not shown — requires exactly two non-empty groups with sufficient counts.
        </p>
      )}
    </div>
  );
}