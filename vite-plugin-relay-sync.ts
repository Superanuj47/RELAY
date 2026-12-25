import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

interface JsonRecord {
  [key: string]: unknown;
}

const DATA_DIR = path.resolve(process.cwd(), '.relay-data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const tail = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${tail}${rand}`;
}

function seedUnits(centerLat = 12.9716, centerLng = 77.5960) {
  const now = new Date().toISOString();
  return [
    {
      id: 'unit-a',
      name: 'Unit A',
      capability: 'ALS',
      status: 'assigned',
      travel_time_min: 5,
      road_access_ok: true,
      active_incident_id: 'DEMO-PRIOR-01',
      lat: centerLat + 0.0068,
      lng: centerLng - 0.0058,
      data_source: 'Simulated CAD Feed',
      last_updated_at: now,
    },
    {
      id: 'unit-b',
      name: 'Unit B',
      capability: 'ALS',
      status: 'available',
      travel_time_min: 8,
      road_access_ok: true,
      active_incident_id: null,
      lat: centerLat - 0.0034,
      lng: centerLng + 0.0078,
      data_source: 'Simulated CAD Feed',
      last_updated_at: now,
    },
    {
      id: 'unit-c',
      name: 'Unit C',
      capability: 'ALS',
      status: 'available',
      travel_time_min: 12,
      road_access_ok: true,
      active_incident_id: null,
      lat: centerLat - 0.0151,
      lng: centerLng - 0.0148,
      data_source: 'Simulated CAD Feed',
      last_updated_at: now,
    },
  ];
}

function seedHospitals(centerLat = 12.9716, centerLng = 77.5960) {
  const now = new Date().toISOString();
  return [
    {
      id: 'hosp-a',
      name: 'Hospital A',
      distance_km: 2,
      is_trauma_facility: false,
      status: 'available',
      capacity_note: 'General ER only (simulated)',
      lat: centerLat + 0.0040,
      lng: centerLng + 0.0050,
      data_source: 'Simulated Hospital Directory',
      last_updated_at: now,
    },
    {
      id: 'hosp-b',
      name: 'Hospital B',
      distance_km: 5,
      is_trauma_facility: true,
      status: 'available',
      capacity_note: 'Trauma bay available (simulated)',
      lat: centerLat + 0.0174,
      lng: centerLng + 0.0225,
      data_source: 'Simulated Hospital Directory',
      last_updated_at: now,
    },
    {
      id: 'hosp-c',
      name: 'Hospital C',
      distance_km: 3,
      is_trauma_facility: true,
      status: 'unavailable',
      capacity_note: 'Trauma bay on diversion (simulated)',
      lat: centerLat - 0.0104,
      lng: centerLng - 0.0040,
      data_source: 'Simulated Hospital Directory',
      last_updated_at: now,
    },
  ];
}

function emptyState() {
  return {
    incidents: [] as JsonRecord[],
    events: [] as JsonRecord[],
    units: seedUnits(),
    hospitals: seedHospitals(),
    hospitalNotices: [] as JsonRecord[],
    replayLogs: [] as JsonRecord[],
    anchoredToRealGps: false,
  };
}

function loadStateFromDisk() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const initial = emptyState();
      fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as ReturnType<typeof emptyState>;
    return {
      incidents: parsed.incidents ?? [],
      events: parsed.events ?? [],
      units: parsed.units?.length ? parsed.units : seedUnits(),
      hospitals: parsed.hospitals?.length ? parsed.hospitals : seedHospitals(),
      hospitalNotices: parsed.hospitalNotices ?? [],
      replayLogs: parsed.replayLogs ?? [],
      anchoredToRealGps: Boolean(parsed.anchoredToRealGps),
    };
  } catch {
    return emptyState();
  }
}

function saveStateToDisk(state: ReturnType<typeof emptyState>) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getLanIpv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue; // skip link-local APIPA
      candidates.push(net.address);
    }
  }
  // Prefer typical Wi-Fi subnet (192.168.x.x non-.137 hotspot, 10.x, 172.x)
  candidates.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.137.') ? 2 : ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 3;
    return score(a) - score(b);
  });
  return candidates;
}

