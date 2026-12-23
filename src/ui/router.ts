import { useEffect, useState } from 'react';

export const PAGES = ['home', 'course', 'practice', 'mission', 'daily', 'live', 'sandbox'] as const;
export type Page = (typeof PAGES)[number];
export interface Route {
  page: Page;
  /** the rest of the path: lesson id, mission and chart number, or a shared sandbox */
  args: string[];
}

/** Links to the first version of the game still lead somewhere sensible. */
const OLD: Record<string, string> = { ch1: 'course/pressure', ch2: 'course/fronts', ch3: 'course/cyclone', ch4: 'mission', ch5: 'live', sources: 'home' };

export function parseRoute(hash: string): Route {
  let path = hash.replace(/^#\/?/, '');
  path = OLD[path] ?? path;
  const [page, ...args] = path.split('/').filter(Boolean);
  return PAGES.includes(page as Page) ? { page: page as Page, args: args.map(decodeURIComponent) } : { page: 'home', args: [] };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const href = (page: Page, ...args: (string | number)[]) => (page === 'home' ? '#/' : `#/${[page, ...args].join('/')}`);
export const go = (page: Page, ...args: (string | number)[]) => {
  window.location.hash = href(page, ...args);
};
