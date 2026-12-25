import {
  createSeedHospitals,
  createSeedUnits,
  FICTIONAL_DRIVER_PROFILE,
} from '../../data/seed';
import { distanceMeters, generateId } from '../distance';
import {
  ActionResult,
  HospitalStatus,
  Incident,
  IncidentEvent,
  RelayStateSnapshot,
  ReplayOutcome,
  UnitCapability,
  UserRole,
} from '../../types/relay';
import { CreateIncidentPayload, RelayRepository } from './types';

const STORAGE_KEY = 'relay_sim_state_v1';
const CHANNEL_NAME = 'relay_sim_realtime_v1';

function emptySnapshot(): RelayStateSnapshot {
  return {
    incidents: [],
    events: [],
    units: createSeedUnits(),
    hospitals: createSeedHospitals(),
    hospitalNotices: [],
    replayLogs: [],
  };
}

function readState(): RelayStateSnapshot {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = emptySnapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<RelayStateSnapshot>;
    return {
      incidents: parsed.incidents ?? [],
      events: parsed.events ?? [],
      units: parsed.units && parsed.units.length > 0 ? parsed.units : createSeedUnits(),
      hospitals: parsed.hospitals && parsed.hospitals.length > 0 ? parsed.hospitals : createSeedHospitals(),
      hospitalNotices: parsed.hospitalNotices ?? [],
      replayLogs: parsed.replayLogs ?? [],
    };
  } catch {
    return emptySnapshot();
  }
}

export class LocalRelayRepository implements RelayRepository {
  public readonly mode = 'local' as const;
  public readonly modeLabel = 'Local Live Sync';
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(snapshot: RelayStateSnapshot) => void>();

