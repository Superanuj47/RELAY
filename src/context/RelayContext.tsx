import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_DESCRIPTORS } from '../data/seed';
import { getRelayRepository } from '../lib/repository';
import { CreateIncidentPayload, RelayRepository } from '../lib/repository/types';
import {
  ActionResult,
  HospitalStatus,
  QueuedOfflineEvent,
  RelayConfig,
  RelayStateSnapshot,
  ReplayOutcome,
  RoleDescriptor,
  UnitCapability,
  UserRole,
} from '../types/relay';

const OFFLINE_QUEUE_KEY = 'relay_offline_queue_v1';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'warning' | 'error' | 'info';
  text: string;
}

interface RelayContextValue {
  repository: RelayRepository;
  state: RelayStateSnapshot;
  loading: boolean;
  nowMs: number;
  activeRole: UserRole;
  roleDescriptor: RoleDescriptor;
  setActiveRole: (role: UserRole) => void;
  selectedIncidentId: string | null;
  setSelectedIncidentId: (id: string | null) => void;
  config: RelayConfig;
  setConfig: React.Dispatch<React.SetStateAction<RelayConfig>>;
  isOfflineSimulated: boolean;
  setIsOfflineSimulated: (offline: boolean) => void;
  offlineQueue: QueuedOfflineEvent[];
  flushOfflineQueue: () => Promise<void>;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  submitIncidentOrQueue: (payload: CreateIncidentPayload) => Promise<{ queued: boolean; result?: ActionResult }>;
  logReplay: (event_id: string, scenario_id: string, outcome: ReplayOutcome, incident_id?: string | null) => Promise<void>;
  acknowledgeIncident: (incidentId: string) => Promise<ActionResult>;
  logCallbackAttempt: (incidentId: string, note: string) => Promise<ActionResult>;
  correctLocation: (incidentId: string, lat: number, lng: number, corridorLabel: string) => Promise<ActionResult>;
  setTraumaRequirement: (incidentId: string, requiresTrauma: boolean) => Promise<ActionResult>;
  assignUnit: (incidentId: string, unitId: string, cap: UnitCapability, actorOverride?: { actor: string; role: UserRole }) => Promise<ActionResult>;
  crewRespond: (incidentId: string, unitId: string, accept: boolean, reason?: string) => Promise<ActionResult>;
  markOnScene: (incidentId: string, unitId: string) => Promise<ActionResult>;
  sendHospitalNotice: (incidentId: string, hospitalId: string, etaMinutes: number, resources: string) => Promise<ActionResult>;
  respondHospitalNotice: (noticeId: string, status: 'confirmed' | 'declined', note?: string) => Promise<ActionResult>;
  markHandoffComplete: (incidentId: string, unitId: string, note?: string) => Promise<ActionResult>;
  closeIncident: (incidentId: string, reason: string) => Promise<ActionResult>;
  updateHospitalStatus: (hospitalId: string, status: HospitalStatus, capacityNote?: string, forceStaleMinutesAgo?: number) => Promise<void>;
  toggleUnitRoadAccess: (unitId: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const RelayContext = createContext<RelayContextValue | null>(null);

function loadQueue(): QueuedOfflineEvent[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedOfflineEvent[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueuedOfflineEvent[]) {
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

export const RelayProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const repository = useMemo(() => getRelayRepository(), []);
  const [state, setState] = useState<RelayStateSnapshot>({
    incidents: [],
    events: [],
    units: [],
    hospitals: [],
    hospitalNotices: [],
    replayLogs: [],
  });
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeRole, setActiveRole] = useState<UserRole>('operator_1');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [isOfflineSimulated, setIsOfflineSimulated] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOfflineEvent[]>(() => loadQueue());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [config, setConfig] = useState<RelayConfig>({
    overdueDeskSeconds: Number(import.meta.env.VITE_OVERDUE_DESK_SECONDS) || 30,
    overdueCrewSeconds: Number(import.meta.env.VITE_OVERDUE_CREW_SECONDS) || 25,
    hospitalStaleMinutes: Number(import.meta.env.VITE_HOSPITAL_STALE_MINUTES) || 10,
  });

  const escalatedKeysRef = useRef<Set<string>>(new Set());

  const roleDescriptor = useMemo(
    () => ROLE_DESCRIPTORS.find((r) => r.id === activeRole) ?? ROLE_DESCRIPTORS[0],
    [activeRole]
  );

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load initial snapshot + subscribe to live cross-tab / Supabase Realtime updates
  useEffect(() => {
    let active = true;
    void repository.loadSnapshot().then((snap) => {
      if (!active) return;
      setState(snap);
      setLoading(false);
      if (snap.incidents.length > 0 && !selectedIncidentId) {
        setSelectedIncidentId(snap.incidents[0].id);
      }
    });
    const unsubscribe = repository.subscribe((snap) => {
      if (!active) return;
      setState(snap);
    });
    return () => {
      active = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repository]);

  // 1-second clock tick for live wait timers and overdue escalation detection
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-select latest incident when a new one arrives if none selected
  useEffect(() => {
    if (!selectedIncidentId && state.incidents.length > 0) {
      setSelectedIncidentId(state.incidents[0].id);
    } else if (selectedIncidentId && !state.incidents.some((i) => i.id === selectedIncidentId)) {
      setSelectedIncidentId(state.incidents[0]?.id ?? null);
    }
  }, [state.incidents, selectedIncidentId]);

  // Automated escalation monitor ("If nobody responds")
  useEffect(() => {
    for (const inc of state.incidents) {
      if (inc.status === 'closed') continue;

      if (inc.status === 'alert_received' && !inc.acknowledged_at) {
        const waitedSec = (nowMs - new Date(inc.received_at).getTime()) / 1000;
        const key = `${inc.id}:desk`;
        if (waitedSec >= config.overdueDeskSeconds && !inc.escalated_to_operator_2 && !escalatedKeysRef.current.has(key)) {
          escalatedKeysRef.current.add(key);
          void repository.escalateIncident(
            inc.id,
            `Desk acknowledgement overdue (${config.overdueDeskSeconds}s demo limit exceeded).`
          );
          pushToast(`${inc.id} overdue — escalated to Operator 2`, 'warning');
        }
      }

      if (inc.status === 'unit_assigned' && inc.assigned_at && !inc.crew_accepted_at) {
        const waitedSec = (nowMs - new Date(inc.assigned_at).getTime()) / 1000;
        const key = `${inc.id}:crew:${inc.assigned_at}`;
        if (waitedSec >= config.overdueCrewSeconds && !escalatedKeysRef.current.has(key)) {
          escalatedKeysRef.current.add(key);
          void repository.escalateIncident(
            inc.id,
            `Crew reply overdue (${config.overdueCrewSeconds}s demo limit exceeded).`
          );
          pushToast(`${inc.id} crew reply overdue — escalated to Operator 2`, 'warning');
        }
      }
    }
  }, [nowMs, state.incidents, config.overdueDeskSeconds, config.overdueCrewSeconds, repository, pushToast]);

  const syncing = useRef(false);
  const flushOfflineQueue = useCallback(async () => {
    const pending = loadQueue();
    if (!pending.length || syncing.current || isOfflineSimulated) return;
    syncing.current = true;
    try {

    const remaining: QueuedOfflineEvent[] = [];
    let delivered = 0;

    for (const item of pending) {
      const res = await repository.createIncident({
        event_id: item.event_id,
        source: item.source,
        scenario_id: item.scenario_id,
        alert_reason: item.reason,
        corridor_label: item.corridor_label,
        direction_of_travel: item.direction_of_travel,
        sensor_input: item.sensor_input,
        checks_evaluation: item.evaluation,
        replay_outcome: item.replay_outcome,
      }).catch(() => ({ok:false, incident:undefined}));

      if (res.ok) {
        delivered += 1;
        if (res.incident) setSelectedIncidentId(res.incident.id);
      } else {
        remaining.push({ ...item, attempts: item.attempts + 1 });
      }
    }

    const next = loadQueue().flatMap(item => pending.some(p => p.event_id === item.event_id)
      ? remaining.filter(r => r.event_id === item.event_id) : [item]);
    saveQueue(next);
    setOfflineQueue(next);
    if (delivered > 0) {
      pushToast(`Synced ${delivered} queued event${delivered > 1 ? 's' : ''} with original event ID (no duplicates).`, 'success');
    }
    } finally { syncing.current = false; }
  }, [repository, pushToast, isOfflineSimulated]);

  useEffect(() => {
    if (!isOfflineSimulated && offlineQueue.length > 0) {
      void flushOfflineQueue();
      const retry = () => void flushOfflineQueue();
      window.addEventListener('online', retry);
      const timer = window.setInterval(retry, 10000);
      return () => {
        window.removeEventListener('online', retry);
        window.clearInterval(timer);
      };
    }
  }, [isOfflineSimulated, offlineQueue.length, flushOfflineQueue]);

  const submitIncidentOrQueue = useCallback(
    async (payload: CreateIncidentPayload) => {
      const result = isOfflineSimulated ? null : await repository.createIncident(payload).catch(() => null);
      if (!result || (!result.ok && (!navigator.onLine || /fetch|network|timeout|load failed|LAN sync/i.test(result.error ?? '')))) {
        const queued: QueuedOfflineEvent = {
          event_id: payload.event_id,
          queued_at: new Date().toISOString(),
          reason: payload.alert_reason,
          source: payload.source,
          scenario_id: payload.scenario_id,
          corridor_label: payload.corridor_label,
          direction_of_travel: payload.direction_of_travel,
          sensor_input: payload.sensor_input,
          evaluation: payload.checks_evaluation,
          replay_outcome: payload.replay_outcome,
          attempts: 0,
        };
        const next = [queued, ...loadQueue().filter(item => item.event_id !== queued.event_id)];
        saveQueue(next);
        setOfflineQueue(next);
        pushToast('Device offline — event queued as "Unsent" with same event ID.', 'warning');
        return { queued: true };
      }

      if (result.ok && result.incident) {
        setSelectedIncidentId(result.incident.id);
        pushToast(
          result.duplicateExisting
            ? `Idempotent retry matched existing case ${result.incident.id}.`
            : `Case ${result.incident.id} received by desk system.`,
          'success'
        );
      } else {
        pushToast(result.error ?? 'Failed to send alert.', 'error');
      }
      return { queued: false, result };
    },
    [isOfflineSimulated, repository, pushToast]
  );

  const value: RelayContextValue = {
    repository,
    state,
    loading,
    nowMs,
    activeRole,
    roleDescriptor,
    setActiveRole,
    selectedIncidentId,
    setSelectedIncidentId,
    config,
    setConfig,
    isOfflineSimulated,
    setIsOfflineSimulated,
    offlineQueue,
    flushOfflineQueue,
    toasts,
    dismissToast,
    pushToast,
    submitIncidentOrQueue,
    logReplay: (eventId, scenarioId, outcome, incidentId) =>
      repository.logReplay(eventId, scenarioId, outcome, incidentId),
    acknowledgeIncident: async (incidentId) => {
      const res = await repository.acknowledgeIncident(incidentId, roleDescriptor.shortLabel, activeRole);
      if (res.ok) pushToast(`${incidentId} acknowledged by ${roleDescriptor.shortLabel}.`, 'success');
      return res;
    },
    logCallbackAttempt: async (incidentId, note) => {
      const res = await repository.logCallbackAttempt(incidentId, roleDescriptor.shortLabel, activeRole, note);
      if (res.ok) pushToast('Simulated callback logged on timeline.', 'info');
      return res;
    },
    correctLocation: async (incidentId, lat, lng, corridorLabel) => {
      const res = await repository.correctLocation(incidentId, lat, lng, corridorLabel, roleDescriptor.shortLabel, activeRole);
      if (res.ok) pushToast('Manual location correction saved.', 'success');
      return res;
    },
    setTraumaRequirement: (incidentId, requiresTrauma) =>
      repository.setTraumaRequirement(incidentId, requiresTrauma, roleDescriptor.shortLabel, activeRole),
    assignUnit: async (incidentId, unitId, cap, actorOverride) => {
      const res = await repository.assignUnit(
        incidentId,
        unitId,
        actorOverride?.actor ?? roleDescriptor.shortLabel,
        actorOverride?.role ?? activeRole,
        cap
      );
      if (res.ok) {
        pushToast(`Assigned unit to ${incidentId} — awaiting crew reply.`, 'success');
      } else {
        pushToast(res.error ?? 'Unit assignment blocked.', 'error');
      }
      return res;
    },
    crewRespond: async (incidentId, unitId, accept, reason) => {
      const res = await repository.crewRespond(incidentId, unitId, accept, roleDescriptor.shortLabel, activeRole, reason);
      if (res.ok) {
        pushToast(
          accept ? `${incidentId} accepted by crew.` : `${incidentId} declined — returned for reassignment.`,
          accept ? 'success' : 'warning'
        );
      } else {
        pushToast(res.error ?? 'Could not record crew response.', 'error');
      }
      return res;
    },
    markOnScene: async (incidentId, unitId) => {
      const res = await repository.markOnScene(incidentId, unitId, roleDescriptor.shortLabel, activeRole);
      if (res.ok) pushToast(`${incidentId} marked On Scene.`, 'success');
      return res;
    },
    sendHospitalNotice: async (incidentId, hospitalId, etaMinutes, resources) => {
      const res = await repository.sendHospitalNotice(
        incidentId,
        hospitalId,
        etaMinutes,
        resources,
        roleDescriptor.shortLabel,
        activeRole
      );
      if (res.ok) pushToast('Advance notice sent. Waiting for hospital confirmation.', 'info');
      return res;
    },
    respondHospitalNotice: async (noticeId, status, note) => {
      const res = await repository.respondHospitalNotice(noticeId, status, roleDescriptor.shortLabel, activeRole, note);
      if (res.ok) {
        pushToast(
          status === 'confirmed' ? 'Hospital confirmed receipt of advance notice.' : 'Hospital declined advance notice.',
          status === 'confirmed' ? 'success' : 'warning'
        );
      }
      return res;
    },
    markHandoffComplete: async (incidentId, unitId, note) => {
      const res = await repository.markHandoffComplete(incidentId, unitId, roleDescriptor.shortLabel, activeRole, note);
      if (res.ok) pushToast('Handoff recorded. Unit returned to available pool.', 'success');
      return res;
    },
    closeIncident: async (incidentId, reason) => {
      const res = await repository.closeIncident(incidentId, reason, roleDescriptor.shortLabel, activeRole);
      if (res.ok) pushToast(`${incidentId} closed with reason.`, 'info');
      else pushToast(res.error ?? 'Could not close case.', 'error');
      return res;
    },
    updateHospitalStatus: async (hospitalId, status, capacityNote, forceStaleMinutesAgo) => {
      await repository.updateHospitalStatus(hospitalId, status, capacityNote, forceStaleMinutesAgo);
      pushToast(
        forceStaleMinutesAgo
          ? 'Hospital status marked outdated to test operator verification.'
          : 'Hospital availability updated.',
        forceStaleMinutesAgo ? 'warning' : 'info'
      );
    },
    toggleUnitRoadAccess: async (unitId) => {
      await repository.toggleUnitRoadAccess(unitId);
      pushToast('Unit road access flag updated.', 'info');
    },
    resetDemoData: async () => {
      escalatedKeysRef.current.clear();
      saveQueue([]);
      setOfflineQueue([]);
      await repository.resetDemoData();
      setSelectedIncidentId(null);
      pushToast('Demo reset to initial fictional seed state.', 'info');
    },
  };

  return <RelayContext.Provider value={value}>{children}</RelayContext.Provider>;
};

export function useRelay() {
  const ctx = useContext(RelayContext);
  if (!ctx) throw new Error('useRelay must be used within RelayProvider');
  return ctx;
}
