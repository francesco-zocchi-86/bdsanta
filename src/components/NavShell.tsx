import { useEffect, useState, type ReactNode } from 'react';
import { Activity, Gamepad2, Wind } from 'lucide-react';
import type { AppRoute, ViewId } from '../types';

export interface NavShellProps {
  activeView: ViewId;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

const TOP_TABS: ReadonlyArray<{
  view: ViewId;
  label: string;
  icon: typeof Activity;
}> = [
  { view: 'vu', label: 'VU Meter', icon: Activity },
  { view: 'zen', label: 'Zen', icon: Wind },
  { view: 'reset', label: 'Reset', icon: Gamepad2 },
];

export function NavShell({ activeView, onNavigate, children }: NavShellProps) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="top-header-inner">
          <div className="top-brand-row">
            <div className="top-brand-left">
              <h1 className="top-brand-title">
                <span className="brand-dot" aria-hidden="true" />
                <span>ANDREACALM™</span>
              </h1>
              <span className="top-brand-sub">BDSanta 2026</span>
            </div>

            <div
              className="top-status-pill"
              title="Elaborazione audio 100% locale sul dispositivo"
            >
              <span
                className={isOnline ? 'status-pill-dot' : 'status-pill-dot offline'}
                aria-hidden="true"
              />
              <span>{isOnline ? 'Locale' : 'Offline'}</span>
            </div>
          </div>

          <nav className="top-tabs" aria-label="Navigazione principale">
            {TOP_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeView === tab.view;
              return (
                <button
                  key={tab.view}
                  type="button"
                  className={isActive ? 'top-tab active' : 'top-tab'}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate({ view: tab.view })}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="app-main">{children}</main>
    </div>
  );
}
