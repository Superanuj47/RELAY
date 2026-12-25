-- Relay Hackathon Prototype — Supabase Schema & Atomic RPCs
-- SIMULATED EMERGENCY RESPONSE ONLY — FICTIONAL DATA
-- Run this SQL in your Supabase SQL Editor to enable live phone-to-laptop Realtime sync.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Core tables
-- ---------------------------------------------------------------------------

create table if not exists public.units (
  id text primary key,
  name text not null,
  capability text not null check (capability in ('ALS', 'BLS', 'Trauma Support')),
  status text not null check (status in ('available', 'assigned', 'en_route', 'on_scene', 'transporting', 'offline')),
  travel_time_min integer not null,
  road_access_ok boolean not null default true,
  active_incident_id text null,
  lat double precision not null,
  lng double precision not null,
  data_source text not null default 'Simulated CAD Feed',
  last_updated_at timestamptz not null default now()
);

create table if not exists public.hospitals (
  id text primary key,
  name text not null,
  distance_km double precision not null,
  is_trauma_facility boolean not null default false,
  status text not null check (status in ('available', 'unavailable')),
  capacity_note text not null default 'Simulated bed check',
  lat double precision not null,
  lng double precision not null,
  data_source text not null default 'Simulated Hospital Directory',
  last_updated_at timestamptz not null default now()
);

create table if not exists public.incidents (
  id text primary key,
  event_id text not null unique, -- Idempotency key for offline retry / double-submit protection
  source text not null check (source in ('simulator', 'phone_sensor', 'manual_sos', 'vehicle_device')),
  scenario_id text null,
  alert_reason text not null,
  status text not null check (status in (
    'alert_received',
    'acknowledged',
    'unit_assigned',
    'crew_accepted',
    'on_scene',
    'hospital_notified',
    'handoff_complete',
    'closed'
  )),
  driver_alias text not null default 'Simulated Driver D-14',
  vehicle_description text not null,
  corridor_label text not null,
  direction_of_travel text not null,
  lat double precision null,
  lng double precision null,
  gps_accuracy_m double precision null,
  gps_last_fix_at timestamptz null,
  location_corrected_manually boolean not null default false,
  event_time timestamptz not null,
  received_at timestamptz not null default now(),
  acknowledged_at timestamptz null,
  acknowledged_by text null,
  callback_attempted boolean not null default false,
  assigned_unit_id text null references public.units(id),
  assigned_at timestamptz null,
  crew_accepted_at timestamptz null,
  on_scene_at timestamptz null,
  selected_hospital_id text null references public.hospitals(id),
  hospital_notified_at timestamptz null,
  hospital_confirmed_at timestamptz null,
  handoff_at timestamptz null,
  closed_at timestamptz null,
  close_reason text null,
  requested_capability text not null default 'ALS',
  requires_trauma_facility boolean not null default true,
  escalated_to_operator_2 boolean not null default false,
  escalated_at timestamptz null,
  escalation_reason text null,
  duplicate_of_id text null,
  -- Sensitive / role-restricted details (never exposed on shared map!)
  emergency_contact_name text not null,
  emergency_contact_phone text not null,
  voluntary_medical_note text not null,
  qr_profile_ref text not null,
  -- Unified SensorEventInput payload & evaluation breakdown
  sensor_input jsonb not null,
  checks_evaluation jsonb not null
);

create table if not exists public.incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id text not null references public.incidents(id) on delete cascade,
  stage text not null,
  actor text not null,
  actor_role text not null,
  note text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.hospital_notices (
  id uuid primary key default gen_random_uuid(),
  incident_id text not null references public.incidents(id) on delete cascade,
  hospital_id text not null references public.hospitals(id),
  sent_by text not null,
  eta_minutes integer not null,
  requested_resources text not null,
  status text not null check (status in ('sent', 'confirmed', 'declined')) default 'sent',
  sent_at timestamptz not null default now(),
  responded_at timestamptz null,
  response_note text null
);

