import { useMemo } from 'react';
import {
  groupSamplesByColony,
  reconcileColonyReads,
} from '../consensus/colony.js';

export default function ColoniesView({ samples, variants, alignments = [] }) {
  const groups = useMemo(() => {
    const colonies = groupSamplesByColony(samples);
    const alnByColony = new Map();
    for (const c of colonies) {
      const memberSet = new Set(c.memberSampleIds);
      const colonyAlignments = (alignments ?? []).filter((a) => memberSet.has(a.sampleId));
      const recon = reconcileColonyReads({
        colonyId: c.colonyId,
        alignments: colonyAlignments,
        variants,
      });
      alnByColony.set(c.colonyId, { ...c, recon });
    }
    return [...alnByColony.values()].sort((a, b) =>
      String(a.colonyId).localeCompare(String(b.colonyId))
    );
  }, [samples, variants, alignments]);

  if (!samples.length) {
    return <p className="sa-empty">No samples — assign colony IDs in Setup metadata table.</p>;
  }

  return (
    <div className="sa-table-wrap">
      <table className="sa-table">
        <thead>
          <tr>
            <th>Colony / group</th>
            <th>Reads</th>
            <th>Consensus status</th>
            <th>Notes</th>
            <th>Sample names</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.colonyId}>
              <td>{g.colonyId}</td>
              <td className="sa-num">{g.memberSampleIds.length}</td>
              <td>{g.recon.consensusStatus}</td>
              <td className="sa-meta-cell">{g.recon.notes?.join(' ') ?? '—'}</td>
              <td className="sa-meta-cell">
                {g.members.map((r) => r.displayName).join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}