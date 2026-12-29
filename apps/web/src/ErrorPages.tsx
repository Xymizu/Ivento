import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { useLanguage } from './i18n';
import { SiteFooter, SiteHeader } from './SiteChrome';

export function NotFoundPage() {
  const { t } = useLanguage();
  return (
    <section className="panel narrow-panel error-page" role="alert">
      <p className="error-code">404</p>
      <h1>{t.notFoundTitle}</h1>
      <p>{t.notFoundBody}</p>
      <a className="button" href="/">
        {t.myTicketsBrowse}
      </a>
    </section>
  );
}

function ServerErrorPage() {
  const { t } = useLanguage();
  return (
    <div id="top" className="site-shell">
      <SiteHeader hideNav />
      <main className="page narrow">
        <section className="panel narrow-panel error-page" role="alert">
          <p className="error-code">500</p>
          <h1>{t.serverErrorTitle}</h1>
          <p>{t.serverErrorBody}</p>
          <div className="actions">
            <button type="button" onClick={() => window.location.reload()}>
              {t.reloadPage}
            </button>
            <a className="button ghost" href="/">
              {t.myTicketsBrowse}
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info);
  }

  render() {
    return this.state.hasError ? <ServerErrorPage /> : this.props.children;
  }
}