create table if not exists public.replay_logs (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  scenario_id text not null,
  outcome text not null check (outcome in ('cancelled_safe', 'monitoring', 'no_prompt', 'possible_miss', 'case_opened_help', 'case_opened_no_response', 'manual_sos')),
  incident_id text null references public.incidents(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Atomic server-side RPCs (prevent double assignment, enforce idempotency)
-- ---------------------------------------------------------------------------

create or replace function public.assign_unit_atomic(
  p_incident_id text,
  p_unit_id text,
  p_actor text,
  p_actor_role text,
  p_requested_capability text default 'ALS'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_unit public.units%rowtype;
  v_incident public.incidents%rowtype;
begin
  select * into v_incident from public.incidents where id = p_incident_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Incident not found');
  end if;

  if v_incident.status = 'closed' then
    return jsonb_build_object('ok', false, 'error', 'Incident is already closed');
  end if;

  select * into v_unit from public.units where id = p_unit_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unit not found');
  end if;

  if v_unit.status <> 'available' then
    return jsonb_build_object(
      'ok', false,
      'error', format('%s is already %s (assigned to %s). Choose another unit.', v_unit.name, v_unit.status, coalesce(v_unit.active_incident_id, 'another case'))
    );
  end if;

  if not v_unit.road_access_ok then
    return jsonb_build_object('ok', false, 'error', format('%s currently has road access blocked.', v_unit.name));
  end if;

  -- Release previous unit if reassigning
  if v_incident.assigned_unit_id is not null and v_incident.assigned_unit_id <> p_unit_id then
    update public.units
    set status = 'available', active_incident_id = null, last_updated_at = now()
    where id = v_incident.assigned_unit_id;
  end if;

  update public.units
  set status = 'assigned', active_incident_id = p_incident_id, last_updated_at = now()
  where id = p_unit_id;

  update public.incidents
  set status = 'unit_assigned',
      assigned_unit_id = p_unit_id,
      assigned_at = now(),
      requested_capability = p_requested_capability,
      crew_accepted_at = null
  where id = p_incident_id;

  insert into public.incident_events (incident_id, stage, actor, actor_role, note, metadata)
  values (
    p_incident_id,
    'unit_assigned',
    p_actor,
    p_actor_role,
    format('Assigned %s (%s min est., %s). Awaiting crew reply.', v_unit.name, v_unit.travel_time_min, v_unit.capability),
    jsonb_build_object('unit_id', p_unit_id, 'travel_time_min', v_unit.travel_time_min)
  );

  return jsonb_build_object('ok', true, 'unit_id', p_unit_id);
end;
$$;

create or replace function public.crew_respond_atomic(
  p_incident_id text,
  p_unit_id text,
  p_accept boolean,
  p_actor text,
  p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_accept then
    update public.units
    set status = 'en_route', last_updated_at = now()
    where id = p_unit_id and active_incident_id = p_incident_id;

    update public.incidents
    set status = 'crew_accepted', crew_accepted_at = now()
    where id = p_incident_id and assigned_unit_id = p_unit_id;

    insert into public.incident_events (incident_id, stage, actor, actor_role, note)
    values (
      p_incident_id,
      'crew_accepted',
      p_actor,
      'crew',
      format('%s confirmed receipt and is en route (simulated).', p_unit_id)
    );
  else
    update public.units
    set status = 'available', active_incident_id = null, last_updated_at = now()
    where id = p_unit_id and active_incident_id = p_incident_id;

    update public.incidents
    set status = 'acknowledged',
        assigned_unit_id = null,
        assigned_at = null,
        crew_accepted_at = null
    where id = p_incident_id and assigned_unit_id = p_unit_id;

    insert into public.incident_events (incident_id, stage, actor, actor_role, note, metadata)
    values (
      p_incident_id,
      'crew_declined',
      p_actor,
      'crew',
      format('%s declined assignment. Returned for reassignment. Reason: %s', p_unit_id, coalesce(p_reason, 'Not specified')),
      jsonb_build_object('declined_unit_id', p_unit_id, 'reason', coalesce(p_reason, ''))
    );
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create index if not exists idx_incidents_status_received
  on public.incidents (status, received_at desc);

create index if not exists idx_incident_events_incident_created
  on public.incident_events (incident_id, created_at asc);

create index if not exists idx_hospital_notices_incident
  on public.hospital_notices (incident_id, sent_at desc);

create index if not exists idx_hospital_notices_hospital_status
  on public.hospital_notices (hospital_id, status);

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security (hackathon-ready baseline)
-- NOTE: For production, bind policies to auth.jwt() -> role claims and move
-- emergency_contact_* / voluntary_medical_note to a separate authorised table.
-- ---------------------------------------------------------------------------

alter table public.units enable row level security;
alter table public.hospitals enable row level security;
alter table public.incidents enable row level security;
alter table public.incident_events enable row level security;
alter table public.hospital_notices enable row level security;
alter table public.replay_logs enable row level security;

drop policy if exists "Relay demo read units" on public.units;
create policy "Relay demo read units" on public.units for select using (true);
drop policy if exists "Relay demo write units" on public.units;
create policy "Relay demo write units" on public.units for all using (true) with check (true);

drop policy if exists "Relay demo read hospitals" on public.hospitals;
create policy "Relay demo read hospitals" on public.hospitals for select using (true);
drop policy if exists "Relay demo write hospitals" on public.hospitals;
create policy "Relay demo write hospitals" on public.hospitals for all using (true) with check (true);

drop policy if exists "Relay demo read incidents" on public.incidents;
create policy "Relay demo read incidents" on public.incidents for select using (true);
drop policy if exists "Relay demo write incidents" on public.incidents;
create policy "Relay demo write incidents" on public.incidents for all using (true) with check (true);

drop policy if exists "Relay demo read events" on public.incident_events;
create policy "Relay demo read events" on public.incident_events for select using (true);
drop policy if exists "Relay demo write events" on public.incident_events;
create policy "Relay demo write events" on public.incident_events for all using (true) with check (true);

drop policy if exists "Relay demo read notices" on public.hospital_notices;
create policy "Relay demo read notices" on public.hospital_notices for select using (true);
drop policy if exists "Relay demo write notices" on public.hospital_notices;
create policy "Relay demo write notices" on public.hospital_notices for all using (true) with check (true);

drop policy if exists "Relay demo read replays" on public.replay_logs;
create policy "Relay demo read replays" on public.replay_logs for select using (true);
drop policy if exists "Relay demo write replays" on public.replay_logs;
create policy "Relay demo write replays" on public.replay_logs for all using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 4. Enable Realtime replication
-- ---------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.incidents;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.incident_events;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.units;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.hospitals;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.hospital_notices;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Seed fictional units & hospitals (matching Relay guide page 4)
-- ---------------------------------------------------------------------------

insert into public.units (id, name, capability, status, travel_time_min, road_access_ok, active_incident_id, lat, lng, data_source)
values
  ('unit-a', 'Unit A', 'ALS', 'assigned', 5, true, 'DEMO-PRIOR-01', 12.9784, 77.5902, 'Simulated CAD Feed'),
  ('unit-b', 'Unit B', 'ALS', 'available', 8, true, null, 12.9682, 77.6038, 'Simulated CAD Feed'),
  ('unit-c', 'Unit C', 'ALS', 'available', 12, true, null, 12.9565, 77.5812, 'Simulated CAD Feed')
on conflict (id) do nothing;

insert into public.hospitals (id, name, distance_km, is_trauma_facility, status, capacity_note, lat, lng, data_source)
values
  ('hosp-a', 'Hospital A', 2, false, 'available', 'Clinic / general ER only (simulated)', 12.9756, 77.6010, 'Simulated Hospital Directory'),
  ('hosp-b', 'Hospital B', 5, true, 'available', 'Trauma bay available (simulated)', 12.9890, 77.6185, 'Simulated Hospital Directory'),
  ('hosp-c', 'Hospital C', 3, true, 'unavailable', 'Trauma bay on diversion (simulated)', 12.9612, 77.5920, 'Simulated Hospital Directory')
on conflict (id) do nothing;