  constructor() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = () => {
        this.emit(readState());
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (ev) => {
        if (ev.key === STORAGE_KEY) {
          this.emit(readState());
        }
      });
    }
  }

  private emit(snapshot: RelayStateSnapshot) {
    this.listeners.forEach((cb) => cb(snapshot));
  }

  private writeAndBroadcast(snapshot: RelayStateSnapshot) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
    this.emit(snapshot);
    this.channel?.postMessage({ ts: Date.now() });
  }

  private appendEvent(
    snapshot: RelayStateSnapshot,
    event: Omit<IncidentEvent, 'id' | 'created_at'>
  ): IncidentEvent {
    const entry: IncidentEvent = {
      ...event,
      id: generateId('EVT'),
      created_at: new Date().toISOString(),
    };
    snapshot.events = [...snapshot.events, entry];
    return entry;
  }

  async loadSnapshot(): Promise<RelayStateSnapshot> {
    return readState();
  }

  subscribe(listener: (snapshot: RelayStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async createIncident(payload: CreateIncidentPayload): Promise<ActionResult> {
    const state = readState();

    // Idempotency check: same event_id MUST create at most one case
    const existing = state.incidents.find((inc) => inc.event_id === payload.event_id);
    if (existing) {
      return { ok: true, incident: existing, duplicateExisting: true };
    }

    const now = new Date().toISOString();
    const { sensor_input } = payload;

    // Duplicate proximity detection (within 600 m and 20 min, not closed)
    let duplicateOfId: string | null = null;
    if (sensor_input.lat !== null && sensor_input.lng !== null) {
      const nowMs = Date.now();
      const nearby = state.incidents.find((inc) => {
        if (inc.status === 'closed' || inc.lat === null || inc.lng === null) return false;
        const ageMs = nowMs - new Date(inc.received_at).getTime();
        if (ageMs > 20 * 60_000) return false;
        return distanceMeters(inc.lat, inc.lng, sensor_input.lat!, sensor_input.lng!) <= 600;
      });
      if (nearby) {
        duplicateOfId = nearby.id;
      }
    }

    const id = `RLY-${(1000 + state.incidents.length + 1).toString()}`;
    const incident: Incident = {
      id,
      event_id: payload.event_id,
      source: payload.source,
      scenario_id: payload.scenario_id,
      alert_reason: payload.alert_reason,
      status: 'alert_received',
      driver_alias: FICTIONAL_DRIVER_PROFILE.driverAlias,
      vehicle_description: FICTIONAL_DRIVER_PROFILE.vehicleDescription,
      corridor_label: payload.corridor_label,
      direction_of_travel: payload.direction_of_travel,
      lat: sensor_input.lat,
      lng: sensor_input.lng,
      gps_accuracy_m: sensor_input.gps_accuracy_m,
      gps_last_fix_at: sensor_input.gps_last_fix_at,
      location_corrected_manually: false,
      event_time: sensor_input.time || now,
      received_at: now,
      acknowledged_at: null,
      acknowledged_by: null,
      callback_attempted: false,
      assigned_unit_id: null,
      assigned_at: null,
      crew_accepted_at: null,
      on_scene_at: null,
      selected_hospital_id: null,
      hospital_notified_at: null,
      hospital_confirmed_at: null,
      handoff_at: null,
      closed_at: null,
      close_reason: null,
      requested_capability: payload.requested_capability ?? 'ALS',
      requires_trauma_facility: payload.requires_trauma_facility ?? true,
      escalated_to_operator_2: false,
      escalated_at: null,
      escalation_reason: null,
      duplicate_of_id: duplicateOfId,
      emergency_contact_name: FICTIONAL_DRIVER_PROFILE.emergencyContactName,
      emergency_contact_phone: FICTIONAL_DRIVER_PROFILE.emergencyContactPhone,
      voluntary_medical_note: FICTIONAL_DRIVER_PROFILE.voluntaryMedicalNote,
      qr_profile_ref: FICTIONAL_DRIVER_PROFILE.qrProfileRef,
      sensor_input,
      checks_evaluation: payload.checks_evaluation,
    };

    state.incidents = [incident, ...state.incidents];
    this.appendEvent(state, {
      incident_id: id,
      stage: 'alert_received',
      actor: 'Desk Server (Sim)',
      actor_role: 'system',
      note: duplicateOfId
        ? `Case accepted. Possible duplicate near ${duplicateOfId} flagged for operator review.`
        : `Case accepted by desk system. Reason: ${payload.alert_reason}.`,
      metadata: { event_id: payload.event_id, duplicate_of: duplicateOfId },
    });

    if (!state.replayLogs.some((r) => r.event_id === payload.event_id)) {
      state.replayLogs = [
        {
          id: generateId('RPL'),
          event_id: payload.event_id,
          scenario_id: payload.scenario_id ?? payload.source,
          outcome: payload.replay_outcome,
          incident_id: id,
          created_at: now,
        },
        ...state.replayLogs,
      ];
    }

    this.writeAndBroadcast(state);
    return { ok: true, incident };
  }

  async logReplay(
    event_id: string,
    scenario_id: string,
    outcome: ReplayOutcome,
    incident_id: string | null = null
  ): Promise<void> {
    const state = readState();
    if (state.replayLogs.some((r) => r.event_id === event_id)) return;
    state.replayLogs = [
      {
        id: generateId('RPL'),
        event_id,
        scenario_id,
        outcome,
        incident_id,
        created_at: new Date().toISOString(),
      },
      ...state.replayLogs,
    ];
    this.writeAndBroadcast(state);
  }

  async acknowledgeIncident(incidentId: string, actor: string, actorRole: UserRole): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };
    if (inc.acknowledged_at) return { ok: true, incident: inc };

    const now = new Date().toISOString();
    inc.acknowledged_at = now;
    inc.acknowledged_by = actor;
    if (inc.status === 'alert_received') {
      inc.status = 'acknowledged';
    }

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'acknowledged',
      actor,
      actor_role: actorRole,
      note: `${actor} accepted review of case ${incidentId}. Location verification active.`,
    });

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async logCallbackAttempt(
    incidentId: string,
    actor: string,
    actorRole: UserRole,
    outcomeNote: string
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };

    inc.callback_attempted = true;
    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'callback_logged',
      actor,
      actor_role: actorRole,
      note: `Simulated callback logged: ${outcomeNote}`,
    });
    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async correctLocation(
    incidentId: string,
    lat: number,
    lng: number,
    corridorLabel: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };

    inc.lat = lat;
    inc.lng = lng;
    inc.corridor_label = corridorLabel;
    inc.location_corrected_manually = true;
    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'location_corrected',
      actor,
      actor_role: actorRole,
      note: `Manual location correction saved: ${corridorLabel} (${lat.toFixed(4)}, ${lng.toFixed(4)}).`,
    });
    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async escalateIncident(incidentId: string, reason: string, actor = 'Escalation Monitor'): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };
    if (inc.status === 'closed') return { ok: true, incident: inc };

    const now = new Date().toISOString();
    const alreadySameReason = inc.escalated_to_operator_2 && inc.escalation_reason === reason;
    if (alreadySameReason) return { ok: true, incident: inc };

    inc.escalated_to_operator_2 = true;
    inc.escalated_at = now;
    inc.escalation_reason = reason;

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'escalated',
      actor,
      actor_role: 'system',
      note: `Escalated to Operator 2 (same case ID ${incidentId}): ${reason}`,
    });
    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async setTraumaRequirement(
    incidentId: string,
    requiresTrauma: boolean,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };
    inc.requires_trauma_facility = requiresTrauma;
    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'acknowledged',
      actor,
      actor_role: actorRole,
      note: `Hospital requirement set to: ${requiresTrauma ? 'Trauma facility required' : 'General ER acceptable'}.`,
    });
    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async assignUnit(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    requestedCapability: UnitCapability
  ): Promise<ActionResult> {
    // Re-read fresh storage synchronously right before mutation to guard against dual-operator conflict
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };
    if (inc.status === 'closed') return { ok: false, error: 'Case is already closed.' };

    const unit = state.units.find((u) => u.id === unitId);
    if (!unit) return { ok: false, error: 'Selected unit not found.' };

    if (unit.status !== 'available') {
      const msg = `${unit.name} is already ${unit.status} (${unit.active_incident_id ?? 'active case'}). Double assignment prevented.`;
      this.appendEvent(state, {
        incident_id: incidentId,
        stage: 'assignment_blocked',
        actor,
        actor_role: actorRole,
        note: msg,
        metadata: { unit_id: unitId },
      });
      this.writeAndBroadcast(state);
      return { ok: false, error: msg };
    }

    if (!unit.road_access_ok) {
      const msg = `${unit.name} has blocked road access (simulated). Choose another unit.`;
      return { ok: false, error: msg };
    }

    // Release previous unit if reassigning
    if (inc.assigned_unit_id && inc.assigned_unit_id !== unitId) {
      const prev = state.units.find((u) => u.id === inc.assigned_unit_id);
      if (prev) {
        prev.status = 'available';
        prev.active_incident_id = null;
        prev.last_updated_at = new Date().toISOString();
      }
    }

    const now = new Date().toISOString();
    unit.status = 'assigned';
    unit.active_incident_id = incidentId;
    unit.last_updated_at = now;

    inc.assigned_unit_id = unitId;
    inc.assigned_at = now;
    inc.crew_accepted_at = null;
    inc.requested_capability = requestedCapability;
    inc.status = 'unit_assigned';
    // Clear prior crew-reply escalation flag when freshly reassigned
    if (inc.escalation_reason?.includes('Crew reply overdue')) {
      inc.escalation_reason = null;
    }

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'unit_assigned',
      actor,
      actor_role: actorRole,
      note: `Assigned ${unit.name} (${unit.travel_time_min} min est., ${unit.capability}). Status: Awaiting crew reply.`,
      metadata: { unit_id: unitId, travel_time_min: unit.travel_time_min },
    });

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async crewRespond(
    incidentId: string,
    unitId: string,
    accept: boolean,
    actor: string,
    actorRole: UserRole,
    reason?: string
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    const unit = state.units.find((u) => u.id === unitId);
    if (!inc || !unit) return { ok: false, error: 'Incident or unit not found.' };
    if (inc.assigned_unit_id !== unitId) {
      return { ok: false, error: `${unit.name} is no longer assigned to ${incidentId}.` };
    }

    const now = new Date().toISOString();
    if (accept) {
      unit.status = 'en_route';
      unit.last_updated_at = now;
      inc.status = 'crew_accepted';
      inc.crew_accepted_at = now;
      this.appendEvent(state, {
        incident_id: incidentId,
        stage: 'crew_accepted',
        actor,
        actor_role: actorRole,
        note: `${unit.name} confirmed receipt and is en route (simulated).`,
      });
    } else {
      unit.status = 'available';
      unit.active_incident_id = null;
      unit.last_updated_at = now;
      inc.assigned_unit_id = null;
      inc.assigned_at = null;
      inc.crew_accepted_at = null;
      inc.status = 'acknowledged';
      this.appendEvent(state, {
        incident_id: incidentId,
        stage: 'crew_declined',
        actor,
        actor_role: actorRole,
        note: `${unit.name} declined assignment and returned case for reassignment. Reason: ${reason?.trim() || 'No reason provided'}.`,
        metadata: { declined_unit_id: unitId },
      });
    }

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async markOnScene(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    const unit = state.units.find((u) => u.id === unitId);
    if (!inc || !unit) return { ok: false, error: 'Incident or unit not found.' };

    const now = new Date().toISOString();
    unit.status = 'on_scene';
    unit.last_updated_at = now;
    inc.status = 'on_scene';
    inc.on_scene_at = now;
    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'on_scene',
      actor,
      actor_role: actorRole,
      note: `${unit.name} marked On Scene. Reviewing destination options (simulated).`,
    });
    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async sendHospitalNotice(
    incidentId: string,
    hospitalId: string,
    etaMinutes: number,
    requestedResources: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    const hospital = state.hospitals.find((h) => h.id === hospitalId);
    if (!inc || !hospital) return { ok: false, error: 'Incident or hospital not found.' };

    const now = new Date().toISOString();
    const noticeId = generateId('NTC');
    state.hospitalNotices = [
      {
        id: noticeId,
        incident_id: incidentId,
        hospital_id: hospitalId,
        sent_by: actor,
        eta_minutes: etaMinutes,
        requested_resources: requestedResources,
        status: 'sent',
        sent_at: now,
        responded_at: null,
        response_note: null,
      },
      ...state.hospitalNotices,
    ];

    inc.selected_hospital_id = hospitalId;
    inc.hospital_notified_at = now;
    inc.hospital_confirmed_at = null;
    inc.status = 'hospital_notified';

    if (inc.assigned_unit_id) {
      const unit = state.units.find((u) => u.id === inc.assigned_unit_id);
      if (unit) {
        unit.status = 'transporting';
        unit.last_updated_at = now;
      }
    }

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'hospital_notified',
      actor,
      actor_role: actorRole,
      note: `Advance notice sent to ${hospital.name} (ETA ${etaMinutes} min · ${requestedResources}). Awaiting hospital confirmation (sent ≠ accepted).`,
      metadata: { notice_id: noticeId, hospital_id: hospitalId },
    });

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async respondHospitalNotice(
    noticeId: string,
    status: 'confirmed' | 'declined',
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    const state = readState();
    const notice = state.hospitalNotices.find((n) => n.id === noticeId);
    if (!notice) return { ok: false, error: 'Hospital notice not found.' };

    const inc = state.incidents.find((i) => i.id === notice.incident_id);
    const hospital = state.hospitals.find((h) => h.id === notice.hospital_id);
    const now = new Date().toISOString();

    notice.status = status;
    notice.responded_at = now;
    notice.response_note = note?.trim() || (status === 'confirmed' ? 'Receipt confirmed (simulated).' : 'Unable to accept (simulated).');

    if (inc && hospital) {
      if (status === 'confirmed') {
        inc.hospital_confirmed_at = now;
        this.appendEvent(state, {
          incident_id: inc.id,
          stage: 'hospital_confirmed',
          actor,
          actor_role: actorRole,
          note: `${hospital.name} confirmed receipt of advance notice. Note: ${notice.response_note}`,
        });
      } else {
        inc.hospital_confirmed_at = null;
        this.appendEvent(state, {
          incident_id: inc.id,
          stage: 'hospital_declined',
          actor,
          actor_role: actorRole,
          note: `${hospital.name} declined advance notice. Review alternative destination. Note: ${notice.response_note}`,
        });
      }
    }

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async markHandoffComplete(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    const unit = state.units.find((u) => u.id === unitId);
    if (!inc || !unit) return { ok: false, error: 'Incident or unit not found.' };

    const now = new Date().toISOString();
    inc.handoff_at = now;
    inc.status = 'handoff_complete';
    unit.status = 'available';
    unit.active_incident_id = null;
    unit.last_updated_at = now;

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'handoff_complete',
      actor,
      actor_role: actorRole,
      note: `${unit.name} recorded hospital arrival & handoff. ${note?.trim() || 'Ready for operator closure.'}`,
    });

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async closeIncident(
    incidentId: string,
    reason: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const state = readState();
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return { ok: false, error: 'Incident not found.' };
    if (!reason.trim()) return { ok: false, error: 'Closure reason is required.' };

    const now = new Date().toISOString();
    inc.status = 'closed';
    inc.closed_at = now;
    inc.close_reason = reason.trim();

    if (inc.assigned_unit_id) {
      const unit = state.units.find((u) => u.id === inc.assigned_unit_id);
      if (unit && unit.active_incident_id === incidentId) {
        unit.status = 'available';
        unit.active_incident_id = null;
        unit.last_updated_at = now;
      }
    }

    this.appendEvent(state, {
      incident_id: incidentId,
      stage: 'closed',
      actor,
      actor_role: actorRole,
      note: `Case closed by ${actor}. Reason: ${reason.trim()}`,
    });

    this.writeAndBroadcast(state);
    return { ok: true, incident: inc };
  }

  async updateHospitalStatus(
    hospitalId: string,
    status: HospitalStatus,
    capacityNote?: string,
    forceStaleMinutesAgo?: number
  ): Promise<void> {
    const state = readState();
    const hospital = state.hospitals.find((h) => h.id === hospitalId);
    if (!hospital) return;
    hospital.status = status;
    if (capacityNote !== undefined) {
      hospital.capacity_note = capacityNote;
    }
    const ts =
      forceStaleMinutesAgo !== undefined
        ? new Date(Date.now() - forceStaleMinutesAgo * 60_000).toISOString()
        : new Date().toISOString();
    hospital.last_updated_at = ts;
    this.writeAndBroadcast(state);
  }

  async toggleUnitRoadAccess(unitId: string): Promise<void> {
    const state = readState();
    const unit = state.units.find((u) => u.id === unitId);
    if (!unit) return;
    unit.road_access_ok = !unit.road_access_ok;
    unit.last_updated_at = new Date().toISOString();
    this.writeAndBroadcast(state);
  }

  async resetDemoData(): Promise<void> {
    this.writeAndBroadcast(emptySnapshot());
  }
}
