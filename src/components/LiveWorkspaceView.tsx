import React from 'react';
import { ControlRoomView } from './ControlRoomView';
import { DriverView } from './DriverView';

export const LiveWorkspaceView: React.FC = () => {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-[#0b2535] to-teal-900 text-white p-5 sm:p-7">
        <div className="text-xs font-bold tracking-widest text-teal-300">CODE TITANS · GOLDEN HOUR</div>
        <div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold">From impact to ER handoff</h1>
          <p className="text-sm text-slate-200 mt-2">
            Try Manual SOS below, then acknowledge the case and assign a crew. Use Driver for a 10-second safety check.
          </p>
          <nav aria-label="Demo steps" className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2">
            {['Driver & sensors','Dispatch','Crew & hospital','Results'].map((label,i) =>
              <a key={label} href={'#/'+['driver','control','crew','results'][i]} className="rounded-lg border border-white/20 p-3 text-sm font-semibold hover:bg-white/10">
                <span className="text-teal-300 mr-2">0{i+1}</span>{label}
              </a>)}
          </nav>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <DriverView compact />
        <ControlRoomView compact />
      </div>
    </div>
  );
};
