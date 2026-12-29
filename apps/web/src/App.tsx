import { useEffect } from 'react';
import { ErrorBoundary } from './ErrorPages';
import { LanguageProvider, useLanguage } from './i18n';
import type { Copy } from './i18n';
import { PromotorApp } from './PromotorApp';
import { PublicApp } from './Public';

function pageTitle(path: string, t: Copy) {
  if (path === '/promotor' || path.startsWith('/admin')) return t.pageTitlePromotor;
  if (path === '/promotor/register') return t.pageTitlePromotorRegister;
  if (path === '/login') return t.pageTitleLogin;
  if (path === '/buyer/login' || path === '/buyer/verify') return t.pageTitleBuyerLogin;
  if (path === '/buyer/tickets') return t.pageTitleMyTickets;
  if (path === '/events' || path === '/events/') return t.pageTitleEvents;
  if (path.startsWith('/events/')) return t.pageTitleEventDetail;
  if (path.startsWith('/orders/')) return t.pageTitleOrder;
  if (path.startsWith('/mock-pay/')) return t.pageTitleMockPay;
  return t.pageTitleDefault;
}

function AppContent({ path }: { path: string }) {
  const { t } = useLanguage();
  useEffect(() => {
    document.title = `Ivento | ${pageTitle(path, t)}`;
  }, [path, t]);

  return path === '/promotor' || path === '/promotor/' || path.startsWith('/admin') ? (
    <PromotorApp />
  ) : (
    <PublicApp path={path} />
  );
}

export function App() {
  const path = window.location.pathname;
  return (
    <LanguageProvider>
      <ErrorBoundary>
        <AppContent path={path} />
      </ErrorBoundary>
    </LanguageProvider>
  );
}
