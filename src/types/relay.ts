export type InputSource = 'simulator' | 'phone_sensor' | 'manual_sos' | 'vehicle_device';

export type IncidentStatus =
  | 'alert_received'
  | 'acknowledged'
  | 'unit_assigned'
  | 'crew_accepted'
  | 'on_scene'
  | 'hospital_notified'
  | 'handoff_complete'
  | 'closed';

export type EventStage =
  | 'alert_received'
  | 'acknowledged'
  | 'callback_logged'
  | 'location_corrected'
  | 'escalated'
  | 'unit_assigned'
  | 'assignment_blocked'
  | 'crew_accepted'
  | 'crew_declined'
  | 'on_scene'
  | 'hospital_notified'
  | 'hospital_confirmed'
  | 'hospital_declined'
  | 'handoff_complete'
  | 'closed';

export type UnitCapability = 'ALS' | 'BLS' | 'Trauma Support';
export type UnitStatus = 'available' | 'assigned' | 'en_route' | 'on_scene' | 'transporting' | 'offline';
export type HospitalStatus = 'available' | 'unavailable';

export type UserRole =
  | 'driver'
  | 'operator_1'
  | 'operator_2'
  | 'crew_b'
  | 'crew_c'
  | 'hospital_a'
  | 'hospital_b'
  | 'hospital_c'
  | 'public_viewer';

/**
 * Unified input contract shared across:
 * - Saved simulator replays
 * - Phone browser / React Native sensors
 * - Future vehicle telematics device
 */
export interface SensorEventInput {
  event_id: string;
  time: string; // ISO string
  source: InputSource;
  /** Peak acceleration magnitude in g. Null means sensor data missing (unknown). */
  acceleration_g: number | null;
  /** Peak rotation rate in deg/s. Null means unknown. */
  rotation_dps: number | null;
  /** Speed before event window in km/h. Null means unknown (NEVER treated as 0). */
  speed_before_kmh: number | null;
  /** Speed after event window in km/h. Null means unknown (NEVER treated as 0). */
  speed_after_kmh: number | null;
  /** Sustained stop duration in seconds. Null means unknown. */
  stop_duration_s: number | null;
  /** GPS horizontal accuracy in meters. Null means no GPS fix. */
  gps_accuracy_m: number | null;
  /** Coordinates in WGS84. Null means location missing ("Unknown"). */
  lat: number | null;
  lng: number | null;
  gps_last_fix_at: string | null;
  direction_of_travel: string | null;
}

export interface SignalCheckResult {
  id: 'jolt' | 'rotation' | 'speed_drop' | 'sustained_stop' | 'gps_fix';
  label: string;
  status: 'pass' | 'fail' | 'unknown';
  reading: string;
  detail: string;
  requiredForAutoPrompt: boolean;
}

export interface DetectionEvaluation {
  outcome: 'auto_prompt' | 'keep_monitoring' | 'no_prompt' | 'possible_miss' | 'manual_sos';
  headline: string;
  reason: string;
  shouldPromptSafetyCheck: boolean;
  isPossibleMiss: boolean;
  checks: SignalCheckResult[];
}

export interface ScenarioDefinition {
  id: 'pothole' | 'hard_braking' | 'possible_crash' | 'weak_impact';
  title: string;
  joltLabel: 'Strong' | 'Small';
  speedSummary: string;
  expectedDemoResult: string;
  description: string;
  corridorLabel: string;
  directionOfTravel: string;
  sensorTemplate: Omit<SensorEventInput, 'event_id' | 'time'>;
}

export interface Unit {
  id: string;
  name: string;
  capability: UnitCapability;
  status: UnitStatus;
  travel_time_min: number;
  road_access_ok: boolean;
  active_incident_id: string | null;
  lat: number;
  lng: number;
  data_source: string;
  last_updated_at: string;
}

export interface Hospital {
  id: string;
  name: string;
  distance_km: number;
  is_trauma_facility: boolean;
  status: HospitalStatus;
  capacity_note: string;
  lat: number;
  lng: number;
  data_source: string;
  last_updated_at: string;
}

