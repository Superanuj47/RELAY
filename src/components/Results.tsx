import {CasePath} from './CasePath';
import { useRelay } from '../context/RelayContext';
import { REPLAY_SCENARIOS } from '../data/seed';

function seconds(start: string | null, end: string | null) {
  if (!start || !end) return [];
  const ms = Date.parse(end) - Date.parse(start);
  return ms >= 0 ? [ms / 1000] : [];
}

function average(values: number[]) {
  return values.length ? (values.reduce((a,b) => a+b, 0) / values.length).toFixed(1) + ' s' : '—';
}

function rate(count: number, total: number) {
  return total ? Math.round(100 * count / total) + '%' : '—';
}

export function Results() {
  const {state: {incidents, replayLogs}, nowMs, offlineQueue} = useRelay();
  const desk = incidents.flatMap(i => seconds(i.received_at, i.acknowledged_at));
  const crew = incidents.flatMap(i => seconds(i.assigned_at, i.crew_accepted_at));
  const controls = replayLogs.filter(r => ['pothole','hard_braking'].includes(r.scenario_id));
  const falseAlerts = controls.filter(r => r.incident_id).length;
  const completed = incidents.filter(i => i.handoff_at).length;
  const metrics = [
    ['Alert to acknowledgement', average(desk), 'Mean of ' + desk.length + ' acknowledged cases'],
    ['Dispatch to acceptance', average(crew), 'Mean of ' + crew.length + ' accepted assignments'],
    ['False alerts', rate(falseAlerts, controls.length), falseAlerts + ' cases from ' + controls.length + ' pothole or braking tests'],
    ['ER handoff completion', rate(completed, incidents.length), completed + ' of ' + incidents.length + ' received cases'],
  ];
  return <section className="space-y-5">
    <h1 className="text-2xl font-bold">Response times</h1>
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {metrics.map(([label,value,note]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold">{label}</h2>
        <div className="text-3xl font-bold text-teal-800 my-2 tabular-nums">{value}</div>
        <p className="text-xs text-slate-600">{note}</p>
      </article>)}
    </div>
    <div className="grid lg:grid-cols-2 gap-4">
      <section className="min-w-0 bg-white p-5 rounded-xl">
        <h2 className="font-bold mb-3">Time from event · {offlineQueue.length} unsent</h2>
        {!incidents.length && <a className="underline" href="#/driver">Run a driver replay to begin</a>}
        {incidents.map(i => {
          const elapsed = seconds(i.event_time, i.handoff_at ?? i.closed_at ?? new Date(nowMs).toISOString())[0];
          return <div key={i.id} className="py-3 border-t border-slate-200 text-sm">
            <strong>{i.id}</strong> · {i.status.replaceAll('_',' ')} · {elapsed == null ? '—' : Math.floor(elapsed/60)+'m '+Math.floor(elapsed%60)+'s'}
            <CasePath incident={i} compact />\n            <progress aria-label="Elapsed first hour" className="block w-full accent-teal-600 mt-2 h-2" max={3600} value={elapsed}/>
          </div>;
        })}
      </section>
      <section className="bg-white p-5 rounded-xl">
        <h2 className="font-bold mb-3">Replay history</h2>
        {REPLAY_SCENARIOS.map(s => {
          const runs = replayLogs.filter(r => r.scenario_id === s.id);
          return <div key={s.id} className="flex justify-between py-3 border-t border-slate-200 text-sm">
            <strong>{s.title}</strong><span>{runs.length} runs · {runs.filter(r => r.incident_id).length} alerts</span>
          </div>;
        })}
      </section>
    </div>
  </section>;
}
