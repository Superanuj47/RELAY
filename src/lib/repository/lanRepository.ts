import {
  ActionResult,
  HospitalStatus,
  RelayStateSnapshot,
  ReplayOutcome,
  UnitCapability,
  UserRole,
} from '../../types/relay';
import { CreateIncidentPayload, RelayRepository } from './types';

async function postAction(type: string, payload: Record<string, unknown> = {}): Promise<ActionResult> {
  try {
    const res = await fetch('/api/relay/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload }),
    });
    const data = (await res.json()) as ActionResult;
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'LAN sync request failed.' };
  }
}

/**
 * Connects phone & laptop directly over local Wi-Fi through the Vite dev server
 * using Server-Sent Events (SSE) for instant updates with zero refresh.
 */
export class LanRelayRepository implements RelayRepository {
  public readonly mode = 'lan' as const;
  public readonly modeLabel = 'LAN Live Sync';

  async loadSnapshot(): Promise<RelayStateSnapshot> {
    const res = await fetch('/api/relay/snapshot', { cache: 'no-store' });
    if (!res.ok) throw new Error('LAN snapshot unavailable');
    return (await res.json()) as RelayStateSnapshot;
  }

  subscribe(listener: (snapshot: RelayStateSnapshot) => void): () => void {
    const source = new EventSource('/api/relay/stream');
    source.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data) as RelayStateSnapshot;
        listener(snapshot);
      } catch {
        // ignore malformed chunk
      }
    };
    return () => {
      source.close();
    };
  }

  createIncident(payload: CreateIncidentPayload): Promise<ActionResult> {
    return postAction('createIncident', payload as unknown as Record<string, unknown>);
  }

  async logReplay(
    event_id: string,
    scenario_id: string,
    outcome: ReplayOutcome,
    incident_id: string | null = null
  ): Promise<void> {
    await postAction('logReplay', { event_id, scenario_id, outcome, incident_id });
  }

  acknowledgeIncident(incidentId: string, actor: string, actorRole: UserRole): Promise<ActionResult> {
    return postAction('acknowledgeIncident', { incidentId, actor, actorRole });
  }

  logCallbackAttempt(
    incidentId: string,
    actor: string,
    actorRole: UserRole,
    outcomeNote: string
  ): Promise<ActionResult> {
    return postAction('logCallbackAttempt', { incidentId, actor, actorRole, outcomeNote });
  }

  correctLocation(
    incidentId: string,
    lat: number,
    lng: number,
    corridorLabel: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    return postAction('correctLocation', { incidentId, lat, lng, corridorLabel, actor, actorRole });
  }

  escalateIncident(incidentId: string, reason: string, actor = 'Escalation Monitor'): Promise<ActionResult> {
    return postAction('escalateIncident', { incidentId, reason, actor });
  }

  setTraumaRequirement(
    incidentId: string,
    requiresTrauma: boolean,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    return postAction('setTraumaRequirement', { incidentId, requiresTrauma, actor, actorRole });
  }

  assignUnit(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    requestedCapability: UnitCapability
  ): Promise<ActionResult> {
    return postAction('assignUnit', { incidentId, unitId, actor, actorRole, requestedCapability });
  }

  crewRespond(
    incidentId: string,
    unitId: string,
    accept: boolean,
    actor: string,
    actorRole: UserRole,
    reason?: string
  ): Promise<ActionResult> {
    return postAction('crewRespond', { incidentId, unitId, accept, actor, actorRole, reason });
  }

  markOnScene(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    return postAction('markOnScene', { incidentId, unitId, actor, actorRole });
  }

  sendHospitalNotice(
    incidentId: string,
    hospitalId: string,
    etaMinutes: number,
    requestedResources: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    return postAction('sendHospitalNotice', {
      incidentId,
      hospitalId,
      etaMinutes,
      requestedResources,
      actor,
      actorRole,
    });
  }

  respondHospitalNotice(
    noticeId: string,
    status: 'confirmed' | 'declined',
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    return postAction('respondHospitalNotice', { noticeId, status, actor, actorRole, note });
  }

  markHandoffComplete(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    return postAction('markHandoffComplete', { incidentId, unitId, actor, actorRole, note });
  }

  closeIncident(
    incidentId: string,
    reason: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    return postAction('closeIncident', { incidentId, reason, actor, actorRole });
  }

  async updateHospitalStatus(
    hospitalId: string,
    status: HospitalStatus,
    capacityNote?: string,
    forceStaleMinutesAgo?: number
  ): Promise<void> {
    await postAction('updateHospitalStatus', {
      hospitalId,
      status,
      capacityNote,
      forceStaleMinutesAgo,
    });
  }

  async toggleUnitRoadAccess(unitId: string): Promise<void> {
    await postAction('toggleUnitRoadAccess', { unitId });
  }

  async anchorNearLocation(lat: number, lng: number, force = false): Promise<void> {
    await postAction('anchorNearLocation', { lat, lng, force });
  }

  async resetDemoData(): Promise<void> {
    await postAction('resetDemoData');
  }
}
