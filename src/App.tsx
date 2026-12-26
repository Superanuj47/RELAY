import React, { useEffect, useState } from 'react';
import { Cpu, Activity, ChartNoAxesColumn, Columns2, Monitor, RotateCcw, Smartphone, Truck, X } from 'lucide-react';
import { ControlRoomView } from './components/ControlRoomView';
import { CrewHospitalView } from './components/CrewHospitalView';
import { DriverView } from './components/DriverView';
import { LiveWorkspaceView } from './components/LiveWorkspaceView';
import { SimulationBanner } from './components/SimulationBanner';
import { useRelay } from './context/RelayContext';

const Hardware = React.lazy(() => import('./components/Hardware'));
import { Pairing, Phone } from './components/Pairing';
import { Results } from './components/Results';
type TabId = 'demo' | 'driver' | 'control' | 'crew' | 'results' | 'hardware';

const VALID_TABS: TabId[] = ['demo', 'driver', 'control', 'crew', 'results', 'hardware'];

function readHashTab(): TabId {
  if (typeof window === 'undefined') return 'demo';
  const cleaned = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (/^phone\/[a-f0-9]{32}$/.test(cleaned)) return 'driver';
  if (cleaned === 'hospital') return 'crew';
  if (cleaned === 'split') return 'demo';
  return (VALID_TABS.includes(cleaned as TabId) ? cleaned : 'demo') as TabId;
}

export default function App() {
  const { state, loading, toasts, dismissToast, resetDemoData } = useRelay();
  const [tab, setTab] = useState<TabId>(() => readHashTab());

  useEffect(() => {
    const onHashChange = () => { setTab(readHashTab()); window.scrollTo(0,0); };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (/^#\/phone\/[a-f0-9]{32}$/.test(location.hash)) return <Phone key={location.hash}/>;

  const navigate = (next: TabId) => {
    setTab(next);
    window.location.hash = `/${next}`;
  };

  const unackCount = state.incidents.filter((i) => i.status === 'alert_received').length;
  const crewCount =
    state.incidents.filter((i) => i.status === 'unit_assigned').length +
    state.hospitalNotices.filter((n) => n.status === 'sent').length;

  const navItems: { id: TabId; label: string; icon: React.ReactNode; badge?: number; badgeClass?: string }[] = [
    { id: 'demo', label: 'Desk', icon: <Columns2 className="w-4 h-4" /> },
    { id: 'driver', label: 'Driver', icon: <Smartphone className="w-4 h-4" /> },
    {
      id: 'control',
      label: 'Control Room',
      icon: <Monitor className="w-4 h-4" />,
      badge: unackCount,
      badgeClass: 'bg-red-500 text-white',
    },
    {
      id: 'crew',
      label: 'Crew & Hospital',
      icon: <Truck className="w-4 h-4" />,
      badge: crewCount,
      badgeClass: 'bg-amber-500 text-white',
    },
    { id: 'hardware', label: 'Hardware', icon: <Cpu className="w-4 h-4" /> },
    { id: 'results', label: 'Results', icon: <ChartNoAxesColumn className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7F8] text-slate-900">
      <SimulationBanner />

      <header className="bg-[#0B2535] text-white sticky top-0 z-30 border-b border-slate-700/50">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => navigate('demo')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <Activity className="relay-mark"/>
            <span className="text-lg font-bold tracking-tight text-white">Relay</span>
          </button>

          <nav className="flex flex-wrap items-center gap-1 order-3 sm:order-2 w-full sm:w-auto">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id} aria-current={active ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none tabular-nums ${item.badgeClass}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            onClick={() => { if (window.confirm('Reset demo incidents and results?')) void resetDemoData(); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 shrink-0 cursor-pointer order-2 sm:order-3"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset demo
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {!loading && <Pairing/>}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Loading Relay...
          </div>
        ) : tab === 'hardware' ? (
          <React.Suspense fallback="Loading wiring guide…"><Hardware /></React.Suspense>
        ) : tab === 'results' ? (
          <Results />
        ) : tab === 'demo' ? (
          <LiveWorkspaceView />
        ) : tab === 'driver' ? (
          <DriverView />
        ) : tab === 'control' ? (
          <ControlRoomView />
        ) : (
          <CrewHospitalView />
        )}
      </main>

      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-lg text-sm font-medium flex items-center justify-between gap-3 ${
              toast.tone === 'success'
                ? 'bg-emerald-900 text-emerald-50 border-emerald-700'
                : toast.tone === 'error'
                ? 'bg-red-900 text-red-50 border-red-700'
                : toast.tone === 'warning'
                ? 'bg-amber-900 text-amber-50 border-amber-700'
                : 'bg-slate-900 text-slate-100 border-slate-700'
            }`}
          >
            <span>{toast.text}</span>
            <button
              onClick={() => dismissToast(toast.id)}
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
