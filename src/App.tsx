import { useCallback, useEffect, useState } from 'react';
import { NavShell } from './components/NavShell';
import type { AppRoute } from './types';
import { parseRoute, syncRouteToHistory } from './utils/deepLink';
import { BrainResetView } from './views/BrainResetView';
import { HomeView } from './views/HomeView';
import { VuMeterView } from './views/VuMeterView';
import { ZenView } from './views/ZenView';

function readInitialRoute(): AppRoute {
  if (typeof window === 'undefined') {
    return { view: 'home' };
  }
  return parseRoute(window.location.search);
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);

  useEffect(() => {
    syncRouteToHistory(route);
  }, [route]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const handlePopState = () => {
      setRoute(parseRoute(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const handleNavigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
  }, []);

  const handleSessionChange = useCallback((sessionId?: string) => {
    setRoute(sessionId ? { view: 'zen', session: sessionId } : { view: 'zen' });
  }, []);

  const handleGameChange = useCallback((gameId?: string) => {
    setRoute(gameId ? { view: 'reset', game: gameId } : { view: 'reset' });
  }, []);

  const renderActiveView = () => {
    if (route.view === 'home') {
      return <HomeView onNavigate={handleNavigate} />;
    }
    if (route.view === 'zen') {
      return (
        <ZenView
          initialSessionId={route.session}
          onSessionChange={handleSessionChange}
        />
      );
    }
    if (route.view === 'reset') {
      return (
        <BrainResetView
          initialGameId={route.game}
          onGameChange={handleGameChange}
        />
      );
    }
    return <VuMeterView onNavigate={handleNavigate} />;
  };

  return (
    <NavShell activeView={route.view} onNavigate={handleNavigate}>
      {renderActiveView()}
    </NavShell>
  );
}

export default App;
