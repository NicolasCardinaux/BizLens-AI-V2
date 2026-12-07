import { useState, useEffect } from 'react';

/**
 * Returns true if the window currently matches the given CSS media query.
 * Updates reactively on viewport resize.
 *
 * @example
 * const isMobile = useMediaQuery('(max-width: 639px)');
 * const isTablet = useMediaQuery('(min-width: 640px) and (max-width: 1023px)');
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql     = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);

    setMatches(mql.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

/* ── Pre-defined breakpoints ─────────────────────────────────── */

/** < 640px */
export const useMobile  = () => useMediaQuery('(max-width: 639px)');
/** 640px – 1023px */
export const useTablet  = () => useMediaQuery('(min-width: 640px) and (max-width: 1023px)');
/** ≥ 1024px */
export const useDesktop = () => useMediaQuery('(min-width: 1024px)');
