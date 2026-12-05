import type { AppRoute, EscalationLevel, ViewId } from '../types';

export const VALID_VIEWS: readonly ViewId[] = [
  'agc',
  'calm',
  'zen',
  'diplomatic',
  'reset',
  'prep',
  'assisted',
  'cards',
  'log',
] as const;

const VALID_VIEW_SET = new Set<string>(VALID_VIEWS);

function isValidView(value: string | null): value is ViewId {
  return value !== null && VALID_VIEW_SET.has(value);
}

function parseEscalationLevel(value: string | null): EscalationLevel | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number.parseInt(value, 10);
  if (parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4 || parsed === 5) {
    return parsed;
  }
  return undefined;
}

export function parseRoute(search: string): AppRoute {
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalizedSearch);

  const rawView = params.get('view');
  const view: ViewId = isValidView(rawView) ? rawView : 'agc';

  const route: AppRoute = { view };

  const level = parseEscalationLevel(params.get('level'));
  if (level !== undefined) {
    route.level = level;
  }

  const session = params.get('session')?.trim();
  if (session) {
    route.session = session;
  }

  const card = params.get('card')?.trim();
  if (card) {
    route.card = card;
  }

  return route;
}

export function buildRouteUrl(route: AppRoute): string {
  const params = new URLSearchParams();
  params.set('view', route.view);

  if (route.level !== undefined) {
    params.set('level', String(route.level));
  }
  if (route.session && route.session.trim().length > 0) {
    params.set('session', route.session.trim());
  }
  if (route.card && route.card.trim().length > 0) {
    params.set('card', route.card.trim());
  }

  const query = params.toString();
  if (typeof window !== 'undefined' && typeof window.location !== 'undefined') {
    return `${window.location.pathname}?${query}`;
  }
  return `?${query}`;
}

export function syncRouteToHistory(route: AppRoute): void {
  if (
    typeof window === 'undefined' ||
    typeof window.history === 'undefined' ||
    typeof window.history.replaceState !== 'function'
  ) {
    return;
  }
  const url = buildRouteUrl(route);
  window.history.replaceState(null, '', url);
}
