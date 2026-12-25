import {useEffect, useRef, useState} from 'react';
import type {SensorEventInput} from '../types/relay';

interface Port {
  open(options:{baudRate:number}):Promise<void>;
  readable:ReadableStream<Uint8Array>;
  close():Promise<void>;
}
const serial = (navigator as Navigator & {serial?:{requestPort():Promise<Port>}}).serial;

export function parseWindow(line:string):SensorEventInput {
  const data = JSON.parse(line);
  if (typeof data?.event_id !== 'string' || !/^[\w-]{1,80}$/.test(data.event_id)) throw Error();
  function number(key:string,min=0,max=Infinity) {
    const n = data[key];
    if (n == null) return null;
    if (!Number.isFinite(n) || n < min || n > max) throw Error();
    return n as number;
  }
  const lat = number('lat',-90,90), lng = number('lng',-180,180);
  if ((lat === null) !== (lng === null)) throw Error();
  return {
    source:'vehicle_device', event_id:data.event_id, time:new Date().toISOString(),
    acceleration_g:number('acceleration_g'), rotation_dps:number('rotation_dps'),
    speed_before_kmh:number('speed_before_kmh'), speed_after_kmh:number('speed_after_kmh'),
    stop_duration_s:number('stop_duration_s'), lat,lng,gps_accuracy_m:number('gps_accuracy_m'),
    gps_last_fix_at:lat !== null && typeof data.gps_last_fix_at === 'string' && Number.isFinite(Date.parse(data.gps_last_fix_at))
      ? new Date(data.gps_last_fix_at).toISOString() : null,
    direction_of_travel:typeof data.direction_of_travel === 'string' ? data.direction_of_travel.slice(0,50) : null
  };
}

export function VehicleLink(props:{enabled:boolean;receive:(event:SensorEventInput)=>void}) {
  const current = useRef(props);
  current.current = props;
  const reader = useRef<ReadableStreamDefaultReader<Uint8Array> | undefined>(undefined);
  const mounted = useRef(true);
  const [busy,setBusy] = useState(false);
  const [connected,setConnected] = useState(false);
  const [health,setHealth] = useState<{imu:boolean; g:number|null; speed:number|null; active:boolean; at:number}>();
  useEffect(() => {
    if (!health) return;
    const timeout = window.setTimeout(() => setHealth(undefined), 3500);
    return () => window.clearTimeout(timeout);
  },[health]);
  const [status,setStatus] = useState(serial ? 'USB serial · 115200 baud' : 'Web Serial unavailable in this browser or context');
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; void reader.current?.cancel(); };
  },[]);
  async function connect() {
    if (!serial) return;
    setBusy(true);
    let port:Port | undefined;
    try {
      port = await serial.requestPort();
      await port.open({baudRate:115200});
      if (!mounted.current) return;
      const stream = reader.current = port.readable.getReader();
      setConnected(true);
      setStatus('Waiting for vehicle data');
      let buffer = '';
      const decoder = new TextDecoder();
      const seen = new Set<string>();
      while (mounted.current) {
        const {value,done} = await stream.read();
        if (done) break;
        const lines = (buffer + decoder.decode(value,{stream:true})).split('\n');
        buffer = lines.pop() ?? '';
        if (buffer.length > 4096) buffer = '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const packet = JSON.parse(line);
            if (packet?.type === 'health') {
              setHealth({imu:packet.imu === true, g:Number.isFinite(packet.g) ? packet.g : null,
                speed:Number.isFinite(packet.speed) ? packet.speed : null, active:packet.active === true, at:Date.now()});
              setStatus('Streaming · USB 115200');
              continue;
            }
            if (!current.current.enabled) continue;
            const event = parseWindow(line);
            if (seen.has(event.event_id)) continue;
            seen.add(event.event_id);
            setStatus('Received ' + event.event_id);
            current.current.receive(event);
          } catch { setStatus('Invalid vehicle packet ignored'); }
        }
      }
      setStatus('Disconnected');
    } catch { setStatus('Connection closed or unavailable'); }
    finally {
      reader.current?.releaseLock();
      reader.current = undefined;
      await port?.close().catch(() => {});
      setConnected(false);
      setHealth(undefined);
      setBusy(false);
    }
  }
  return <section className="rounded-xl bg-slate-900 text-white p-4 flex flex-wrap gap-3 items-center justify-between">
    <div><div className="flex items-center gap-2 font-bold"><span className={'h-2.5 w-2.5 rounded-full '+(health ? 'bg-teal-300' : 'bg-amber-300')}/>Vehicle telemetry</div>
      <p className="text-sm text-slate-300" role="status">{connected && !props.enabled ? 'Event input paused' : connected && !health ? 'Waiting for ESP32 heartbeat' : status}</p></div>
    <button className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold disabled:opacity-50"
      disabled={!serial || (busy && !connected)} onClick={() => connected ? void reader.current?.cancel() : void connect()}>
      {connected ? 'Disconnect' : 'Connect vehicle'}
    </button>
    <dl className="grid w-full grid-cols-1 sm:grid-cols-3 gap-2">
      {[
        ['MPU-6050 · Impact', !health ? '—' : health.imu && health.g !== null ? health.g.toFixed(2)+' g' : 'Check wiring'],
        ['NEO-6M · Speed', !health ? '—' : health.speed === null ? 'Waiting for fix' : health.speed.toFixed(1)+' km/h'],
        ['Detection', !props.enabled ? 'Paused' : !health ? 'Standby' : health.active ? 'Checking stop' : !health.imu || health.speed === null ? 'Limited data' : 'Monitoring']
      ].map(([label,value]) => <div key={label} className="rounded-xl bg-white/10 p-3">
        <dt className="text-xs text-slate-300">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <p className="text-xs text-slate-300">USB bench demo · Keep Driver open. Events can share GPS coordinates with the dispatch workspace.</p>
  </section>;
}
