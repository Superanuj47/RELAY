import React, { useMemo } from 'react';
import { CheckCircle2, Clock, Hospital as HospitalIcon, MapPin, Truck } from 'lucide-react';
import { CLOSE_REASONS } from '../data/seed';
import { formatDurationCompact, formatTimeClock } from '../lib/distance';
import { recommendAmbulances, recommendHospitals } from '../lib/recommendations';
import { useRelay } from '../context/RelayContext';
import { Incident } from '../types/relay';
import { IncidentMap } from './IncidentMap';
import { INCIDENT_STATUS_META, StatusBadge } from './StatusBadges';
import { Timeline } from './Timeline';

interface ControlRoomViewProps {
  compact?: boolean;
}

export const ControlRoomView: React.FC<ControlRoomViewProps> = ({ compact = false }) => {
  const {
    state,
    nowMs,
    selectedIncidentId,
    setSelectedIncidentId,
    config,
    acknowledgeIncident,
    assignUnit,
    closeIncident,
  } = useRelay();

  const sortedIncidents = useMemo(() => {
    const rank = (inc: Incident) => {
      if (inc.status === 'alert_received') return 0;
      if (inc.status === 'unit_assigned') return 1;
      if (inc.status === 'acknowledged') return 2;
      if (inc.status === 'closed') return 9;
      return 4;
    };
    return [...state.incidents].sort((a, b) => {
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return new Date(a.received_at).getTime() - new Date(b.received_at).getTime();
    });
  }, [state.incidents]);

  const selected = useMemo(
    () => state.incidents.find((i) => i.id === selectedIncidentId) ?? sortedIncidents[0] ?? null,
    [state.incidents, selectedIncidentId, sortedIncidents]
  );

  const selectedEvents = useMemo(
    () => (selected ? state.events.filter((e) => e.incident_id === selected.id) : []),
    [state.events, selected]
  );

  const ambulanceRecs = useMemo(() => recommendAmbulances(state.units, 'ALS'), [state.units]);
  const hospitalRec = useMemo(
    () =>
      recommendHospitals(
        state.hospitals,
        selected?.requires_trauma_facility ?? true,
        config.hospitalStaleMinutes,
        nowMs
      ),
    [state.hospitals, selected?.requires_trauma_facility, config.hospitalStaleMinutes, nowMs]
  );

  const queueCard = (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">
          Incidents ({sortedIncidents.length})
        </h2>
        <span className="text-xs text-slate-500">Unacknowledged first</span>
      </div>

      {sortedIncidents.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">
          No open cases yet. Tap <strong>Manual SOS</strong> on the Driver phone to create one.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {sortedIncidents.map((inc) => {
            const isSelected = selected?.id === inc.id;
            const waitMs =
              inc.status === 'closed' && inc.closed_at
                ? new Date(inc.closed_at).getTime() - new Date(inc.received_at).getTime()
                : nowMs - new Date(inc.received_at).getTime();
            const isOverdue =
              inc.status === 'alert_received' && waitMs / 1000 >= config.overdueDeskSeconds;

            return (
              <button
                key={inc.id}
                onClick={() => setSelectedIncidentId(inc.id)}
                className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 transition cursor-pointer border-l-4 ${
                  isSelected
                    ? 'bg-teal-50/70 border-l-teal-700'
                    : inc.status === 'alert_received'
                    ? 'bg-red-50/30 border-l-red-500 hover:bg-red-50/60'
                    : 'border-l-transparent hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-slate-900">{inc.id}</span>
                    <StatusBadge status={inc.status} />
                  </div>
                  <div className="text-sm text-slate-700 mt-1 truncate">{inc.alert_reason}</div>
                </div>
                <div
                  className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                    isOverdue || inc.status === 'alert_received' ? 'text-red-600' : 'text-slate-500'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {formatDurationCompact(waitMs)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const detailAndRecs = selected ? (
    <div className="space-y-5">
      {/* Primary Case Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-mono text-xl font-bold text-slate-900">{selected.id}</h2>
              <StatusBadge status={selected.status} />
            </div>
            <p className="text-base text-slate-800 mt-1.5">{selected.alert_reason}</p>
            <p className="text-xs text-slate-500 mt-1">
              Next action owner:{' '}
              <strong className="text-slate-800">
                {INCIDENT_STATUS_META[selected.status].owner}
              </strong>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!selected.acknowledged_at && selected.status !== 'closed' && (
              <button
                onClick={() => void acknowledgeIncident(selected.id)}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-5 py-2.5 text-sm font-semibold shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Acknowledge
              </button>
            )}
            {selected.acknowledged_at && selected.status !== 'closed' && (
              <button
                onClick={() => void closeIncident(selected.id, CLOSE_REASONS[0])}
                className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-4 py-2 text-sm font-medium cursor-pointer"
              >
                Close case
              </button>
            )}
          </div>
        </div>

        {/* Essential metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-sm">
          <div>
            <div className="text-xs font-medium text-slate-500">Event time</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5">
              {formatTimeClock(selected.event_time)}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Location</div>
            <div className="font-medium text-slate-900 mt-0.5 flex items-start gap-1">
              <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-1" />
              <span>
                {selected.lat === null ? 'Unknown' : selected.corridor_label}
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Vehicle</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {selected.vehicle_description}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Direction</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {selected.direction_of_travel || 'Unknown'}
            </div>
          </div>
        </div>
      </div>

      {/* Recommendations: Simple 2-Column */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Ambulances */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Truck className="w-4 h-4 text-teal-700" />
              Ambulance options
            </h3>
            <span className="text-xs text-slate-500">Sorted by travel time</span>
          </div>

          <div className="space-y-2.5">
            {ambulanceRecs.map((rec) => {
              const assignedHere = selected.assigned_unit_id === rec.unit.id;
              return (
                <div
                  key={rec.unit.id}
                  className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                    assignedHere
                      ? 'border-teal-400 bg-teal-50/70'
                      : rec.badge === 'Suggested first'
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-bold text-slate-900">{rec.unit.name}</span>
                      <span className="text-slate-600">{rec.unit.travel_time_min} min</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {assignedHere
                        ? rec.unit.status === 'assigned'
                          ? 'Assigned to this case — awaiting crew reply.'
                          : `Assigned to this case (${rec.unit.status.replace('_', ' ')}).`
                        : rec.reason}
                    </p>
                  </div>

                  {assignedHere ? (
                    <span className="text-xs font-semibold text-teal-800 bg-teal-100 px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">
                      Assigned
                    </span>
                  ) : rec.eligible && selected.status !== 'closed' ? (
                    <button
                      onClick={() => void assignUnit(selected.id, rec.unit.id, 'ALS')}
                      className="rounded-lg bg-teal-700 hover:bg-teal-800 text-white px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Assign
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-slate-500 bg-slate-200/80 px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">
                      {rec.unit.status === 'available' ? 'Closed' : 'Unavailable'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Hospitals */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HospitalIcon className="w-4 h-4 text-sky-700" />
              Hospital options
            </h3>
            <span className="text-xs text-slate-500">Trauma required</span>
          </div>

          {!hospitalRec.hasVerifiedMatch && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900">
              No verified match — manual review needed.
            </div>
          )}

          <div className="space-y-2.5">
            {hospitalRec.recommendations.map((rec) => (
              <div
                key={rec.hospital.id}
                className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                  rec.badge === 'Recommended match'
                    ? 'border-emerald-300 bg-emerald-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-bold text-slate-900">{rec.hospital.name}</span>
                    <span className="text-slate-600">{rec.hospital.distance_km} km</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{rec.reason}</p>
                </div>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap shrink-0 ${
                    rec.badge === 'Recommended match'
                      ? 'bg-emerald-600 text-white'
                      : rec.badge === 'Verify status'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {rec.badge === 'Recommended match' ? 'Recommended' : rec.badge}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Case Timeline */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Case timeline</h3>
        <Timeline events={selectedEvents} />
      </div>
    </div>
  ) : (
    <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center text-sm text-slate-500">
      Once an alert arrives, case details, ambulance/hospital suggestions, and the timeline appear here.
    </div>
  );

  if (compact) {
    return (
      <div className="space-y-5">
        <IncidentMap
          incidents={state.incidents}
          units={state.units}
          hospitals={state.hospitals}
          selectedIncidentId={selected?.id ?? null}
          onSelectIncident={(id) => setSelectedIncidentId(id)}
          heightClass="desk-map"
        />
        {queueCard}
        {selected && detailAndRecs}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Control Room</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Review open alerts, acknowledge cases, and assign an available ambulance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <div className="space-y-5">
          {queueCard}
          <IncidentMap
            incidents={state.incidents}
            units={state.units}
            hospitals={state.hospitals}
            selectedIncidentId={selected?.id ?? null}
            onSelectIncident={(id) => setSelectedIncidentId(id)}
            heightClass="h-72"
          />
        </div>
        {detailAndRecs}
      </div>
    </div>
  );
};
