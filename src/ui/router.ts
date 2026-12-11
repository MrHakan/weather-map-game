import { useEffect, useState } from 'react';

export type Route = 'home' | 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5' | 'sandbox' | 'sources';
const ROUTES: Route[] = ['home', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'sandbox', 'sources'];

function parse(hash: string): Route {
  const r = hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(r) ? r : 'home';
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function href(r: Route): string {
  return r === 'home' ? '#/' : `#/${r}`;
}
