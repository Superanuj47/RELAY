import {
  ActionResult,
  DetectionEvaluation,
  HospitalStatus,
  InputSource,
  RelayStateSnapshot,
  ReplayOutcome,
  SensorEventInput,
  UnitCapability,
  UserRole,
} from '../../types/relay';

export interface CreateIncidentPayload {
  event_id: string;
  source: InputSource;
  scenario_id: string | null;
  alert_reason: string;
  corridor_label: string;
  direction_of_travel: string;
  sensor_input: SensorEventInput;
  checks_evaluation: DetectionEvaluation;
  replay_outcome: ReplayOutcome;
  requires_trauma_facility?: boolean;
  requested_capability?: UnitCapability;
}

export interface RelayRepository {
  mode: 'local' | 'supabase' | 'lan';
  modeLabel: string;
  loadSnapshot(): Promise<RelayStateSnapshot>;
  subscribe(listener: (snapshot: RelayStateSnapshot) => void): () => void;

  createIncident(payload: CreateIncidentPayload): Promise<ActionResult>;
  logReplay(event_id: string, scenario_id: string, outcome: ReplayOutcome, incident_id?: string | null): Promise<void>;
  acknowledgeIncident(incidentId: string, actor: string, actorRole: UserRole): Promise<ActionResult>;
  logCallbackAttempt(incidentId: string, actor: string, actorRole: UserRole, outcomeNote: string): Promise<ActionResult>;
  correctLocation(
    incidentId: string,
    lat: number,
    lng: number,
    corridorLabel: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult>;
  escalateIncident(incidentId: string, reason: string, actor?: string): Promise<ActionResult>;
  setTraumaRequirement(incidentId: string, requiresTrauma: boolean, actor: string, actorRole: UserRole): Promise<ActionResult>;

  assignUnit(
    incidentId: string,
    unitId: string,
    actor: string,
    actorRole: UserRole,
    requestedCapability: UnitCapability
  ): Promise<ActionResult>;
  crewRespond(
    incidentId: string,
    unitId: string,
    accept: boolean,
    actor: string,
    actorRole: UserRole,
    reason?: string
  ): Promise<ActionResult>;
  markOnScene(incidentId: string, unitId: string, actor: string, actorRole: UserRole): Promise<ActionResult>;
  sendHospitalNotice(
    incidentId: string,
    hospitalId: string,
    etaMinutes: number,
    requestedResources: string,
    actor: string,
    actorRole: UserRole
  ): Promise<ActionResult>;
  respondHospitalNotice(
    noticeId: string,
    status: 'confirmed' | 'declined',
    actor: string,
    actorRole: UserRole,
    note?: string
  ): Promise<ActionResult>;
  markHandoffComplete(incidentId: string, unitId: string, actor: string, actorRole: UserRole, note?: string): Promise<ActionResult>;
  closeIncident(incidentId: string, reason: string, actor: string, actorRole: UserRole): Promise<ActionResult>;

  updateHospitalStatus(
    hospitalId: string,
    status: HospitalStatus,
    capacityNote?: string,
    forceStaleMinutesAgo?: number
  ): Promise<void>;
  toggleUnitRoadAccess(unitId: string): Promise<void>;
  resetDemoData(): Promise<void>;
}
