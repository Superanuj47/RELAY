import React, { useMemo, useState } from 'react';
import { CheckCircle2, Hospital as HospitalIcon, MapPin, Send, Truck, XCircle } from 'lucide-react';
import { formatTimeClock } from '../lib/distance';
import { useRelay } from '../context/RelayContext';
import { StatusBadge } from './StatusBadges';

export const CrewHospitalView: React.FC = () => {
  const {
    state,
    selectedIncidentId,
    crewRespond,
    markOnScene,
    sendHospitalNotice,
    respondHospitalNotice,
    markHandoffComplete,
    updateHospitalStatus,
  } = useRelay();

  const [selectedUnitId, setSelectedUnitId] = useState<string>(() => state.incidents.find(i => i.id === selectedIncidentId)?.assigned_unit_id ?? 'unit-b');
  const activeUnit = useMemo(
    () => state.units.find((u) => u.id === selectedUnitId) ?? state.units[1] ?? state.units[0],
    [state.units, selectedUnitId]
  );

  const assignedCases = useMemo(
    () =>
      activeUnit
        ? state.incidents.filter((i) => i.assigned_unit_id === activeUnit.id && i.status !== 'closed')
        : [],
    [state.incidents, activeUnit]
  );

  const pendingNotices = state.hospitalNotices;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Crew &amp; Hospital</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Accept or decline an assigned case, notify the receiving hospital, and confirm receipt separately.
        </p>
      </div>

      {/* Crew Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-teal-700" />
            Ambulance Crew
          </h2>
          <div className="flex items-center gap-2">
            {state.units.filter((u) => u.id !== 'unit-a').map((unit) => (
              <button
                key={unit.id}
                onClick={() => setSelectedUnitId(unit.id)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium border cursor-pointer ${
                  activeUnit?.id === unit.id
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {unit.name}
              </button>
            ))}
          </div>
        </div>

        {assignedCases.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
            No active case assigned to <strong>{activeUnit?.name}</strong>. Assign it from the{' '}
            <strong>Control Room</strong> tab first.
          </div>
        ) : (
          assignedCases.map((inc) => (
            <div key={inc.id} className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-lg font-bold text-slate-900">{inc.id}</span>
                    <StatusBadge status={inc.status} />
                  </div>
                  <div className="text-sm text-slate-700 mt-1 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-teal-700" />
                    {inc.lat === null ? 'Unknown location' : inc.corridor_label}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {inc.status === 'unit_assigned' && activeUnit && (
                  <>
                    <button
                      onClick={() => void crewRespond(inc.id, activeUnit.id, true)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Accept case
                    </button>
                    <button
                      onClick={() =>
                        void crewRespond(inc.id, activeUnit.id, false, 'Crew unavailable (simulated).')
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-red-50 border border-red-300 text-red-700 px-4 py-2.5 text-sm font-semibold cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" /> Decline
                    </button>
                  </>
                )}

                {inc.status === 'crew_accepted' && activeUnit && (
                  <button
                    onClick={() => void markOnScene(inc.id, activeUnit.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <MapPin className="w-4 h-4" /> Mark On Scene
                  </button>
                )}

                {inc.status === 'on_scene' && (
                  <button
                    onClick={() =>
                      void sendHospitalNotice(inc.id, 'hosp-b', 11, 'Trauma bay requested (simulated)')
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <Send className="w-4 h-4" /> Send notice to Hospital B
                  </button>
                )}

                {inc.status === 'hospital_notified' && activeUnit && (
                  <button
                    onClick={() =>
                      void markHandoffComplete(inc.id, activeUnit.id, 'Patient handed off (simulated).')
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Complete handoff
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </section>

      {/* Hospital Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <HospitalIcon className="w-5 h-5 text-sky-700" />
            Hospital Receiving
          </h2>
          <span className="text-xs text-slate-500">Sent message does not prove acceptance</span>
        </div>

        {pendingNotices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
            No hospital notices yet. Send one from the Crew section above once on scene.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {pendingNotices.map((notice) => {
              const hospital = state.hospitals.find((h) => h.id === notice.hospital_id);
              return (
                <div
                  key={notice.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{notice.incident_id}</span>
                      <span className="font-semibold text-sky-800">→ {hospital?.name ?? notice.hospital_id}</span>
                      <span className="text-xs text-slate-500">ETA {notice.eta_minutes} min</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {notice.requested_resources} · Sent {formatTimeClock(notice.sent_at)}
                    </div>
                  </div>

                  {notice.status === 'sent' ? (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          void respondHospitalNotice(notice.id, 'confirmed', 'Trauma bay ready (simulated).')
                        }
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Confirm receipt
                      </button>
                      <button
                        onClick={() =>
                          void respondHospitalNotice(notice.id, 'declined', 'On diversion (simulated).')
                        }
                        className="rounded-lg border border-red-300 text-red-700 hover:bg-red-50 px-3 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`text-xs font-semibold px-3 py-1 rounded-full ${
                        notice.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {notice.status === 'confirmed' ? 'Confirmed' : 'Declined'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Hospital Availability */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {state.hospitals.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-3 text-sm"
            >
              <div>
                <div className="font-semibold text-slate-900">{h.name}</div>
                <div className="text-xs text-slate-500">
                  {h.is_trauma_facility ? 'Trauma' : 'General'} · {h.distance_km} km
                </div>
              </div>
              <button
                onClick={() =>
                  void updateHospitalStatus(
                    h.id,
                    h.status === 'available' ? 'unavailable' : 'available',
                    h.status === 'available' ? 'Unavailable (simulated)' : 'Available (simulated)'
                  )
                }
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  h.status === 'available'
                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                {h.status === 'available' ? 'Available' : 'Unavailable'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
