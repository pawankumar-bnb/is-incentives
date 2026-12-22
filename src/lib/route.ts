import { useCallback, useEffect, useState } from 'react';

export type Page = 'home' | 'me' | 'board' | 'policy' | 'data' | 'export' | 'upload';
export interface Route {
  page: Page;
  empId?: string;
  month?: string;
}

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const month = new URLSearchParams(query).get('m') ?? undefined;
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'me' && parts[1]) return { page: 'me', empId: decodeURIComponent(parts[1]), month };
  if (parts[0] === 'leaderboard') return { page: 'board', month };
  if (parts[0] === 'policy') return { page: 'policy', month };
  if (parts[0] === 'data') return { page: 'data', month };
  if (parts[0] === 'export') return { page: 'export', month };
  if (parts[0] === 'upload') return { page: 'upload', month };
  return { page: 'home', month };
}

export function toHash(r: Route): string {
  const q = r.month ? `?m=${r.month}` : '';
  switch (r.page) {
    case 'me':
      return `#/me/${encodeURIComponent(r.empId ?? '')}${q}`;
    case 'board':
      return `#/leaderboard${q}`;
    case 'policy':
      return `#/policy${q}`;
    case 'data':
      return `#/data${q}`;
    case 'export':
      return `#/export${q}`;
    case 'upload':
      return `#/upload${q}`;
    default:
      return `#/${q}`;
  }
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () =>
      setRoute((prev) => {
        const next = parseHash(window.location.hash);
        if (next.page !== prev.page || next.empId !== prev.empId) window.scrollTo({ top: 0 });
        return next;
      });
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route) => {
    const h = toHash(r);
    if (h !== window.location.hash) window.location.hash = h;
  }, []);
  return [route, go] as const;
}
