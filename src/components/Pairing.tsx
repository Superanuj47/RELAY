import {QrCode, Smartphone} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {useRelay} from '../context/RelayContext';
import {evaluateSensorWindow} from '../lib/detection';
import {INCIDENT_STATUS_META} from './StatusBadges';
import type {IncidentStatus, SensorEventInput} from '../types/relay';

type Message = {event:string|null; status?:IncidentStatus; number?:string};
const randomId = () => crypto.randomUUID().replaceAll('-','');
const storage = 'relay-pair-desk';
const empty:Message = {event:null};

function useChannel(room:string, role:'desk'|'phone', message:Message) {
  const [peer,setPeer] = useState<Message|null>(null);
  const [failed,setFailed] = useState(false);
  const body = JSON.stringify({role,room,...message});
  useEffect(()=>{
    setPeer(null);
    if(!room) return;
    let stopped = false;
    let timer = 0;
    let written = 0;
    const controller = new AbortController();
    async function tick(){
      const publish = Date.now()-written > 6000;
      const request = new AbortController();
      const abort = () => request.abort();
      controller.signal.addEventListener('abort',abort);
      const deadline = window.setTimeout(abort,6000);
      try {
        const response = await fetch('/api/pair',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...JSON.parse(body),publish}),signal:request.signal});
        if(!response.ok) throw Error();
        const result = await response.json();
        if(stopped) return;
        if(publish) written = Date.now();
        setPeer(result.peer);
        setFailed(false);
      } catch {
        if(!stopped){setPeer(null);setFailed(true);}
      } finally {
        clearTimeout(deadline);
        controller.signal.removeEventListener('abort',abort);
        if(!stopped) timer = window.setTimeout(tick,1200);
      }
    }
    void tick();
    return ()=>{stopped=true;controller.abort();clearTimeout(timer);};
  },[room,body]);
  return {peer,failed};
}

export function Phone(){
  const room = location.hash.slice('#/phone/'.length);
  const key = 'relay-sos-'+room;
  const [event,setEvent] = useState<string|null>(()=>localStorage.getItem(key));
  const {peer,failed} = useChannel(room,'phone',{event});
  const receipt = event && peer?.event===event ? peer : null;
  const [again,setAgain] = useState(false);
  function send(){
    const next = randomId();
    localStorage.setItem(key,next);
    setEvent(next);
    setAgain(false);
  }
  return <main className="remote">
    <header><b>Relay</b> / Driver</header>
    <section aria-live="polite">
      <small>{failed ? 'Connection lost · retrying' : peer ? 'Control room connected' : 'Looking for control room…'}</small>
      <h1>{receipt ? receipt.number : event ? 'Waiting for receipt' : 'Driver SOS'}</h1>
      <p>{receipt?.status ? receipt.status==='alert_received' ? 'Received by desk · awaiting acknowledgement' : INCIDENT_STATUS_META[receipt.status].label :
        event ? 'Keep this page open. Delivery is unconfirmed.' : 'Send a simulated alert to the paired laptop.'}</p>
    </section>
    {(!event || again) ? <button className="sos-key" onClick={send}>SOS</button> :
      receipt ? <button className="again" onClick={()=>setAgain(true)}>Prepare another SOS</button> : null}
    <footer>Simulation only · No emergency services contacted.<br/>Uses a fictional location. Keep both screens open.</footer>
  </main>;
}

export function Pairing(){
  const relay = useRelay();
  const current = useRef(relay);
  current.current = relay;
  const [room,setRoom] = useState(()=>sessionStorage.getItem(storage) || '');
  const [qr,setQr] = useState('');
  const [latest,setLatest] = useState('');
  const [expanded,setExpanded] = useState(true);
  const incident = relay.state.incidents.find(i=>i.event_id===latest);
  const {peer,failed} = useChannel(room,'desk',incident ? {event:latest,status:incident.status,number:incident.id} : empty);
  const url = location.origin+'/#/phone/'+room;
  useEffect(()=>{
    if(!room)return;
    let active=true;
    void import('qrcode').then(q=>q.default.toDataURL(url,{width:320,margin:3})).then(src=>{if(active)setQr(src)});
    return ()=>{active=false;};
  },[room,url]);
  useEffect(()=>{if(peer) setExpanded(false);},[!!peer]);
  const busy = useRef(false);
  useEffect(()=>{
    const event = peer?.event;
    if(!event || busy.current || event===latest) return;
    const ctx = current.current;
    if(ctx.state.incidents.some(i=>i.event_id===event)){setLatest(event);return;}
    if(ctx.offlineQueue.some(i=>i.event_id===event))return;
    const time = new Date().toISOString();
    const input:SensorEventInput = {event_id:event,time,source:'manual_sos',lat:12.9732,lng:77.5955,
      gps_accuracy_m:9,gps_last_fix_at:time,direction_of_travel:'Northbound',acceleration_g:null,
      rotation_dps:null,speed_before_kmh:null,speed_after_kmh:null,stop_duration_s:null};
    busy.current=true;
    void ctx.submitIncidentOrQueue({event_id:event,source:'manual_sos',scenario_id:'manual_sos',
      alert_reason:'Phone SOS',corridor_label:'Corridor 4 · Northbound (simulated)',direction_of_travel:'Northbound',
      sensor_input:input,checks_evaluation:evaluateSensorWindow(input),replay_outcome:'manual_sos'})
      .then(({result})=>{if(result?.ok){ setLatest(event); ctx.pushToast('Phone SOS received · '+result.incident?.id,'warning'); }})
      .finally(()=>{busy.current=false;});
  },[peer,latest]);
  function change(next:string){
    sessionStorage.setItem(storage,next);
    setLatest('');setQr('');setRoom(next);setExpanded(true);
  }
  if(!room) return <div className="pair-strip">
    <Smartphone size={18}/><strong>Phone SOS</strong><span>Scan a QR code to send a test alert from another device.</span>
    <button className="pair-start" onClick={()=>change(randomId())}><QrCode size={16}/>Pair phone</button>
  </div>;
  return <div className="pair-panel">
    <div><b>{failed?'Retrying connection':peer?'Phone connected':'Pair a phone'}</b>
      <button onClick={()=>setExpanded(!expanded)}>{expanded?'Hide QR':'Show QR'}</button>
      <button onClick={()=>change('')}>Disconnect</button></div>
    {expanded && <div>{qr && <img width="156" src={qr} alt="Scan to open paired driver SOS"/>}
      <p>Scan with your phone camera. Keep this laptop tab open. Anyone with the link can send a demo SOS.<br/>
        <button onClick={()=>void navigator.clipboard.writeText(url).then(()=>relay.pushToast('Phone link copied'))}>Copy phone link</button>
      </p></div>}
  </div>;
}
