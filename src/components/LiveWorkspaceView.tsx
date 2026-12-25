import React from 'react';
import { ControlRoomView } from './ControlRoomView';
import { DriverView } from './DriverView';

export const LiveWorkspaceView: React.FC = () => {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Live Demo</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Tap <strong>Manual SOS</strong> on the phone, then click <strong>Acknowledge</strong> in the control room. Updates appear immediately without refreshing.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <DriverView compact />
        <ControlRoomView compact />
      </div>
    </div>
  );
};
