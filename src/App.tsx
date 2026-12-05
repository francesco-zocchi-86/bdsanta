import { useCallback, useEffect, useState } from 'react';
import { NavShell } from './components/NavShell';
import type { AppRoute, EscalationLevel } from './types';
import { parseRoute, syncRouteToHistory } from './utils/deepLink';
import { AgcView } from './views/AgcView';
import { BrainResetView } from './views/BrainResetView';
import { DailyZenView } from './views/DailyZenView';
import { DeckLogView } from './views/DeckLogView';
import { DiplomaticAiView } from './views/DiplomaticAiView';
import { EmergencyCalmView } from './views/EmergencyCalmView';
import { MeetingAssistedView } from './views/MeetingAssistedView';

function readInitialRoute(): AppRoute {
  if (typeof window === 'undefined') {
    return { view: 'agc' };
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

  const handleLevelChange = useCallback((level: EscalationLevel) => {
    setRoute({
      view: 'calm',
      level,
    });
  }, []);

  const handleSessionChange = useCallback((session: string) => {
    setRoute({
      view: 'zen',
      session,
    });
  }, []);

  const handleMeetingModeChange = useCallback((mode: 'prep' | 'assisted') => {
    setRoute({ view: mode });
  }, []);

  const handleDeckModeChange = useCallback((mode: 'cards' | 'log') => {
    setRoute((prev) =>
      mode === 'cards'
        ? { view: 'cards', ...(prev.card ? { card: prev.card } : {}) }
        : { view: 'log' },
    );
  }, []);

  const handleCardSelect = useCallback((slug?: string) => {
    setRoute((prev) => ({
      view: prev.view === 'log' ? 'log' : 'cards',
      ...(slug ? { card: slug } : {}),
    }));
  }, []);

  const renderActiveView = () => {
    switch (route.view) {
      case 'agc':
        return <AgcView onNavigate={handleNavigate} />;
      case 'calm':
        return (
          <EmergencyCalmView
            initialLevel={route.level}
            onLevelChange={handleLevelChange}
            onNavigate={handleNavigate}
          />
        );
      case 'zen':
        return (
          <DailyZenView
            initialSessionId={route.session}
            onSessionChange={handleSessionChange}
          />
        );
      case 'diplomatic':
        return <DiplomaticAiView />;
      case 'reset':
        return <BrainResetView onNavigate={handleNavigate} />;
      case 'prep':
      case 'assisted':
        return (
          <MeetingAssistedView
            mode={route.view === 'assisted' ? 'assisted' : 'prep'}
            onModeChange={handleMeetingModeChange}
            onNavigate={handleNavigate}
          />
        );
      case 'cards':
      case 'log':
        return (
          <DeckLogView
            mode={route.view === 'log' ? 'log' : 'cards'}
            initialCardSlug={route.card}
            onModeChange={handleDeckModeChange}
            onCardSelect={handleCardSelect}
          />
        );
    }
  };

  return (
    <NavShell activeView={route.view} onNavigate={handleNavigate}>
      {renderActiveView()}
    </NavShell>
  );
}

export default App;
