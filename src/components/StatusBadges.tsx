import React from 'react';
import { IncidentStatus, SignalCheckResult } from '../types/relay';

export const INCIDENT_STATUS_META: Record<
  IncidentStatus,
  { label: string; badgeClass: string; dotClass: string; owner: string }
> = {
  alert_received: {
    label: 'Unacknowledged',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    dotClass: 'bg-red-500',
    owner: 'Control Desk',
  },
  acknowledged: {
    label: 'Acknowledged',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    owner: 'Control Desk',
  },
  unit_assigned: {
    label: 'Awaiting crew',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    owner: 'Assigned Crew',
  },
  crew_accepted: {
    label: 'Crew accepted',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-600',
    owner: 'Responding Crew',
  },
  on_scene: {
    label: 'On scene',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-600',
    owner: 'Crew',
  },
  hospital_notified: {
    label: 'Hospital notified',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotClass: 'bg-indigo-600',
    owner: 'Hospital & Crew',
  },
  handoff_complete: {
    label: 'Handoff done',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
    owner: 'Control Desk',
  },
  closed: {
    label: 'Closed',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    owner: 'Completed',
  },
};

export const StatusBadge: React.FC<{ status: IncidentStatus }> = ({ status }) => {
  const meta = INCIDENT_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span
        className={`w-2 h-2 rounded-full ${meta.dotClass} ${status === 'alert_received' ? 'pulse-ring' : ''}`}
      />
      {meta.label}
    </span>
  );
};

export const CheckStatusPill: React.FC<{ status: SignalCheckResult['status'] }> = ({ status }) => {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        Triggered
      </span>
    );
  }
  if (status === 'unknown') {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        Unknown
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
      Normal
    </span>
  );
};
