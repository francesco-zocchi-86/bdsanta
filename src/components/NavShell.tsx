import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  ClipboardList,
  Compass,
  Headphones,
  Layers,
  LayoutGrid,
  MessageSquareHeart,
  ShieldAlert,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import type { AppRoute, ViewId } from '../types';

export interface NavShellProps {
  activeView: ViewId;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

const SECONDARY_VIEWS: ReadonlyArray<{
  view: ViewId;
  label: string;
  icon: typeof Sparkles;
}> = [
  { view: 'reset', label: 'Brain Reset', icon: Sparkles },
  { view: 'prep', label: 'Meeting Prep', icon: ClipboardList },
  { view: 'assisted', label: 'Assisted Mode', icon: Headphones },
  { view: 'cards', label: '32 Carte', icon: Layers },
  { view: 'log', label: 'Recovery Log', icon: BookOpen },
];

const SECONDARY_VIEW_SET = new Set<ViewId>(SECONDARY_VIEWS.map((item) => item.view));

export function NavShell({ activeView, onNavigate, children }: NavShellProps) {
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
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

  const navigateAndClose = (route: AppRoute) => {
    setMoreOpen(false);
    onNavigate(route);
  };

  const isSecondaryActive = SECONDARY_VIEW_SET.has(activeView);

  return (
    <div className="app-shell">
      <header className="console-header">
        <div className="console-header-inner">
          <div className="brand-block">
            <h1 className="brand-title">
              <span className="brand-dot" aria-hidden="true" />
              <span>ANDREACALM™ AI</span>
            </h1>
            <p className="brand-subtitle">Vocal Headroom &amp; Patience Console</p>
          </div>

          <div
            className="status-pill"
            title="Elaborazione audio 100% locale sul dispositivo"
          >
            <span
              className={isOnline ? 'status-pill-dot' : 'status-pill-dot offline'}
              aria-hidden="true"
            />
            <span>{isOnline ? '100% Locale' : 'Offline · Locale'}</span>
          </div>
        </div>
      </header>

      <main className="app-main">{children}</main>

      {moreOpen && (
        <>
          <div
            className="more-drawer-backdrop"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="more-drawer" role="dialog" aria-label="Strumenti aggiuntivi">
            <div className="more-drawer-card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <span className="mono muted" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                  MODULI SECONDARI &amp; TOOLKIT
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 36, padding: '4px 10px' }}
                  onClick={() => setMoreOpen(false)}
                  aria-label="Chiudi menu rapido"
                >
                  <X size={16} />
                  <span>Chiudi</span>
                </button>
              </div>

              <div className="more-drawer-grid">
                {SECONDARY_VIEWS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.view;
                  return (
                    <button
                      key={item.view}
                      type="button"
                      className={isActive ? 'more-drawer-btn active' : 'more-drawer-btn'}
                      onClick={() => navigateAndClose({ view: item.view })}
                    >
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      <nav className="bottom-nav" aria-label="Navigazione principale">
        <div className="bottom-nav-inner">
          <button
            type="button"
            className={activeView === 'agc' ? 'bottom-nav-item active' : 'bottom-nav-item'}
            onClick={() => navigateAndClose({ view: 'agc' })}
          >
            <Activity size={18} />
            <span>AGC</span>
          </button>

          <button
            type="button"
            className={activeView === 'calm' ? 'bottom-nav-item active' : 'bottom-nav-item'}
            onClick={() => navigateAndClose({ view: 'calm' })}
          >
            <ShieldAlert size={18} />
            <span>Calm</span>
          </button>

          <button
            type="button"
            className={activeView === 'zen' ? 'bottom-nav-item active' : 'bottom-nav-item'}
            onClick={() => navigateAndClose({ view: 'zen' })}
          >
            <Wind size={18} />
            <span>Zen</span>
          </button>

          <button
            type="button"
            className={
              activeView === 'diplomatic' ? 'bottom-nav-item active' : 'bottom-nav-item'
            }
            onClick={() => navigateAndClose({ view: 'diplomatic' })}
          >
            <MessageSquareHeart size={18} />
            <span>Diplomatic</span>
          </button>

          <button
            type="button"
            className={
              isSecondaryActive || moreOpen ? 'bottom-nav-item active' : 'bottom-nav-item'
            }
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
          >
            {isSecondaryActive ? <Compass size={18} /> : <LayoutGrid size={18} />}
            <span>Altro</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
