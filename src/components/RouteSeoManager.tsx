import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getLocaleFromPath } from '../i18n';
import { applyRouteSeoTransition } from '../services/seoService';

/**
 * Keeps <title>, <meta>, <link rel="canonical">, hreflang alternates, and <html lang dir>
 * synchronized on every router transition. Self-hosted Urdu fonts load via CSS @font-face.
 */
export function RouteSeoManager() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const locale = getLocaleFromPath(pathname);
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ur' ? 'rtl' : 'ltr';

    applyRouteSeoTransition(pathname, search);
  }, [pathname, search]);

  return null;
}