export interface HospitalNotice {
  id: string;
  incident_id: string;
  hospital_id: string;
  sent_by: string;
  eta_minutes: number;
  requested_resources: string;
  status: 'sent' | 'confirmed' | 'declined';
  sent_at: string;
  responded_at: string | null;
  response_note: string | null;
}

export interface Incident {
  id: string;
  event_id: string;
  source: InputSource;
  scenario_id: string | null;
  alert_reason: string;
  status: IncidentStatus;
  driver_alias: string;
  vehicle_description: string;
  corridor_label: string;
  direction_of_travel: string;
  lat: number | null;
  lng: number | null;
  gps_accuracy_m: number | null;
  gps_last_fix_at: string | null;
  location_corrected_manually: boolean;
  event_time: string;
  received_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  callback_attempted: boolean;
  assigned_unit_id: string | null;
  assigned_at: string | null;
  crew_accepted_at: string | null;
  on_scene_at: string | null;
  selected_hospital_id: string | null;
  hospital_notified_at: string | null;
  hospital_confirmed_at: string | null;
  handoff_at: string | null;
  closed_at: string | null;
  close_reason: string | null;
  requested_capability: UnitCapability;
  requires_trauma_facility: boolean;
  escalated_to_operator_2: boolean;
  escalated_at: string | null;
  escalation_reason: string | null;
  duplicate_of_id: string | null;
  // Restricted fields (only visible to authorised roles; never shown on shared map)
  emergency_contact_name: string;
  emergency_contact_phone: string;
  voluntary_medical_note: string;
  qr_profile_ref: string;
  // Unified payload + rule breakdown
  sensor_input: SensorEventInput;
  checks_evaluation: DetectionEvaluation;
}

export interface IncidentEvent {
  id: string;
  incident_id: string;
  stage: EventStage;
  actor: string;
  actor_role: UserRole | 'system';
  note: string;
  metadata?: Record<string, string | number | boolean | null>;
  created_at: string;
}

export type ReplayOutcome =
  | 'cancelled_safe'
  | 'monitoring'
  | 'no_prompt'
  | 'possible_miss'
  | 'case_opened_help'
  | 'case_opened_no_response'
  | 'manual_sos';

export interface ReplayLogEntry {
  id: string;
  event_id: string;
  scenario_id: string;
  outcome: ReplayOutcome;
  incident_id: string | null;
  created_at: string;
}

export interface QueuedOfflineEvent {
  event_id: string;
  queued_at: string;
  reason: string;
  source: InputSource;
  scenario_id: string | null;
  corridor_label: string;
  direction_of_travel: string;
  sensor_input: SensorEventInput;
  evaluation: DetectionEvaluation;
  replay_outcome: ReplayOutcome;
  attempts: number;
}

export interface AmbulanceRecommendation {
  unit: Unit;
  eligible: boolean;
  rank: number | null;
  badge: 'Suggested first' | 'Backup' | 'Excluded';
  reason: string;
}

export interface HospitalRecommendation {
  hospital: Hospital;
  matchesRequirements: boolean;
  isStale: boolean;
  badge: 'Recommended match' | 'Verify status' | 'Not eligible';
  reason: string;
}

export interface RelayStateSnapshot {
  incidents: Incident[];
  events: IncidentEvent[];
  units: Unit[];
  hospitals: Hospital[];
  hospitalNotices: HospitalNotice[];
  replayLogs: ReplayLogEntry[];
}

export interface RelayConfig {
  overdueDeskSeconds: number;
  overdueCrewSeconds: number;
  hospitalStaleMinutes: number;
}

export interface RoleDescriptor {
  id: UserRole;
  label: string;
  shortLabel: string;
  canViewSensitive: boolean;
  canOperateControlRoom: boolean;
  crewUnitId?: string;
  hospitalId?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  incident?: Incident;
  duplicateExisting?: boolean;
}
