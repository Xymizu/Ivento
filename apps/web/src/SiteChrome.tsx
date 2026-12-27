import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useLanguage } from './i18n';

type SiteHeaderProps = {
  ctaHref?: string;
};

export function SiteHeader({ ctaHref = '/#events' }: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const { lang, setLang, t } = useLanguage();
  const navLinks = [
    { href: '/#events', label: t.navEvents },
    { href: '/buyer/tickets', label: t.navTickets },
    { href: '/login', label: t.navLogin },
  ];

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <a className="site-brand" href="/" aria-label={t.brandAria}>
          Ivento<span aria-hidden="true">.</span>
        </a>
        <a className="nav-cta-mobile" href={ctaHref} onClick={() => setOpen(false)}>
          {t.buyTickets}
        </a>
        <button
          type="button"
          className="nav-toggle"
          aria-label={open ? t.menuClose : t.menuOpen}
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="nav-toggle-bars" aria-hidden="true" />
        </button>
        <nav id="site-nav" className={open ? 'site-nav open' : 'site-nav'} aria-label={t.navAria}>
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
          <div className="lang-switch" role="group" aria-label={t.langLabel}>
            <button
              type="button"
              aria-pressed={lang === 'id'}
              onClick={() => {
                setLang('id');
                setOpen(false);
              }}
            >
              ID
            </button>
            <button
              type="button"
              aria-pressed={lang === 'en'}
              onClick={() => {
                setLang('en');
                setOpen(false);
              }}
            >
              EN
            </button>
          </div>
          <a className="nav-cta" href={ctaHref} onClick={() => setOpen(false)}>
            {t.buyTickets}
          </a>
        </nav>
      </div>
    </header>
  );
}

export function MobileTicketCta({ href }: { href: string }) {
  const { t } = useLanguage();
  return (
    <a className="mobile-ticket-cta" href={href}>
      {t.buyTickets}
    </a>
  );
}

export function DashboardLayout<K extends string>({
  eyebrow,
  title,
  tabs,
  active,
  onSelect,
  onLogout,
  children,
}: {
  eyebrow: string;
  title: string;
  tabs: { key: K; label: string }[];
  active: K;
  onSelect: (key: K) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <main className="page dashboard">
      <div className="topbar">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
        </div>
        <button type="button" className="ghost" onClick={onLogout}>
          {t.logout}
        </button>
      </div>
      <div className="dashboard-layout">
        <nav className="dashboard-nav" aria-label={t.dashboardNavAria(eyebrow)}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-current={active === tab.key ? 'page' : undefined}
              onClick={() => onSelect(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="dashboard-body">{children}</div>
      </div>
    </main>
  );
}

export function SiteFooter() {
  const { t } = useLanguage();
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-copy">
          <p className="footer-label">Ivento</p>
          <p className="footer-statement">{t.footerStatement}</p>
        </div>
        <nav className="footer-nav" aria-label={t.footerAria}>
          <a href="/">{t.footerEvents}</a>
          <a href="/buyer/login">{t.footerLogin}</a>
          <a href="/buyer/tickets">{t.footerTickets}</a>
          <a href="/promotor">{t.footerPromotor}</a>
          <a href="/promotor/register">{t.footerRegister}</a>
        </nav>
      </div>
      <a className="footer-wordmark" href="#top" aria-label={t.footerTopAria}>
        Ivento<span aria-hidden="true">.</span>
      </a>
      <div className="footer-bottom">
        <span>© 2026 Ivento</span>
        <a href="#top">{t.backToTop}</a>
        <span className="footer-prompt">{t.footerPrompt}</span>
      </div>
    </footer>
  );
}
