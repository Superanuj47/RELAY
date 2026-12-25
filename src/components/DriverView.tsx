import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, CheckCircle2, Play, Smartphone, Square } from 'lucide-react';
import { FICTIONAL_DRIVER_PROFILE, REPLAY_SCENARIOS } from '../data/seed';
import { evaluateSensorWindow } from '../lib/detection';
import { formatDurationCompact, generateId } from '../lib/distance';
import { useRelay } from '../context/RelayContext';
import { DetectionEvaluation, ScenarioDefinition, SensorEventInput } from '../types/relay';
import { CheckStatusPill, INCIDENT_STATUS_META, StatusBadge } from './StatusBadges';

import { VehicleLink } from './VehicleLink';
interface PendingCheck {
  event_id: string;
  scenario: {id:string; title:string; corridorLabel:string; directionOfTravel:string};
  sensorInput: SensorEventInput;
  evaluation: DetectionEvaluation;
  secondsLeft: number;
}

interface DriverViewProps {
  compact?: boolean;
}

export const DriverView: React.FC<DriverViewProps> = ({ compact = false }) => {
  const { state, nowMs, submitIncidentOrQueue, logReplay, pushToast } = useRelay();

  const [tripActive, setTripActive] = useState(true);
  const [tripStartedAt, setTripStartedAt] = useState<number>(() => Date.now());
  const [pendingCheck, setPendingCheck] = useState<PendingCheck | null>(null);
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [lastResult, setLastResult] = useState<{
    title: string;
    message: string;
    evaluation: DetectionEvaluation;
  } | null>(null);

  const timeoutSentRef = useRef<Set<string>>(new Set());

  const activeIncident = useMemo(() => {
    if (activeIncidentId) {
      return state.incidents.find((i) => i.id === activeIncidentId) ?? null;
    }
    return state.incidents[0] ?? null;
  }, [state.incidents, activeIncidentId]);

  const sendCase = useCallback(
    async (
      event_id: string,
      source: SensorEventInput['source'],
      scenario_id: string | null,
      alert_reason: string,
      corridor_label: string,
      direction_of_travel: string,
      sensor_input: SensorEventInput,
      checks_evaluation: DetectionEvaluation,
      replay_outcome: 'case_opened_help' | 'case_opened_no_response' | 'manual_sos'
    ) => {
      const { queued, result } = await submitIncidentOrQueue({
        event_id,
        source,
        scenario_id,
        alert_reason,
        corridor_label,
        direction_of_travel,
        sensor_input,
        checks_evaluation,
        replay_outcome,
      });

      if (!queued && result?.ok && result.incident) {
        setActiveIncidentId(result.incident.id);
      }
    },
    [submitIncidentOrQueue]
  );

  // 10-second demo countdown when "Possible crash" triggers
  useEffect(() => {
    if (!pendingCheck) return;
    if (pendingCheck.secondsLeft <= 0) {
      if (timeoutSentRef.current.has(pendingCheck.event_id)) return;
      timeoutSentRef.current.add(pendingCheck.event_id);

      const snap = pendingCheck;
      setPendingCheck(null);
      setLastResult({
        title: snap.scenario.title,
        message: 'Timer expired — submitting unanswered check.',
        evaluation: snap.evaluation,
      });
      void sendCase(
        snap.event_id,
        snap.sensorInput.source,
        snap.scenario.id,
        'No response after 10s safety check',
        snap.scenario.corridorLabel,
        snap.scenario.directionOfTravel,
        snap.sensorInput,
        snap.evaluation,
        'case_opened_no_response'
      );
      return;
    }

    const timer = window.setTimeout(() => {
      setPendingCheck((curr) =>
        curr && curr.event_id === pendingCheck.event_id
          ? { ...curr, secondsLeft: Math.max(0, 10 - Math.floor((Date.now()-Date.parse(curr.sensorInput.time))/1000)) }
          : curr
      );
    }, Math.max(1, Date.parse(pendingCheck.sensorInput.time) + (11 - pendingCheck.secondsLeft) * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pendingCheck, sendCase]);

  const handleManualSos = async () => {
    setIsSending(true);
    setPendingCheck(null);
    const nowIso = new Date().toISOString();
    const event_id = generateId('EVT-SOS');
    const sensorInput: SensorEventInput = {
      event_id,
      time: nowIso,
      source: 'manual_sos',
      acceleration_g: null,
      rotation_dps: null,
      speed_before_kmh: null,
      speed_after_kmh: null,
      stop_duration_s: null,
      gps_accuracy_m: 9,
      lat: 12.9732,
      lng: 77.5955,
      gps_last_fix_at: nowIso,
      direction_of_travel: 'Northbound',
    };
    const evaluation = evaluateSensorWindow(sensorInput);
    setLastResult({
      title: 'Manual SOS',
      message: 'Timer skipped — alert sent directly to the control room.',
      evaluation,
    });
    await sendCase(
      event_id,
      'manual_sos',
      'manual_sos',
      'Manual SOS',
      'Corridor 4 — Northbound Overpass (Sim)',
      'Northbound',
      sensorInput,
      evaluation,
      'manual_sos'
    );
    setIsSending(false);
  };

  const handleReplay = async (scenario: ScenarioDefinition) => {
    if (!tripActive) {
      setTripActive(true);
      setTripStartedAt(Date.now());
    }
    const nowIso = new Date().toISOString();
    const event_id = generateId(`EVT-${scenario.id.slice(0, 3).toUpperCase()}`);
    const sensorInput: SensorEventInput = {
      ...scenario.sensorTemplate,
      event_id,
      time: nowIso,
      gps_last_fix_at: scenario.sensorTemplate.lat !== null ? nowIso : null,
    };
    const evaluation = evaluateSensorWindow(sensorInput, scenario.id);

    if (evaluation.shouldPromptSafetyCheck) {
      setPendingCheck({ event_id, scenario, sensorInput, evaluation, secondsLeft: 10 });
      setLastResult({
        title: scenario.title,
        message: 'Safety check opened (10-second demo timer).',
        evaluation,
      });
      return;
    }

    setPendingCheck(null);
    await logReplay(
      event_id,
      scenario.id,
      evaluation.outcome === 'keep_monitoring'
        ? 'monitoring'
        : evaluation.outcome === 'possible_miss'
        ? 'possible_miss'
        : 'no_prompt',
      null
    );
    setLastResult({
      title: scenario.title,
      message: evaluation.headline,
      evaluation,
    });
    pushToast(`${scenario.title}: ${evaluation.headline}`, evaluation.isPossibleMiss ? 'warning' : 'info');
  };

  const handleSafe = async () => {
    if (!pendingCheck) return;
    const snap = pendingCheck;
    setPendingCheck(null);
    await logReplay(snap.event_id, snap.scenario.id, 'cancelled_safe', null);
    setLastResult({
      title: snap.scenario.title,
      message: 'Cancelled — no alert sent.',
      evaluation: snap.evaluation,
    });
    pushToast('Safety check cancelled. No case opened.', 'success');
  };

  const handleNeedHelp = async () => {
    if (!pendingCheck) return;
    const snap = pendingCheck;
    timeoutSentRef.current.add(snap.event_id);
    setPendingCheck(null);
    setLastResult({
      title: snap.scenario.title,
      message: 'Help requested — sending case immediately.',
      evaluation: snap.evaluation,
    });
    await sendCase(
      snap.event_id,
      snap.sensorInput.source,
      snap.scenario.id,
      'Driver tapped “Need help”',
      snap.scenario.corridorLabel,
      snap.scenario.directionOfTravel,
      snap.sensorInput,
      snap.evaluation,
      'case_opened_help'
    );
  };

  const assignedUnit = activeIncident?.assigned_unit_id
    ? state.units.find((u) => u.id === activeIncident.assigned_unit_id) ?? null
    : null;

  const phoneCard = (
    <div className="bg-white border border-slate-300 rounded-3xl shadow-md overflow-hidden w-full max-w-sm mx-auto">
      {/* Phone header */}
      <div className="bg-[#0B2535] text-white px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-5 h-5 text-teal-400" />
          <div>
            <div className="text-sm font-bold leading-tight">Driver App</div>
            <div className="text-xs text-slate-300">{FICTIONAL_DRIVER_PROFILE.driverAlias}</div>
          </div>
        </div>
        <button
          onClick={() => {
            if (tripActive) {
              setTripActive(false);
              setPendingCheck(null);
            } else {
              setTripActive(true);
              setTripStartedAt(Date.now());
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
        >
          {tripActive ? (
            <>
              <Square className="w-3 h-3" />
              <span className="font-mono tabular-nums">{formatDurationCompact(nowMs - tripStartedAt)}</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3" /> Start
            </>
          )}
        </button>
      </div>

      <div className="p-5 space-y-5">
        {/* Pending 10s safety check */}
        {pendingCheck && (
          <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Safety check
                </div>
                <div className="text-base font-bold text-slate-900">Are you safe?</div>
              </div>
              <div className="w-11 h-11 rounded-full bg-red-600 text-white font-mono text-lg font-bold flex items-center justify-center tabular-nums shrink-0">
                {pendingCheck.secondsLeft}
              </div>
            </div>
            <div className="w-full h-1.5 bg-red-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-red-600 transition-all duration-1000 linear"
                style={{ width: `${(pendingCheck.secondsLeft / 10) * 100}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => void handleSafe()}
                className="rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 py-2.5 text-sm font-semibold cursor-pointer"
              >
                I am safe
              </button>
              <button
                onClick={() => void handleNeedHelp()}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white py-2.5 text-sm font-semibold cursor-pointer"
              >
                Need help
              </button>
            </div>
          </div>
        )}

        {/* Primary Manual SOS CTA */}
        <button
          onClick={() => void handleManualSos()}
          disabled={isSending}
          className="w-full rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white py-4 px-5 shadow-sm transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-70"
        >
          <AlertOctagon className="w-6 h-6 shrink-0" />
          <div className="text-left">
            <div className="text-base font-bold leading-tight">Manual SOS</div>
            <div className="text-xs text-red-100">Opens a case immediately</div>
          </div>
        </button>

        {/* Live Status */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Case status
            </span>
            {activeIncident && <StatusBadge status={activeIncident.status} />}
          </div>

          {activeIncident ? (
            <div className="space-y-2 text-sm">
              <div className="font-mono font-bold text-slate-900">{activeIncident.id}</div>
              <div className="flex items-center gap-1.5 text-emerald-700 font-medium text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Received by desk system
              </div>
              <div className="text-xs text-slate-600">
                Waiting on:{' '}
                <strong className="text-slate-900">
                  {INCIDENT_STATUS_META[activeIncident.status].owner}
                </strong>
              </div>
              {activeIncident.acknowledged_at && (
                <div className="rounded-xl bg-teal-50 border border-teal-200 px-3 py-2 text-xs font-medium text-teal-900">
                  Acknowledged by {activeIncident.acknowledged_by}
                </div>
              )}
              {activeIncident.status === 'unit_assigned' && assignedUnit && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-900">
                  {assignedUnit.name} assigned — awaiting crew reply
                </div>
              )}
              {activeIncident.crew_accepted_at && assignedUnit && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-900">
                  {assignedUnit.name} accepted and is responding
                </div>
              )}
              {activeIncident.hospital_confirmed_at && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs font-medium text-sky-900">
                  Hospital confirmed arrival notice
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No active case yet. Tap <strong>Manual SOS</strong> or replay a scenario below.
            </p>
          )}
        </div>

        {/* Replay Scenarios */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Replay a trip event
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {REPLAY_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                onClick={() => void handleReplay(sc)}
                className={`rounded-xl border p-3 text-left transition cursor-pointer hover:border-teal-600 ${
                  sc.id === 'possible_crash'
                    ? 'border-red-200 bg-red-50/50 hover:bg-red-50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">{sc.title}</div>
                <div className="text-xs text-slate-500 mt-0.5">{sc.speedSummary}</div>
              </button>
            ))}
          </div>
          {lastResult && compact && (
            <p className="text-xs text-slate-600 pt-1">
              <strong>{lastResult.title}:</strong> {lastResult.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  if (compact) return phoneCard;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Driver App</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Replay saved trip events to see when Relay triggers a safety check or opens a case.
        </p>
      </div>

      <VehicleLink enabled={tripActive && !pendingCheck} receive={sensorInput => {
        const evaluation = evaluateSensorWindow(sensorInput);
        const scenario = {id:'vehicle_device', title:'Vehicle telemetry', corridorLabel:'Vehicle GPS', directionOfTravel:sensorInput.direction_of_travel ?? 'Unknown'};
        setLastResult({title:scenario.title, message:evaluation.headline, evaluation});
        if (evaluation.shouldPromptSafetyCheck) setPendingCheck({event_id:sensorInput.event_id, scenario, sensorInput, evaluation, secondsLeft:10});
      }}/>
      <div className="grid grid-cols-1 md:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        {phoneCard}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Why did the app check in?</h2>
            <p className="text-sm text-slate-600 mt-1">
              A safety check requires a strong jolt, a sharp speed drop, and a sustained stop together. Missing data is treated as <strong>Unknown</strong>, never zero speed.
            </p>
          </div>

          {lastResult ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-sm font-bold text-slate-900">
                  {lastResult.title} — {lastResult.evaluation.headline}
                </div>
                <p className="text-sm text-slate-600 mt-1">{lastResult.message}</p>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {lastResult.evaluation.checks.map((chk) => (
                  <div key={chk.id} className="px-4 py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{chk.label}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{chk.reading}</div>
                    </div>
                    <CheckStatusPill status={chk.status} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm text-slate-500">
              Tap <strong>Possible crash</strong>, <strong>Pothole</strong>, <strong>Hard braking</strong>, or <strong>Weak impact</strong> on the phone to inspect the checks.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
