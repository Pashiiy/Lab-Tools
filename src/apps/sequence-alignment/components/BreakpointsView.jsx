import { useMemo } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { buildBreakpointHistogram } from '../viz/breakpointHistogram.js';

export default function BreakpointsView({ variants }) {
  const deletions = useMemo(
    () => (variants ?? []).filter((v) => v.type === 'deletion'),
    [variants]
  );
  const startFreq = useMemo(() => buildBreakpointHistogram(variants, 'start'), [variants]);
  const endFreq = useMemo(() => buildBreakpointHistogram(variants, 'end'), [variants]);

  if (deletions.length === 0) {
    return <p className="sa-empty">No internal deletions to summarize breakpoints.</p>;
  }

  return (
    <div className="sa-breakpoints">
      <div className="sa-breakpoints__charts">
        <figure className="sa-chart-figure">
          <figcaption>Deletion start positions (1-based ref)</figcaption>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={startFreq}>
              <XAxis dataKey="position" tick={{ fill: 'var(--lt-chart-tick)', fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--lt-chart-tick)', fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="var(--lt-accent)" />
            </BarChart>
          </ResponsiveContainer>
        </figure>
        <figure className="sa-chart-figure">
          <figcaption>Deletion end positions (1-based ref)</figcaption>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={endFreq}>
              <XAxis dataKey="position" tick={{ fill: 'var(--lt-chart-tick)', fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--lt-chart-tick)', fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="var(--lt-brand-navy)" />
            </BarChart>
          </ResponsiveContainer>
        </figure>
      </div>
      <div className="sa-table-wrap">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Metric</th>
              <th>Position (1-based)</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {startFreq.map((r) => (
              <tr key={`s-${r.position}`}>
                <td>Start</td>
                <td className="sa-num">{r.position}</td>
                <td className="sa-num">{r.count}</td>
              </tr>
            ))}
            {endFreq.map((r) => (
              <tr key={`e-${r.position}`}>
                <td>End</td>
                <td className="sa-num">{r.position}</td>
                <td className="sa-num">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}