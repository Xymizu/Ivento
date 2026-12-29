import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { getMe } from './api';
import type { Me } from './api';
import { useLanguage } from './i18n';

type SiteHeaderProps = {
  ctaHref?: string;
  hideNav?: boolean;
};

function isPromoterArea() {
  const path = window.location.pathname;
  return path.startsWith('/promotor') || path.startsWith('/admin');
}

function isCurrentLink(href: string) {
  const path = window.location.pathname;
  if (href === '/events') {
    return path === '/events' || path === '/events/' || path.startsWith('/events/');
  }
  if (href === '/buyer/tickets') return path.startsWith('/buyer/tickets');
  if (href === '/promotor') return path.startsWith('/promotor');
  if (href === '/admin') return path.startsWith('/admin');
  if (href === '/login') return path === '/login' || path.startsWith('/buyer/login');
  return path === href;
}

export function SiteHeader({ ctaHref = '/events', hideNav = false }: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const { lang, setLang, t } = useLanguage();
  const promoterArea = isPromoterArea();

  useEffect(() => {
    if (promoterArea || hideNav) return;
    let cancelled = false;
    getMe()
      .then((account) => {
        if (!cancelled) setMe(account);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [promoterArea, hideNav]);

  const accountLink =
    me?.role === 'admin'
      ? { href: '/admin', label: t.navAdmin }
      : me?.role === 'promotor'
        ? { href: '/promotor', label: t.navPromotor }
        : null;
  const navLinks = promoterArea
    ? [{ href: '/events', label: t.navEvents }]
    : [
        { href: '/events', label: t.navEvents },
        { href: '/buyer/tickets', label: t.navTickets },
        ...(accountLink
          ? [accountLink]
          : [
              { href: '/promotor', label: t.navPromotor },
              ...(me?.role === 'buyer' ? [] : [{ href: '/login', label: t.navLogin }]),
            ]),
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
        {!promoterArea && (
          <a className="nav-cta-mobile" href={ctaHref} onClick={() => setOpen(false)}>
            {t.buyTickets}
          </a>
        )}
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
          {!hideNav &&
            navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={isCurrentLink(link.href) ? 'page' : undefined}
                onClick={() => setOpen(false)}
              >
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
          {!promoterArea && (
            <a className="nav-cta" href={ctaHref} onClick={() => setOpen(false)}>
              {t.buyTickets}
            </a>
          )}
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
  const promoterArea = isPromoterArea();
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-copy">
          <p className="footer-label">Ivento</p>
          <p className="footer-statement">{t.footerStatement}</p>
        </div>
        <nav className="footer-nav" aria-label={t.footerAria}>
          {!promoterArea && (
            <div className="footer-group">
              <p className="footer-group-label">{t.footerBuyerGroup}</p>
              <a href="/events">{t.footerEvents}</a>
              <a href="/buyer/tickets">{t.footerTickets}</a>
              <a href="/buyer/login">{t.footerLogin}</a>
            </div>
          )}
          <div className="footer-group">
            <p className="footer-group-label">{t.footerPromotorGroup}</p>
            <a href="/promotor">{t.footerPromotor}</a>
            <a href="/promotor/register">{t.footerRegister}</a>
          </div>
          <div className="footer-group">
            <p className="footer-group-label">{t.footerContactGroup}</p>
            <div className="footer-social">
              <a
                className="social-link"
                href="https://wa.me/6281234567890"
                target="_blank"
                rel="noreferrer"
                aria-label={t.footerWhatsapp}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20.5 11.5a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.7-4.2A8.5 8.5 0 1 1 20.5 11.5Z" />
                  <path
                    d="M9.2 8.6c.3-.1.6 0 .8.3l.7 1.2c.1.3.1.6-.1.8l-.5.6c.5 1 1.3 1.8 2.3 2.3l.6-.5c.2-.2.6-.2.8-.1l1.2.7c.3.2.4.5.3.8l-.4 1c-.1.3-.4.5-.7.5-3.1 0-6.4-3.3-6.4-6.4 0-.4.2-.7.5-.8Z"
                    fill="currentColor"
                    stroke="none"
                  />
                </svg>
              </a>
              <a
                className="social-link"
                href="https://instagram.com/ivento.id"
                target="_blank"
                rel="noreferrer"
                aria-label={t.footerInstagram}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
              </a>
              <a
                className="social-link"
                href="https://tiktok.com/@ivento.id"
                target="_blank"
                rel="noreferrer"
                aria-label={t.footerTiktok}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M14 3v10.5a3.5 3.5 0 1 1-3-3.46" />
                  <path d="M14 3c.6 2.3 2.2 3.8 4.5 4.1" />
                </svg>
              </a>
              <a
                className="social-link"
                href="https://x.com/ivento_id"
                target="_blank"
                rel="noreferrer"
                aria-label={t.footerX}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 4l16 16M20 4L4 20" />
                </svg>
              </a>
            </div>
          </div>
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
