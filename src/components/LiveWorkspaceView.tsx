import {ControlRoomView} from './ControlRoomView';
import {DriverView} from './DriverView';
import {useRelay} from '../context/RelayContext';

export function LiveWorkspaceView() {
  const {state,nowMs,offlineQueue} = useRelay();
  return <div className="dispatch">
    <div className="desk-title">
      <h1>Dispatch desk</h1>
      <span>Bengaluru &nbsp; / &nbsp; {new Date(nowMs).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata'})} IST</span>
    </div>
    <div className="readouts">
      {[
        ['Open incidents',state.incidents.filter(i=>!i.closed_at && !i.handoff_at).length,'control'],
        ['Available units',state.units.filter(u=>u.status==='available').length,'control'],
        ['Trauma sites listed available',state.hospitals.filter(h=>h.is_trauma_facility && h.status==='available').length,'crew'],
        ['Unsent alerts',offlineQueue.length,'results']
      ].map(([label,n,route])=><a key={label} href={'#/'+route}><b>{String(n).padStart(2,'0')}</b>{label}</a>)}
    </div>
    <div className="desk-grid">
      <ControlRoomView compact/>
      <aside><DriverView compact/>
        <a className="bench-link" href="#/hardware"><img src="/wiring.svg" alt=""/>ESP32 wiring guide <span>↗</span></a>
      </aside>
    </div>
  </div>;
}