function readJsonBody(req: IncomingMessage): Promise<JsonRecord> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(body ? (JSON.parse(body) as JsonRecord) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function relaySyncPlugin(httpPort = 5173, httpsPort = 5174): Plugin {
  let state = loadStateFromDisk();
  const clients = new Set<ServerResponse>();

  const snapshotPayload = () => ({
    incidents: state.incidents,
    events: state.events,
    units: state.units,
    hospitals: state.hospitals,
    hospitalNotices: state.hospitalNotices,
    replayLogs: state.replayLogs,
  });

  const broadcast = () => {
    const msg = `data: ${JSON.stringify(snapshotPayload())}\n\n`;
    for (const res of clients) {
      try {
        res.write(msg);
      } catch {
        clients.delete(res);
      }
    }
  };

  const commit = () => {
    saveStateToDisk(state);
    broadcast();
  };

  const appendEvent = (ev: {
    incident_id: string;
    stage: string;
    actor: string;
    actor_role: string;
    note: string;
    metadata?: JsonRecord;
  }) => {
    state.events = [
      ...state.events,
      {
        ...ev,
        id: genId('EVT'),
        created_at: new Date().toISOString(),
      },
    ];
  };

  const anchorDemoAssets = (lat: number, lng: number, force = false) => {
    if (state.anchoredToRealGps && !force) return;
    const prevUnitStatuses = new Map(state.units.map((u) => [u.id, u]));
    state.units = seedUnits(lat, lng).map((u) => {
      const old = prevUnitStatuses.get(u.id);
      return old ? { ...old, lat: u.lat, lng: u.lng } : u;
    });
    const prevHosp = new Map(state.hospitals.map((h) => [h.id, h]));
    state.hospitals = seedHospitals(lat, lng).map((h) => {
      const old = prevHosp.get(h.id);
      return old ? { ...old, lat: h.lat, lng: h.lng } : h;
    });
    state.anchoredToRealGps = true;
  };

  return {
    name: 'relay-lan-sync',
    configureServer(server) {
      const keepAlive = setInterval(() => {
        for (const res of clients) {
          try {
            res.write(': ping\n\n');
          } catch {
            clients.delete(res);
          }
        }
      }, 15_000);

      server.httpServer?.on('close', () => clearInterval(keepAlive));

      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (!url.startsWith('/api/relay/')) {
          return next();
        }

        // Info endpoint for Connect Phone QR modal
        if (url === '/api/relay/info' && req.method === 'GET') {
          const ips = getLanIpv4Addresses();
          sendJson(res, 200, {
            mode: 'lan',
            httpPort,
            httpsPort,
            lanIps: ips,
            httpsUrls: ips.map((ip) => `https://${ip}:${httpsPort}/#/driver`),
            httpUrls: ips.map((ip) => `http://${ip}:${httpPort}/#/driver`),
          });
          return;
        }

        if (url === '/api/relay/snapshot' && req.method === 'GET') {
          sendJson(res, 200, snapshotPayload());
          return;
        }

        if (url === '/api/relay/stream' && req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders?.();
          res.write(`data: ${JSON.stringify(snapshotPayload())}\n\n`);
          clients.add(res);
          req.on('close', () => {
            clients.delete(res);
          });
          return;
        }

        if (url === '/api/relay/action' && req.method === 'POST') {
          let body: JsonRecord;
          try {
            body = await readJsonBody(req);
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
            return;
          }

          const type = String(body.type ?? '');
          const p = (body.payload ?? {}) as JsonRecord;
          const now = new Date().toISOString();

          if (type === 'createIncident') {
            const eventId = String(p.event_id);
            const existing = state.incidents.find((i) => i.event_id === eventId);
            if (existing) {
              sendJson(res, 200, { ok: true, incident: existing, duplicateExisting: true });
              return;
            }

            const sensor = (p.sensor_input ?? {}) as {
              lat: number | null;
              lng: number | null;
              gps_accuracy_m: number | null;
              gps_last_fix_at: string | null;
              time: string | null;
              source?: string;
            };

            // Anchor fictional demo units/hospitals near the first real phone/laptop GPS fix
            if (
              sensor.lat !== null &&
              sensor.lng !== null &&
              (p.source === 'phone_sensor' ||
                (p.source === 'manual_sos' && !String(p.corridor_label ?? '').includes('(Sim)')))
            ) {
              anchorDemoAssets(sensor.lat, sensor.lng, false);
            }

            let duplicateOfId: string | null = null;
            if (sensor.lat !== null && sensor.lng !== null) {
              const nowMs = Date.now();
              const nearby = state.incidents.find((inc) => {
                if (inc.status === 'closed' || inc.lat === null || inc.lng === null) return false;
                const ageMs = nowMs - new Date(String(inc.received_at)).getTime();
                if (ageMs > 20 * 60_000) return false;
                return distanceMeters(Number(inc.lat), Number(inc.lng), sensor.lat!, sensor.lng!) <= 600;
              });
              if (nearby) duplicateOfId = String(nearby.id);
            }

            const id = `RLY-${(1000 + state.incidents.length + 1).toString()}`;
            const incident: JsonRecord = {
              id,
              event_id: eventId,
              source: p.source,
              scenario_id: p.scenario_id ?? null,
              alert_reason: p.alert_reason,
              status: 'alert_received',
              driver_alias: 'Driver D-14 (Sim)',
              vehicle_description: 'Silver Compact Hatchback · SIM-402',
              corridor_label: p.corridor_label,
              direction_of_travel: p.direction_of_travel ?? 'Unknown',
              lat: sensor.lat ?? null,
              lng: sensor.lng ?? null,
              gps_accuracy_m: sensor.gps_accuracy_m ?? null,
              gps_last_fix_at: sensor.gps_last_fix_at ?? null,
              location_corrected_manually: false,
              event_time: sensor.time || now,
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
              requested_capability: p.requested_capability ?? 'ALS',
              requires_trauma_facility: p.requires_trauma_facility ?? true,
              escalated_to_operator_2: false,
              escalated_at: null,
              escalation_reason: null,
              duplicate_of_id: duplicateOfId,
              emergency_contact_name: 'A. Rao (Fictional Contact)',
              emergency_contact_phone: '+00 555-0148 (Simulated)',
              voluntary_medical_note: 'Allergy note placeholder: None listed (fictional demo profile).',
              qr_profile_ref: 'RELAY-QR-SIM-8K2P (Revocable)',
              sensor_input: sensor,
              checks_evaluation: p.checks_evaluation,
            };

            state.incidents = [incident, ...state.incidents];
            appendEvent({
              incident_id: id,
              stage: 'alert_received',
              actor: 'Relay Laptop Server',
              actor_role: 'system',
              note: duplicateOfId
                ? `Case accepted. Possible duplicate near ${duplicateOfId}.`
                : `Case accepted by desk system. Source: ${String(p.source)}.`,
              metadata: { event_id: eventId, duplicate_of: duplicateOfId },
            });

            if (!state.replayLogs.some((r) => r.event_id === eventId)) {
              state.replayLogs = [
                {
                  id: genId('RPL'),
                  event_id: eventId,
                  scenario_id: p.scenario_id ?? p.source,
                  outcome: p.replay_outcome,
                  incident_id: id,
                  created_at: now,
                },
                ...state.replayLogs,
              ];
            }

            commit();
            sendJson(res, 200, { ok: true, incident });
            return;
          }

          if (type === 'logReplay') {
            const eventId = String(p.event_id);
            if (!state.replayLogs.some((r) => r.event_id === eventId)) {
              state.replayLogs = [
                {
                  id: genId('RPL'),
                  event_id: eventId,
                  scenario_id: p.scenario_id,
                  outcome: p.outcome,
                  incident_id: p.incident_id ?? null,
                  created_at: now,
                },
                ...state.replayLogs,
              ];
              commit();
            }
            sendJson(res, 200, { ok: true });
            return;
          }

          if (type === 'acknowledgeIncident') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Incident not found.' });
            if (!inc.acknowledged_at) {
              inc.acknowledged_at = now;
              inc.acknowledged_by = p.actor;
              if (inc.status === 'alert_received') inc.status = 'acknowledged';
              appendEvent({
                incident_id: String(inc.id),
                stage: 'acknowledged',
                actor: String(p.actor),
                actor_role: String(p.actorRole),
                note: `${String(p.actor)} accepted review of case ${String(inc.id)}.`,
              });
              commit();
            }
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'logCallbackAttempt') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Incident not found.' });
            inc.callback_attempted = true;
            appendEvent({
              incident_id: String(inc.id),
              stage: 'callback_logged',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `Simulated callback logged: ${String(p.outcomeNote)}`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'correctLocation') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Incident not found.' });
            inc.lat = p.lat;
            inc.lng = p.lng;
            inc.corridor_label = p.corridorLabel;
            inc.location_corrected_manually = true;
            appendEvent({
              incident_id: String(inc.id),
              stage: 'location_corrected',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `Location updated manually: ${String(p.corridorLabel)}.`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'escalateIncident') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Incident not found.' });
            if (inc.status !== 'closed' && !(inc.escalated_to_operator_2 && inc.escalation_reason === p.reason)) {
              inc.escalated_to_operator_2 = true;
              inc.escalated_at = now;
              inc.escalation_reason = p.reason;
              appendEvent({
                incident_id: String(inc.id),
                stage: 'escalated',
                actor: String(p.actor ?? 'Escalation Monitor'),
                actor_role: 'system',
                note: `Escalated to Operator 2: ${String(p.reason)}`,
              });
              commit();
            }
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'setTraumaRequirement') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Incident not found.' });
            inc.requires_trauma_facility = Boolean(p.requiresTrauma);
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'assignUnit') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            const unit = state.units.find((u) => u.id === p.unitId);
            if (!inc || !unit) return sendJson(res, 404, { ok: false, error: 'Incident or unit not found.' });
            if (inc.status === 'closed') return sendJson(res, 400, { ok: false, error: 'Case is already closed.' });
            if (unit.status !== 'available') {
              const msg = `${unit.name} is already ${unit.status} (${unit.active_incident_id ?? 'active case'}). Double assignment prevented.`;
              appendEvent({
                incident_id: String(inc.id),
                stage: 'assignment_blocked',
                actor: String(p.actor),
                actor_role: String(p.actorRole),
                note: msg,
              });
              commit();
              sendJson(res, 200, { ok: false, error: msg });
              return;
            }
            if (!unit.road_access_ok) {
              sendJson(res, 200, { ok: false, error: `${unit.name} has blocked road access.` });
              return;
            }
            if (inc.assigned_unit_id && inc.assigned_unit_id !== unit.id) {
              const prev = state.units.find((u) => u.id === inc.assigned_unit_id);
              if (prev) {
                prev.status = 'available';
                prev.active_incident_id = null;
                prev.last_updated_at = now;
              }
            }
            unit.status = 'assigned';
            unit.active_incident_id = String(inc.id);
            unit.last_updated_at = now;
            inc.assigned_unit_id = unit.id;
            inc.assigned_at = now;
            inc.crew_accepted_at = null;
            inc.requested_capability = p.requestedCapability ?? 'ALS';
            inc.status = 'unit_assigned';
            appendEvent({
              incident_id: String(inc.id),
              stage: 'unit_assigned',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `Assigned ${unit.name} (${unit.travel_time_min} min est.). Awaiting crew reply.`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'crewRespond') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            const unit = state.units.find((u) => u.id === p.unitId);
            if (!inc || !unit) return sendJson(res, 404, { ok: false, error: 'Incident or unit not found.' });
            if (p.accept) {
              unit.status = 'en_route';
              unit.last_updated_at = now;
              inc.status = 'crew_accepted';
              inc.crew_accepted_at = now;
              appendEvent({
                incident_id: String(inc.id),
                stage: 'crew_accepted',
                actor: String(p.actor),
                actor_role: String(p.actorRole),
                note: `${unit.name} confirmed receipt and is en route.`,
              });
            } else {
              unit.status = 'available';
              unit.active_incident_id = null;
              unit.last_updated_at = now;
              inc.assigned_unit_id = null;
              inc.assigned_at = null;
              inc.crew_accepted_at = null;
              inc.status = 'acknowledged';
              appendEvent({
                incident_id: String(inc.id),
                stage: 'crew_declined',
                actor: String(p.actor),
                actor_role: String(p.actorRole),
                note: `${unit.name} declined assignment. Returned for reassignment. ${String(p.reason ?? '')}`,
              });
            }
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'markOnScene') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            const unit = state.units.find((u) => u.id === p.unitId);
            if (!inc || !unit) return sendJson(res, 404, { ok: false, error: 'Not found.' });
            unit.status = 'on_scene';
            unit.last_updated_at = now;
            inc.status = 'on_scene';
            inc.on_scene_at = now;
            appendEvent({
              incident_id: String(inc.id),
              stage: 'on_scene',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `${unit.name} marked On Scene.`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'sendHospitalNotice') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            const hospital = state.hospitals.find((h) => h.id === p.hospitalId);
            if (!inc || !hospital) return sendJson(res, 404, { ok: false, error: 'Not found.' });
            const noticeId = genId('NTC');
            state.hospitalNotices = [
              {
                id: noticeId,
                incident_id: String(inc.id),
                hospital_id: hospital.id,
                sent_by: String(p.actor),
                eta_minutes: Number(p.etaMinutes ?? 10),
                requested_resources: String(p.requestedResources ?? 'Trauma bay'),
                status: 'sent',
                sent_at: now,
                responded_at: null,
                response_note: null,
              },
              ...state.hospitalNotices,
            ];
            inc.selected_hospital_id = hospital.id;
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
            appendEvent({
              incident_id: String(inc.id),
              stage: 'hospital_notified',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `Advance notice sent to ${hospital.name} (ETA ${String(p.etaMinutes)} min). Awaiting confirmation.`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'respondHospitalNotice') {
            const notice = state.hospitalNotices.find((n) => n.id === p.noticeId);
            if (!notice) return sendJson(res, 404, { ok: false, error: 'Notice not found.' });
            const inc = state.incidents.find((i) => i.id === notice.incident_id);
            const hospital = state.hospitals.find((h) => h.id === notice.hospital_id);
            notice.status = p.status;
            notice.responded_at = now;
            notice.response_note = p.note ?? '';
            if (inc && hospital) {
              inc.hospital_confirmed_at = p.status === 'confirmed' ? now : null;
              appendEvent({
                incident_id: String(inc.id),
                stage: p.status === 'confirmed' ? 'hospital_confirmed' : 'hospital_declined',
                actor: String(p.actor),
                actor_role: String(p.actorRole),
                note: `${hospital.name} ${String(p.status)} advance notice.`,
              });
            }
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'markHandoffComplete') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            const unit = state.units.find((u) => u.id === p.unitId);
            if (!inc || !unit) return sendJson(res, 404, { ok: false, error: 'Not found.' });
            inc.handoff_at = now;
            inc.status = 'handoff_complete';
            unit.status = 'available';
            unit.active_incident_id = null;
            unit.last_updated_at = now;
            appendEvent({
              incident_id: String(inc.id),
              stage: 'handoff_complete',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `${unit.name} completed hospital arrival & handoff.`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'closeIncident') {
            const inc = state.incidents.find((i) => i.id === p.incidentId);
            if (!inc) return sendJson(res, 404, { ok: false, error: 'Not found.' });
            inc.status = 'closed';
            inc.closed_at = now;
            inc.close_reason = String(p.reason ?? 'Closed');
            if (inc.assigned_unit_id) {
              const unit = state.units.find((u) => u.id === inc.assigned_unit_id);
              if (unit && unit.active_incident_id === inc.id) {
                unit.status = 'available';
                unit.active_incident_id = null;
                unit.last_updated_at = now;
              }
            }
            appendEvent({
              incident_id: String(inc.id),
              stage: 'closed',
              actor: String(p.actor),
              actor_role: String(p.actorRole),
              note: `Case closed: ${String(inc.close_reason)}`,
            });
            commit();
            sendJson(res, 200, { ok: true, incident: inc });
            return;
          }

          if (type === 'updateHospitalStatus') {
            const h = state.hospitals.find((x) => x.id === p.hospitalId);
            if (h) {
              h.status = String(p.status);
              if (p.capacityNote !== undefined) h.capacity_note = String(p.capacityNote);
              h.last_updated_at =
                p.forceStaleMinutesAgo !== undefined
                  ? new Date(Date.now() - Number(p.forceStaleMinutesAgo) * 60_000).toISOString()
                  : now;
              commit();
            }
            sendJson(res, 200, { ok: true });
            return;
          }

          if (type === 'toggleUnitRoadAccess') {
            const u = state.units.find((x) => x.id === p.unitId);
            if (u) {
              u.road_access_ok = !u.road_access_ok;
              u.last_updated_at = now;
              commit();
            }
            sendJson(res, 200, { ok: true });
            return;
          }

          if (type === 'anchorNearLocation') {
            anchorDemoAssets(Number(p.lat), Number(p.lng), Boolean(p.force));
            commit();
            sendJson(res, 200, { ok: true });
            return;
          }

          if (type === 'resetDemoData') {
            state = emptyState();
            commit();
            sendJson(res, 200, { ok: true });
            return;
          }

          sendJson(res, 400, { ok: false, error: `Unknown action type: ${type}` });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'Relay API route not found' });
      });
    },
  };
}
