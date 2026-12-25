import React from 'react';
import { formatDurationCompact, formatTimeClock } from '../lib/distance';
import { IncidentEvent } from '../types/relay';

interface TimelineProps {
  events: IncidentEvent[];
}

export const Timeline: React.FC<TimelineProps> = ({ events }) => {
  const sorted = [...events].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  if (sorted.length === 0) {
    return <p className="text-sm text-slate-500">No events recorded yet.</p>;
  }

  return (
    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
      {sorted.map((ev, idx) => {
        const prev = idx > 0 ? sorted[idx - 1] : null;
        const deltaMs = prev
          ? new Date(ev.created_at).getTime() - new Date(prev.created_at).getTime()
          : null;

        return (
          <div key={ev.id} className="px-4 py-3 flex items-start gap-4 text-sm">
            <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0 mt-0.5 w-16">
              {formatTimeClock(ev.created_at)}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">{ev.actor}</span>
                {deltaMs !== null && (
                  <span className="text-xs font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded tabular-nums">
                    +{formatDurationCompact(deltaMs)}
                  </span>
                )}
              </div>
              <p className="text-slate-600 mt-0.5">{ev.note}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
