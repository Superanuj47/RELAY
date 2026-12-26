import type {Incident} from '../types/relay';
import {Check} from 'lucide-react';

export function CasePath({incident:i,compact=false}:{incident:Incident;compact?:boolean}) {
  const stages = [
    ['Alert',i.received_at], ['Desk',i.acknowledged_at], ['Assigned',i.assigned_at],
    ['Accepted',i.crew_accepted_at], ['On scene',i.on_scene_at],
    ['Hospital',i.hospital_confirmed_at], ['Handoff',i.handoff_at]
  ] as const;
  const next = i.closed_at || i.handoff_at ? -1 : stages.findIndex(([,at])=>!at);
  return <ol aria-label="Case milestones" className={'pathway'+(compact?' small':'')}>
    {stages.map(([label,at],index)=><li key={label} className={at?'done':index===next?'next':''}>
      <i>{at && <Check size={11} strokeWidth={3}/>}</i>
      <span>{label}</span>
      {!compact && <time>{at ? new Date(at).toLocaleTimeString('en-GB') : index===next?'Pending':'—'}</time>}
    </li>)}
  </ol>;
}
