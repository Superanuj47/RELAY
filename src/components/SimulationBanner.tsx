import React from 'react';
import { useRelay } from '../context/RelayContext';

export const SimulationBanner: React.FC = () => {
  const { repository } = useRelay();

  return (
    <div className="bg-[#081C29] text-slate-200 px-4 sm:px-6 py-1.5 text-xs flex items-center justify-between gap-3">
      <span className="truncate">
        <strong className="text-amber-300 font-semibold">Simulation only</strong>
        <span className="text-slate-300"> · Fictional data · Does not contact emergency services</span>
      </span>
      <span className="shrink-0 text-[11px] font-medium text-teal-300">
        {repository.modeLabel}
      </span>
    </div>
  );
};
