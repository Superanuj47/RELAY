import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  createSeedHospitals,
  createSeedUnits,
  FICTIONAL_DRIVER_PROFILE,
} from '../../data/seed';
import { distanceMeters, generateId } from '../distance';
import {
  ActionResult,
  Hospital,
  HospitalNotice,
  HospitalStatus,
  Incident,
  IncidentEvent,
  RelayStateSnapshot,
  ReplayLogEntry,
  ReplayOutcome,
  Unit,
  UnitCapability,
  UserRole,
} from '../../types/relay';
import { CreateIncidentPayload, RelayRepository } from './types';

export class SupabaseRelayRepository implements RelayRepository {
  public readonly mode = 'supabase' as const;
  public readonly modeLabel = 'Supabase Realtime';
  private client: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey);
  }

  async loadSnapshot(): Promise<RelayStateSnapshot> {
    const [incidentsRes, eventsRes, unitsRes, hospitalsRes, noticesRes, replaysRes] = await Promise.all([
      this.client.from('incidents').select('*').order('received_at', { ascending: false }),
      this.client.from('incident_events').select('*').order('created_at', { ascending: true }),
      this.client.from('units').select('*').order('travel_time_min', { ascending: true }),
      this.client.from('hospitals').select('*').order('distance_km', { ascending: true }),
      this.client.from('hospital_notices').select('*').order('sent_at', { ascending: false }),
      this.client.from('replay_logs').select('*').order('created_at', { ascending: false }),
    ]);

    return {
      incidents: (incidentsRes.data ?? []) as Incident[],
      events: (eventsRes.data ?? []) as IncidentEvent[],
      units: (unitsRes.data ?? []) as Unit[],
      hospitals: (hospitalsRes.data ?? []) as Hospital[],
      hospitalNotices: (noticesRes.data ?? []) as HospitalNotice[],
      replayLogs: (replaysRes.data ?? []) as ReplayLogEntry[],
    };
  }

  subscribe(listener: (snapshot: RelayStateSnapshot) => void): () => void {
    const refresh = () => {
      void this.loadSnapshot().then(listener);
    };
    const channel = this.client
      .channel('relay-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incident_events' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'units' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hospitals' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hospital_notices' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'replay_logs' }, refresh)
      .subscribe();

    return () => {
      void this.client.removeChannel(channel);
    };
  }

  async createIncident(payload: CreateIncidentPayload): Promise<ActionResult> {
    const { data: existing } = await this.client
      .from('incidents')
      .select('*')
      .eq('event_id', payload.event_id)
      .maybeSingle();

    if (existing) {
      return { ok: true, incident: existing as Incident, duplicateExisting: true };
    }

    const { data: openIncidents } = await this.client
      .from('incidents')
      .select('id, lat, lng, received_at, status')
      .neq('status', 'closed');

    let duplicateOfId: string | null = null;
    if (payload.sensor_input.lat !== null && payload.sensor_input.lng !== null && openIncidents) {
      const nowMs = Date.now();
      const found = openIncidents.find((inc) => {
        if (inc.lat === null || inc.lng === null) return false;
        const ageMs = nowMs - new Date(inc.received_at).getTime();
        if (ageMs > 20 * 60_000) return false;
        return distanceMeters(inc.lat, inc.lng, payload.sensor_input.lat!, payload.sensor_input.lng!) <= 600;
      });
      if (found) duplicateOfId = found.id;
    }

    const id = generateId('RLY');
    const row = {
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
      lat: payload.sensor_input.lat,
      lng: payload.sensor_input.lng,
      gps_accuracy_m: payload.sensor_input.gps_accuracy_m,
      gps_last_fix_at: payload.sensor_input.gps_last_fix_at,
      location_corrected_manually: false,
      event_time: payload.sensor_input.time || new Date().toISOString(),
      requested_capability: payload.requested_capability ?? 'ALS',
      requires_trauma_facility: payload.requires_trauma_facility ?? true,
      duplicate_of_id: duplicateOfId,
      emergency_contact_name: FICTIONAL_DRIVER_PROFILE.emergencyContactName,
      emergency_contact_phone: FICTIONAL_DRIVER_PROFILE.emergencyContactPhone,
      voluntary_medical_note: FICTIONAL_DRIVER_PROFILE.voluntaryMedicalNote,
      qr_profile_ref: FICTIONAL_DRIVER_PROFILE.qrProfileRef,
      sensor_input: payload.sensor_input,
      checks_evaluation: payload.checks_evaluation,
    };

    const { data, error } = await this.client.from('incidents').insert(row).select('*').single();
    if (error) {
      return { ok: false, error: error.message };
    }

    await this.client.from('incident_events').insert({
      incident_id: id,
      stage: 'alert_received',
      actor: 'Supabase Server',
      actor_role: 'system',
      note: duplicateOfId
        ? `Case accepted. Possible duplicate near ${duplicateOfId} flagged.`
        : `Case accepted by desk system. Reason: ${payload.alert_reason}.`,
      metadata: { event_id: payload.event_id, duplicate_of: duplicateOfId },
    });

    await this.logReplay(payload.event_id, payload.scenario_id ?? payload.source, payload.replay_outcome, id);
    return { ok: true, incident: data as Incident };
  }

  async logReplay(
    event_id: string,
    scenario_id: string,
    outcome: ReplayOutcome,
    incident_id: string | null = null
  ): Promise<void> {
    await this.client
      .from('replay_logs')
      .upsert({ event_id, scenario_id, outcome, incident_id }, { onConflict: 'event_id', ignoreDuplicates: true });
  }

  async acknowledgeIncident(incidentId: string, actor: string, actorRole: UserRole): Promise<ActionResult> {
    const now = new Date().toISOString();
    const { data, error } = await this.client
      .from('incidents')
      .update({ acknowledged_at: now, acknowledged_by: actor, status: 'acknowledged' })
      .eq('id', incidentId)
      .is('acknowledged_at', null)
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    if (data) {
      await this.client.from('incident_events').insert({
        incident_id: incidentId,
        stage: 'acknowledged',
        actor,
        actor_role: actorRole,
        note: `${actor} accepted review of case ${incidentId}.`,
      });
    }
    return { ok: true, incident: (data as Incident) ?? undefined };
  }

  async logCallbackAttempt(
    incidentId: string,
    actor: string,
    actorRole: UserRole,
    outcomeNote: string
  ): Promise<ActionResult> {
    const { error } = await this.client
      .from('incidents')
      .update({ callback_attempted: true })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'callback_logged',
      actor,
      actor_role: actorRole,
      note: `Simulated callback logged: ${outcomeNote}`,
    });
    return { ok: true };
  }

  async correctLocation(
    incidentId: string,
    lat: number,
    lng: number,
    corridorLabel: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const { error } = await this.client
      .from('incidents')
      .update({ lat, lng, corridor_label: corridorLabel, location_corrected_manually: true })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'location_corrected',
      actor,
      actor_role: actorRole,
      note: `Manual location correction: ${corridorLabel} (${lat.toFixed(4)}, ${lng.toFixed(4)}).`,
    });
    return { ok: true };
  }

  async escalateIncident(incidentId: string, reason: string, actor = 'Escalation Monitor'): Promise<ActionResult> {
    const { error } = await this.client
      .from('incidents')
      .update({
        escalated_to_operator_2: true,
        escalated_at: new Date().toISOString(),
        escalation_reason: reason,
      })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'escalated',
      actor,
      actor_role: 'system',
      note: `Escalated to Operator 2 (same case ID ${incidentId}): ${reason}`,
    });
    return { ok: true };
  }

  async setTraumaRequirement(
    incidentId: string,
    requiresTrauma: boolean,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const { error } = await this.client
      .from('incidents')
      .update({ requires_trauma_facility: requiresTrauma })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'acknowledged',
      actor,
      actor_role: actorRole,
      note: `Hospital requirement set to: ${requiresTrauma ? 'Trauma facility required' : 'General ER acceptable'}.`,
    });
    return { ok: true };
  }

  async assignUnit(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    requestedCapability: UnitCapability
  ): Promise<ActionResult> {
    const { data, error } = await this.client.rpc('assign_unit_atomic', {
      p_incident_id: incidentId,
      p_unit_id: unitId,
      p_actor: actor,
      p_actor_role: actorRole,
      p_requested_capability: requestedCapability,
    });
    if (error) return { ok: false, error: error.message };
    const result = data as { ok: boolean; error?: string };
    return result.ok ? { ok: true } : { ok: false, error: result.error ?? 'Unit assignment rejected.' };
  }

  async crewRespond(
    incidentId: string,
    unitId: string,
    accept: boolean,
    actor: string,
    _actorRole: UserRole,
    reason?: string
  ): Promise<ActionResult> {
    const { data, error } = await this.client.rpc('crew_respond_atomic', {
      p_incident_id: incidentId,
      p_unit_id: unitId,
      p_accept: accept,
      p_actor: actor,
      p_reason: reason ?? null,
    });
    if (error) return { ok: false, error: error.message };
    const res = data as { ok: boolean; error?: string };
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  async markOnScene(incidentId: string, unitId: string, actor: string, actorRole: UserRole): Promise<ActionResult> {
    const now = new Date().toISOString();
    await this.client.from('units').update({ status: 'on_scene', last_updated_at: now }).eq('id', unitId);
    const { error } = await this.client
      .from('incidents')
      .update({ status: 'on_scene', on_scene_at: now })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'on_scene',
      actor,
      actor_role: actorRole,
      note: `${unitId} marked On Scene.`,
    });
    return { ok: true };
  }

  async sendHospitalNotice(
    incidentId: string,
    hospitalId: string,
    etaMinutes: number,
    requestedResources: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult> {
    const now = new Date().toISOString();
    const { data: notice, error } = await this.client
      .from('hospital_notices')
      .insert({
        incident_id: incidentId,
        hospital_id: hospitalId,
        sent_by: actor,
        eta_minutes: etaMinutes,
        requested_resources: requestedResources,
        status: 'sent',
      })
      .select('*')
      .single();

    if (error) return { ok: false, error: error.message };
    await this.client
      .from('incidents')
      .update({
        selected_hospital_id: hospitalId,
        hospital_notified_at: now,
        hospital_confirmed_at: null,
        status: 'hospital_notified',
      })
      .eq('id', incidentId);

    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'hospital_notified',
      actor,
      actor_role: actorRole,
      note: `Advance notice sent to ${hospitalId} (ETA ${etaMinutes} min · ${requestedResources}). Awaiting confirmation.`,
      metadata: { notice_id: notice.id, hospital_id: hospitalId },
    });
    return { ok: true };
  }

  async respondHospitalNotice(
    noticeId: string,
    status: 'confirmed' | 'declined',
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    const now = new Date().toISOString();
    const { data: notice, error } = await this.client
      .from('hospital_notices')
      .update({
        status,
        responded_at: now,
        response_note: note?.trim() || (status === 'confirmed' ? 'Confirmed receipt.' : 'Declined.'),
      })
      .eq('id', noticeId)
      .select('*')
      .single();

    if (error) return { ok: false, error: error.message };
    await this.client
      .from('incidents')
      .update({ hospital_confirmed_at: status === 'confirmed' ? now : null })
      .eq('id', notice.incident_id);

    await this.client.from('incident_events').insert({
      incident_id: notice.incident_id,
      stage: status === 'confirmed' ? 'hospital_confirmed' : 'hospital_declined',
      actor,
      actor_role: actorRole,
      note: `Hospital ${status} advance notice. ${note ?? ''}`,
    });
    return { ok: true };
  }

  async markHandoffComplete(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult> {
    const now = new Date().toISOString();
    await this.client
      .from('units')
      .update({ status: 'available', active_incident_id: null, last_updated_at: now })
      .eq('id', unitId);
    const { error } = await this.client
      .from('incidents')
      .update({ status: 'handoff_complete', handoff_at: now })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'handoff_complete',
      actor,
      actor_role: actorRole,
      note: `Hospital arrival and handoff logged. ${note ?? ''}`,
    });
    return { ok: true };
  }

  async closeIncident(incidentId: string, reason: string, actor: string, actorRole: UserRole): Promise<ActionResult> {
    const now = new Date().toISOString();
    const { data: inc } = await this.client.from('incidents').select('assigned_unit_id').eq('id', incidentId).single();
    if (inc?.assigned_unit_id) {
      await this.client
        .from('units')
        .update({ status: 'available', active_incident_id: null, last_updated_at: now })
        .eq('id', inc.assigned_unit_id);
    }
    const { error } = await this.client
      .from('incidents')
      .update({ status: 'closed', closed_at: now, close_reason: reason })
      .eq('id', incidentId);
    if (error) return { ok: false, error: error.message };
    await this.client.from('incident_events').insert({
      incident_id: incidentId,
      stage: 'closed',
      actor,
      actor_role: actorRole,
      note: `Case closed by ${actor}. Reason: ${reason}`,
    });
    return { ok: true };
  }

  async updateHospitalStatus(
    hospitalId: string,
    status: HospitalStatus,
    capacityNote?: string,
    forceStaleMinutesAgo?: number
  ): Promise<void> {
    const last_updated_at =
      forceStaleMinutesAgo !== undefined
        ? new Date(Date.now() - forceStaleMinutesAgo * 60_000).toISOString()
        : new Date().toISOString();
    const update: Record<string, string> = { status, last_updated_at };
    if (capacityNote !== undefined) update.capacity_note = capacityNote;
    await this.client.from('hospitals').update(update).eq('id', hospitalId);
  }

  async toggleUnitRoadAccess(unitId: string): Promise<void> {
    const { data } = await this.client.from('units').select('road_access_ok').eq('id', unitId).single();
    if (!data) return;
    await this.client
      .from('units')
      .update({ road_access_ok: !data.road_access_ok, last_updated_at: new Date().toISOString() })
      .eq('id', unitId);
  }

  async resetDemoData(): Promise<void> {
    await this.client.from('hospital_notices').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await this.client.from('incident_events').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await this.client.from('replay_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await this.client.from('incidents').delete().neq('id', '__none__');
    for (const u of createSeedUnits()) {
      await this.client.from('units').upsert(u);
    }
    for (const h of createSeedHospitals()) {
      await this.client.from('hospitals').upsert(h);
    }
  }
}
