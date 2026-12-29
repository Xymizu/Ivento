import { Fragment, useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, RefObject } from 'react';
import { BuyerLogin, BuyerVerify, LoginChoice, PromotorRegister } from './Account';
import { BuyerTickets } from './BuyerTickets';
import { ApiError, createOrder, getPublicEvent, listPublicEvents, setEventNotification } from './api';
import type { PublicCategory, PublicEvent, PublicEventFilters } from './api';
import { Countdown } from './Countdown';
import { NotFoundPage } from './ErrorPages';
import { DetailSkeleton, EventCardsSkeleton } from './Skeleton';
import {
  getPendingOrder,
  MockPayPage,
  OrderPage,
  savePendingOrder,
} from './OrderStatus';
import { MobileTicketCta, SiteFooter, SiteHeader } from './SiteChrome';
import { formatters, useLanguage } from './i18n';
import type { Copy } from './i18n';

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

function currentPrice(category: PublicCategory, now: number): number | null {
  if (category.sale_windows.length === 0) return category.price;
  const active = category.sale_windows.find(
    (w) => Date.parse(w.starts_at) <= now && now < Date.parse(w.ends_at),
  );
  return active ? active.price : null;
}

function nextSaleStart(category: PublicCategory, now: number): string | null {
  const upcoming = category.sale_windows
    .filter((w) => Date.parse(w.starts_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return upcoming[0]?.starts_at ?? null;
}

type TicketStatus = 'available' | 'soldout' | 'upcoming';
type EventStatus = TicketStatus | 'none';

function categoryStatus(category: PublicCategory, now: number): TicketStatus {
  if (category.remaining <= 0) return 'soldout';
  return currentPrice(category, now) === null ? 'upcoming' : 'available';
}

function eventStatus(
  event: PublicEvent,
  now: number,
  t: Copy,
): { key: EventStatus; label: string } {
  if (event.categories.length === 0) return { key: 'none', label: t.noTickets };
  const keys = event.categories.map((category) => categoryStatus(category, now));
  if (keys.includes('available')) return { key: 'available', label: t.ticketsAvailable };
  if (keys.includes('upcoming')) return { key: 'upcoming', label: t.notOnSale };
  return { key: 'soldout', label: t.soldOut };
}

function availablePrices(event: PublicEvent, now: number) {
  return event.categories
    .filter((category) => categoryStatus(category, now) === 'available')
    .map((category) => currentPrice(category, now))
    .filter((price): price is number => price !== null);
}

function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    load()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [...deps, attempt]);

  return { data, error, retry: () => setAttempt((n) => n + 1) };
}

function useReveal() {
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
    );
    const scan = () => {
      main
        .querySelectorAll<HTMLElement>('[data-reveal]:not(.is-visible)')
        .forEach((el) => observer.observe(el));
    };
    scan();
    const mutations = new MutationObserver(scan);
    mutations.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, []);
}

export function PublicApp({ path }: { path: string }) {
  const { t } = useLanguage();
  useReveal();
  const detail = /^\/events\/([^/]+)\/?$/.exec(path);
  const order = /^\/orders\/([^/]+)\/?$/.exec(path);
  const mockPay = /^\/mock-pay\/([^/]+)\/?$/.exec(path);
  const verifyToken = new URLSearchParams(window.location.search).get('token');
  const home = path === '/';
  const catalog = path === '/events' || path === '/events/';
  const detailId = detail ? decodeURIComponent(detail[1]) : null;
  const mobileCta = home ? '#events' : detailId ? '#tiket' : null;
  const ctaHref = mobileCta ?? '/events';
  const pendingOrder = path.startsWith('/orders/') ? null : getPendingOrder();
  const shell = (
    <div id="top" className={mobileCta ? 'site-shell has-mobile-cta' : 'site-shell'}>
      <SiteHeader ctaHref={ctaHref} />
      {pendingOrder && (
        <div className="pending-order-bar">
          <div className="container">
            <span>{t.pendingBarText}</span>
            <a href={`/orders/${encodeURIComponent(pendingOrder.accessToken)}`}>
              {t.pendingBarLink}
            </a>
          </div>
        </div>
      )}
      <main id="main">
        {home ? (
          <EventList />
        ) : (
          <div className="page">
            {catalog ? (
              <EventCatalog />
            ) : detailId ? (
              <EventDetail id={detailId} />
            ) : order ? (
              <OrderPage accessToken={decodeURIComponent(order[1])} />
            ) : mockPay ? (
              <MockPayPage orderId={decodeURIComponent(mockPay[1])} />
            ) : path === '/login' ? (
              <LoginChoice />
            ) : path === '/buyer/login' ? (
              <BuyerLogin />
            ) : path === '/buyer/verify' ? (
              verifyToken ? (
                <BuyerVerify token={verifyToken} />
              ) : (
                <section className="panel narrow-panel">
                  <h1>{t.invalidLinkTitle}</h1>
                  <p>
                    <a href="/buyer/login">{t.requestNewLink}</a>
                  </p>
                </section>
              )
            ) : path === '/buyer/tickets' ? (
              <BuyerTickets />
            ) : path === '/promotor/register' ? (
              <PromotorRegister />
            ) : (
              <NotFoundPage />
            )}
          </div>
        )}
      </main>
      <SiteFooter />
      {mobileCta && <MobileTicketCta href={mobileCta} />}
    </div>
  );
  return shell;
}

const emptyFilterForm = { q: '', city: '', category: '', dateFrom: '', dateTo: '' };
const HOME_PREVIEW_SIZE = 6;
const CATALOG_PAGE_SIZE = 9;

function EventList() {
  const { t } = useLanguage();
  const { data, error, retry } = useLoad(
    () => listPublicEvents({ page: 1, limit: HOME_PREVIEW_SIZE }),
    [],
  );
  const now = data ? Date.parse(data.server_time) : Date.now();
  const upcoming =
    data?.events.filter((event) => Date.parse(event.starts_at) >= now) ?? [];
  const featured = upcoming[0] ?? null;
  const fanEvents = [
    ...upcoming.filter((event) => event.featured),
    ...upcoming.filter((event) => !event.featured),
  ].slice(0, 5);

  return (
    <>
      <Hero
        featured={featured}
        fanEvents={fanEvents}
        serverTime={data?.server_time}
        loading={data === null && !error}
      />
      {featured && data && <FeatureBand event={featured} serverTime={data.server_time} />}
      <Statement />
      <section id="events" aria-labelledby="events-title" className="events-section">
        <div className="container">
          <div className="section-heading" data-reveal>
            <p className="eyebrow">{t.eventsEyebrow}</p>
            <h2 id="events-title" className="display-title">
              {t.eventsTitle}
            </h2>
          </div>
          {error ? (
            <div className="notice error" role="alert">
              <p>
                {t.loadError}: {messageOf(error, t.errorFallback)}
              </p>
              <button type="button" onClick={retry}>
                {t.tryAgain}
              </button>
            </div>
          ) : data === null ? (
            <EventCardsSkeleton label={t.loadingEvents} />
          ) : data.events.length === 0 ? (
            <div className="empty">
              <p>{t.noEvents}</p>
              <p>{t.noEventsHint}</p>
            </div>
          ) : (
            <>
              <EventGrid events={data.events} serverTime={data.server_time} />
              <div className="events-more">
                <a className="button ghost" href="/events">
                  {t.viewAllEvents} <span aria-hidden="true">→</span>
                </a>
              </div>
            </>
          )}
        </div>
      </section>
      <FlowSection />
      <PartnerSection />
    </>
  );
}

function EventCatalog() {
  const { t } = useLanguage();
  const [form, setForm] = useState(emptyFilterForm);
  const [query, setQuery] = useState<PublicEventFilters>({});
  const [page, setPage] = useState(1);
  const listing = useLoad(
    () => listPublicEvents({ ...query, page, limit: CATALOG_PAGE_SIZE }),
    [query, page],
  );
  const meta = listing.data?.filters ?? { cities: [], categories: [] };
  const filtered = Object.keys(query).length > 0;
  const listData = listing.data;
  const from =
    listData && listData.events.length > 0
      ? (listData.page - 1) * listData.page_size + 1
      : 0;
  const to = listData && listData.events.length > 0 ? from + listData.events.length - 1 : 0;

  function set(field: keyof typeof emptyFilterForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function apply(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setQuery({
      ...(form.q.trim() ? { q: form.q.trim() } : {}),
      ...(form.city ? { city: form.city } : {}),
      ...(form.category ? { category: form.category } : {}),
      ...(form.dateFrom
        ? { date_from: new Date(`${form.dateFrom}T00:00:00`).toISOString() }
        : {}),
      ...(form.dateTo
        ? { date_to: new Date(`${form.dateTo}T23:59:59.999`).toISOString() }
        : {}),
    });
  }

  function reset() {
    setForm(emptyFilterForm);
    setPage(1);
    setQuery({});
  }

  function goTo(nextPage: number) {
    setPage(nextPage);
    document
      .getElementById('events')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <section id="events" aria-labelledby="events-title">
      <div className="section-heading">
        <p className="eyebrow">{t.eventsEyebrow}</p>
        <h1 id="events-title" className="display-title">
          {t.allEvents}
        </h1>
      </div>
      <form onSubmit={apply} className="filter-form" aria-label={t.filterAria}>
        <label>
          {t.searchLabel}
          <input
            type="search"
            value={form.q}
            onChange={(e) => set('q', e.target.value)}
            placeholder={t.searchPlaceholder}
          />
        </label>
        <label>
          {t.cityLabel}
          <select value={form.city} onChange={(e) => set('city', e.target.value)}>
            <option value="">{t.allCities}</option>
            {meta.cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.categoryLabel}
          <select value={form.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">{t.allCategories}</option>
            {meta.categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.fromDate}
          <input
            type="date"
            value={form.dateFrom}
            onChange={(e) => set('dateFrom', e.target.value)}
          />
        </label>
        <label>
          {t.toDate}
          <input
            type="date"
            value={form.dateTo}
            onChange={(e) => set('dateTo', e.target.value)}
          />
        </label>
        <div className="actions">
          <button type="submit">{t.applyFilter}</button>
          <button type="button" className="ghost" onClick={reset}>
            {t.reset}
          </button>
        </div>
      </form>
      <div>
        {listing.error ? (
          <div className="notice error" role="alert">
            <p>
              {t.loadError}: {messageOf(listing.error, t.errorFallback)}
            </p>
            <button type="button" onClick={listing.retry}>
              {t.tryAgain}
            </button>
          </div>
        ) : listData === null ? (
          <EventCardsSkeleton label={t.loadingEvents} />
        ) : listData.events.length === 0 ? (
          <div className="empty">
            {filtered ? (
              <>
                <p>{t.noMatch}</p>
                <p>{t.noMatchHint}</p>
              </>
            ) : (
              <>
                <p>{t.noEvents}</p>
                <p>{t.noEventsHint}</p>
              </>
            )}
          </div>
        ) : (
          <>
            <EventGrid events={listData.events} serverTime={listData.server_time} />
            <div className="pagination-bar">
              <p className="meta" role="status" aria-live="polite">
                {t.pageInfo(from, to, listData.total)}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="ghost"
                  disabled={listData.page <= 1}
                  onClick={() => goTo(listData.page - 1)}
                >
                  {t.previousButton}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={listData.page >= listData.total_pages}
                  onClick={() => goTo(listData.page + 1)}
                >
                  {t.nextButton}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

const fanLayout = [
  [{ rot: 0, y: -16 }],
  [
    { rot: -6, y: 10 },
    { rot: 6, y: 10 },
  ],
  [
    { rot: -9, y: 16 },
    { rot: 0, y: -24 },
    { rot: 9, y: 16 },
  ],
  [
    { rot: -10, y: 20 },
    { rot: -4, y: 4 },
    { rot: 4, y: 4 },
    { rot: 10, y: 20 },
  ],
  [
    { rot: -12, y: 26 },
    { rot: -6, y: 12 },
    { rot: 0, y: -32 },
    { rot: 6, y: 12 },
    { rot: 12, y: 26 },
  ],
];

function HeroFan({ events }: { events: PublicEvent[] }) {
  const cards = events.slice(0, 5);
  if (cards.length === 0) return null;
  const layout = fanLayout[cards.length - 1];
  return (
    <div className="hero-fan" aria-hidden="true">
      <span className="cursor-label cursor-label-left">◄ @ivento</span>
      <span className="cursor-label cursor-label-right">event ↗</span>
      {cards.map((event, index) => {
        const position = layout[index] ?? layout[layout.length - 1];
        const style = {
          '--fan-rot': `${position.rot}deg`,
          '--fan-y': `${position.y}px`,
        } as CSSProperties;
        return (
          <div key={event.id} className="fan-card" style={style}>
            <span className="fan-tag">{event.name}</span>
            {event.poster_url ? (
              <img
                className="fan-shape fan-photo"
                src={event.poster_url}
                alt=""
                decoding="async"
              />
            ) : (
              <span className="fan-shape fan-fallback">
                {event.name.replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase() || 'I'}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function HeroTitle({ before, emphasis, after }: { before: string; emphasis: string; after: string }) {
  const words = [
    ...before.trim().split(/\s+/).map((text) => ({ text, emphasis: false })),
    { text: emphasis.trim(), emphasis: true },
    ...after.trim().split(/\s+/).map((text) => ({ text, emphasis: false })),
  ];
  return (
    <h1 id="hero-title">
      {words.map((word, index) => {
        const style = { '--i': index } as CSSProperties;
        return (
          <Fragment key={index}>
            {word.emphasis ? (
              <em className="hero-word hero-word-em" style={style}>
                <span className="hero-word-inner">{word.text}</span>
              </em>
            ) : (
              <span className="hero-word" style={style}>
                <span className="hero-word-inner">{word.text}</span>
              </span>
            )}
            {index < words.length - 1 ? ' ' : null}
          </Fragment>
        );
      })}
    </h1>
  );
}

function Hero({
  featured,
  fanEvents,
  serverTime,
  loading,
}: {
  featured: PublicEvent | null;
  fanEvents: PublicEvent[];
  serverTime?: string;
  loading: boolean;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const title = (
    <HeroTitle before={t.heroTitleBefore} emphasis={t.heroTitleEm} after={t.heroTitleAfter} />
  );
  if (!featured) {
    return (
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-inner">
          <p className="hero-tag">{t.heroTagFallback}</p>
          {title}
          <div className="hero-side">
            <p className="hero-sub">{t.heroFallbackSub}</p>
            {!loading && (
              <div className="hero-actions">
                <a className="text-cta" href="#events">
                  {t.browseEvents} <span aria-hidden="true">→</span>
                </a>
              </div>
            )}
          </div>
        </div>
        <HeroFan events={fanEvents} />
      </section>
    );
  }
  const now = serverTime ? Date.parse(serverTime) : Date.now();
  const status = eventStatus(featured, now, t);
  const canBuy = status.key === 'available';
  const href = `/events/${featured.id}${canBuy ? '#tiket' : ''}`;
  const place = [featured.venue, featured.city].filter(Boolean).join(', ');
  const meta = [fmt.day(featured.starts_at), place].filter(Boolean).join(' · ');
  const detailSummary = featured.lineup
    ? t.detailSummaryLineup(featured.name)
    : t.detailSummaryPlain(featured.name);
  const prices = availablePrices(featured, now);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-inner">
        <p className="hero-tag">
          {featured.featured ? t.heroTagFeaturedEvent : t.heroTagFeatured}
        </p>
        {title}
        <div className="hero-side">
          <p className="hero-meta">{meta}</p>
          <p className="hero-sub">{detailSummary}</p>
          <div className="hero-actions">
            <a className="button" href={href}>
              {canBuy ? t.buyTickets : t.viewDetail}
            </a>
            <a className="text-cta" href="/events">
              {t.allEvents} <span aria-hidden="true">→</span>
            </a>
          </div>
          {serverTime && (
            <div className="hero-facts">
              <span className="hero-fact">
                <Countdown
                  target={featured.starts_at}
                  serverTime={serverTime}
                  prefix={t.detailCountdownPrefix}
                  expiredText={t.detailEventStarted}
                />
              </span>
              {minPrice !== null && (
                <span className="hero-fact">
                  {t.fromPrice} {fmt.price(minPrice)}
                </span>
              )}
              <span className="hero-fact">{status.label}</span>
            </div>
          )}
        </div>
      </div>
      <HeroFan events={fanEvents} />
    </section>
  );
}

function FeatureBand({ event, serverTime }: { event: PublicEvent; serverTime: string }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const now = Date.parse(serverTime);
  const status = eventStatus(event, now, t);
  const prices = availablePrices(event, now);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  return (
    <section className="feature" aria-labelledby="feature-title" data-reveal>
      <div className="feature-inner">
        <div className="feature-media">
          <Poster event={event} priority />
        </div>
        <aside className="countdown-card" aria-labelledby="feature-title">
          <p className="countdown-label">
            {event.featured ? t.featuredTag : t.featureTag}
          </p>
          <h2 id="feature-title" className="countdown-name">
            {event.name}
          </h2>
          <p className="countdown-where">
            {[event.venue, event.city].filter(Boolean).join(', ')}
          </p>
          <div className="countdown-figure">
            <Countdown
              target={event.starts_at}
              serverTime={serverTime}
              prefix=""
              expiredText={t.eventStarted}
              big
            />
          </div>
          <dl className="countdown-facts">
            <div>
              <dt>{t.starts}</dt>
              <dd>
                <span className="time-pin">{fmt.clock(event.starts_at)}</span> WIB
              </dd>
            </div>
            <div>
              <dt>{t.price}</dt>
              <dd>
                {minPrice === null ? status.label : `${t.fromPrice} ${fmt.price(minPrice)}`}
              </dd>
            </div>
          </dl>
          <div className="countdown-actions">
            <StatusBadge status={status.key} label={status.label} />
            <a className="button ghost" href={`/events/${event.id}`}>
              {t.viewDetail}
            </a>
          </div>
        </aside>
      </div>
    </section>
  );
}

function Statement() {
  const { t } = useLanguage();
  return (
    <section className="statement" aria-label={t.statementAria} data-reveal>
      <div className="container">
        <p className="statement-text">
          {t.statementBefore}
          <a href="#events">{t.statementLink}</a>
          {t.statementAfter}
          <span className="statement-close">{t.statementClose}</span>
        </p>
      </div>
    </section>
  );
}

function FlowSection() {
  const { t } = useLanguage();
  return (
    <section className="flow-section" aria-labelledby="flow-title">
      <div className="container">
        <div className="section-heading" data-reveal>
          <p className="eyebrow">{t.flowEyebrow}</p>
          <h2 id="flow-title" className="display-title">
            {t.flowTitle}
          </h2>
        </div>
        <div className="flow-layout">
          <p className="flow-statement" data-reveal>
            {t.flowStatement} <span>{t.flowStatementExtra}</span>
          </p>
          <ol className="flow-list" data-reveal>
            {t.steps.map((step, index) => (
              <li key={step.title}>
                <span className="flow-num" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p className="meta">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function PartnerSection() {
  const { t } = useLanguage();
  return (
    <section className="partner-section" aria-labelledby="partner-title">
      <div className="container">
        <div className="partner-card" data-reveal>
          <div className="partner-copy">
            <p className="partner-label">{t.partnerLabel}</p>
            <h2 id="partner-title">{t.partnerTitle}</h2>
            <p className="partner-sub">{t.partnerSub}</p>
            <div className="actions">
              <a className="button" href="/promotor/register">
                {t.partnerRegister}
              </a>
              <a className="partner-link" href="/promotor">
                {t.partnerLogin}
              </a>
            </div>
          </div>
          <ul className="partner-list">
            {t.partnerList.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Poster({ event, priority = false }: { event: PublicEvent; priority?: boolean }) {
  const { t } = useLanguage();
  if (!event.poster_url) {
    return (
      <div className="poster-fallback" role="img" aria-label={t.posterUnavailable(event.name)}>
        <span className="poster-fallback-label">{event.category_label ?? 'Ivento'}</span>
        <span className="poster-fallback-name">{event.name}</span>
      </div>
    );
  }
  return (
    <img
      className="poster"
      src={event.poster_url}
      alt={t.posterAlt(event.name)}
      width={900}
      height={1200}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
    />
  );
}

function StatusBadge({ status, label }: { status: EventStatus; label: string }) {
  return (
    <span className={`badge badge-${status}`}>
      {status !== 'none' && <span className="badge-dot" aria-hidden="true" />}
      {label}
    </span>
  );
}

function EventGrid({
  events,
  serverTime,
}: {
  events: PublicEvent[];
  serverTime: string;
}) {
  return (
    <div className="event-grid">
      {events.map((event, index) => (
        <EventSummary key={event.id} event={event} serverTime={serverTime} index={index} />
      ))}
    </div>
  );
}

function EventSummary({
  event,
  serverTime,
  index = 0,
}: {
  event: PublicEvent;
  serverTime: string;
  index?: number;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const now = Date.parse(serverTime);
  const status = eventStatus(event, now, t);
  const prices = availablePrices(event, now);
  const priceLine =
    event.categories.length === 0
      ? t.ticketsUnavailable
      : prices.length > 0
        ? `${t.fromPrice} ${fmt.price(Math.min(...prices))}`
        : status.key === 'upcoming'
          ? t.salesNotOpen
          : status.key === 'soldout'
            ? t.ticketsSoldOut
            : t.ticketsUnavailable;
  const place = [event.venue, event.city].filter(Boolean).join(' · ');
  return (
    <article className="public-event" data-reveal style={{ '--reveal-i': index % 3 } as CSSProperties}>
      <a className="public-event-link" href={`/events/${event.id}`}>
        <div className="card-media">
          <Poster event={event} />
        </div>
        <div className="public-event-body">
          <div className="event-topline">
            {event.featured && <span className="chip chip-featured">{t.featuredBadge}</span>}
            {event.category_label && <span className="chip">{event.category_label}</span>}
            <StatusBadge status={status.key} label={status.label} />
          </div>
          <h3>{event.name}</h3>
          {place && <p className="meta">{place}</p>}
          <p className="event-date">{fmt.date(event.starts_at)}</p>
          <p className="price-line">{priceLine}</p>
        </div>
      </a>
    </article>
  );
}

function ShareButton({ title }: { title: string }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus(t.shareCopied);
    } catch {
      setStatus(t.shareCopyManual);
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: window.location.href });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await copy();
  }

  return (
    <>
      <button type="button" className="ghost" onClick={() => void share()}>
        {t.shareEvent}
      </button>
      {status && (
        <span className="meta" role="status">
          {status}
        </span>
      )}
    </>
  );
}

function EventDetail({ id }: { id: string }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const { data, error, retry } = useLoad(() => getPublicEvent(id), [id]);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (data && hash) document.getElementById(hash)?.scrollIntoView();
  }, [data]);

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <section className="detail-page">
        <p className="back-link">
          <a href="/events">{t.detailBack}</a>
        </p>
        {notFound ? (
          <div className="empty" role="alert">
            <p>{t.detailNotFoundTitle}</p>
            <p>{t.detailNotFoundBody}</p>
          </div>
        ) : (
          <div className="notice error" role="alert">
            <p>
              {t.detailLoadError}: {messageOf(error, t.errorFallback)}
            </p>
            <button type="button" onClick={retry}>
              {t.tryAgain}
            </button>
          </div>
        )}
      </section>
    );
  }

  if (data === null) {
    return <DetailSkeleton label={t.detailLoading} />;
  }
  const now = data.server_time ? Date.parse(data.server_time) : Date.now();
  const status = eventStatus(data, now, t);
  const place = [data.venue, data.city].filter(Boolean).join(', ');

  return (
    <article className="detail-page">
      <p className="back-link">
        <a href="/events">{t.detailBack}</a>
      </p>
      <header className="detail-header">
        <div className="detail-header-copy">
          <div className="chip-row">
            {data.category_label && <span className="chip">{data.category_label}</span>}
            <StatusBadge status={status.key} label={status.label} />
          </div>
          <h1 className="detail-title">{data.name}</h1>
          <dl className="detail-facts">
            <div>
              <dt>{t.detailDate}</dt>
              <dd>{fmt.date(data.starts_at)}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>{place || data.venue}</dd>
            </div>
          </dl>
          {data.server_time && (
            <p className="detail-countdown">
              <Countdown
                target={data.starts_at}
                serverTime={data.server_time}
                prefix={t.detailCountdownPrefix}
                expiredText={t.detailEventStarted}
              />
            </p>
          )}
          <div className="actions share-row">
            <ShareButton title={data.name} />
          </div>
        </div>
        <div className="detail-media">
          <Poster event={data} priority />
        </div>
      </header>

      {data.description && (
        <section className="detail-section">
          <h2>{t.detailAbout}</h2>
          <div className="detail-section-body">
            <p className="prose">{data.description}</p>
          </div>
        </section>
      )}

      <LineupSection text={data.lineup ?? ''} />

      <RundownSection text={data.schedule ?? ''} />

      <TicketPanel key={data.id} event={data} />

      <section className="detail-section" id="venue">
        <h2>Venue</h2>
        <div className="detail-section-body">
          {data.venue_address ? (
            <p>{data.venue_address}</p>
          ) : (
            <p className="meta">{t.detailVenueEmpty}</p>
          )}
          {data.map_url && (
            <p>
              <a className="text-cta" href={data.map_url} target="_blank" rel="noreferrer">
                {t.detailOpenMap} <span aria-hidden="true">↗</span>
              </a>
            </p>
          )}
        </div>
      </section>

      <section className="detail-section" id="faq">
        <h2>FAQ</h2>
        <div className="detail-section-body">
          {data.faq.length === 0 ? (
            <p className="empty">{t.detailFaqEmpty}</p>
          ) : (
            <div className="faq-list">
              {data.faq.map((item, index) => (
                <details key={index}>
                  <summary>{item.question}</summary>
                  <p className="prose">{item.answer}</p>
                </details>
              ))}
            </div>
          )}
        </div>
      </section>
    </article>
  );
}

function splitItems(text: string) {
  return text
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function LineupSection({ text }: { text: string }) {
  const { t } = useLanguage();
  const items = splitItems(text);
  return (
    <section className="detail-section" id="lineup">
      <h2>Lineup</h2>
      <div className="detail-section-body">
        {items.length === 0 ? (
          <p className="empty">{t.lineupEmpty}</p>
        ) : items.length > 1 ? (
          <ul className="lineup-list">
            {items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="lineup-single">{items[0] ?? text}</p>
        )}
      </div>
    </section>
  );
}

function RundownSection({ text }: { text: string }) {
  const { t } = useLanguage();
  const items = splitItems(text);
  return (
    <section className="detail-section" id="rundown">
      <h2>Rundown</h2>
      <div className="detail-section-body">
        {items.length === 0 ? (
          <p className="empty">{t.rundownEmpty}</p>
        ) : (
          <ul className="rundown-list">
            {items.map((item, index) => {
              const match = /^(\d{1,2}[.:]\d{2})\s*(?:-\s*(\d{1,2}[.:]\d{2}))?\s+(.+)$/.exec(item);
              return (
                <li key={index} className={match ? undefined : 'rundown-row-text'}>
                  {match && (
                    <span className="rundown-time">
                      {match[2] ? `${match[1]}-${match[2]}` : match[1]}
                    </span>
                  )}
                  <span>{match ? match[3] : item}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function TicketPanel({ event }: { event: PublicEvent }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const now = event.server_time ? Date.parse(event.server_time) : Date.now();
  const available = event.categories.filter(
    (category) => categoryStatus(category, now) === 'available',
  );
  const upcoming = event.categories.some(
    (category) =>
      categoryStatus(category, now) === 'upcoming' && nextSaleStart(category, now) !== null,
  );
  const [categoryId, setCategoryId] = useState(available[0]?.id ?? '');
  const selectRef = useRef<HTMLSelectElement>(null);

  function choose(id: string) {
    setCategoryId(id);
    selectRef.current?.focus();
  }

  return (
    <section className="detail-section" id="tiket" aria-labelledby="ticket-section-title">
      <h2 id="ticket-section-title">{t.ticketsTitle}</h2>
      <div className="detail-section-body">
        {event.categories.length === 0 ? (
          <p className="empty">{t.ticketsEmpty}</p>
        ) : (
          <>
            {available.length === 0 && upcoming && <NotifyForm eventId={event.id} />}
            <ul className="ticket-grid">
              {event.categories.map((category) => {
                const status = categoryStatus(category, now);
                const price = currentPrice(category, now);
                const fromPrice =
                  price === null && category.sale_windows.length > 0
                    ? Math.min(...category.sale_windows.map((w) => w.price))
                    : null;
                const selected = category.id === categoryId;
                const nextStart = status === 'upcoming' ? nextSaleStart(category, now) : null;
                const statusLabel =
                  status === 'available'
                    ? t.ticketsAvailable
                    : status === 'soldout'
                      ? t.soldOut
                      : t.notOnSale;
                return (
                  <li key={category.id}>
                    <article className={selected ? 'ticket-card selected' : 'ticket-card'}>
                      <div className="ticket-card-top">
                        <h3>{category.name}</h3>
                        <StatusBadge status={status} label={statusLabel} />
                      </div>
                      <p
                        className={
                          price === null
                            ? 'ticket-card-price ticket-card-price-from'
                            : 'ticket-card-price'
                        }
                      >
                        {price === null ? (
                          <>
                            <span className="price-from-label">{t.fromPrice}</span>{' '}
                            {fromPrice === null ? null : fmt.price(fromPrice)}
                          </>
                        ) : (
                          fmt.price(price)
                        )}
                      </p>
                      {status === 'available' && (
                        <p className="meta">{t.ticketRemaining(category.remaining)}</p>
                      )}
                      {category.sale_windows.length > 0 && (
                        <ul className="sale-window-list">
                          {category.sale_windows.map((window) => (
                            <li key={window.id}>
                              <span className="sale-window-name">{window.name}</span>
                              <span className="sale-window-price">{fmt.price(window.price)}</span>
                              <span className="meta sale-window-date">
                                {fmt.date(window.starts_at)} – {fmt.date(window.ends_at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {nextStart && (
                        <p className="meta">
                          <Countdown
                            target={nextStart}
                            serverTime={event.server_time ?? new Date(now).toISOString()}
                            prefix={t.saleOpensIn}
                            expiredText={t.salesOpenNow}
                          />
                        </p>
                      )}
                      {status === 'available' && (
                        <button
                          type="button"
                          className={selected ? 'button' : 'ghost'}
                          onClick={() => choose(category.id)}
                          aria-pressed={selected}
                          aria-label={
                            selected
                              ? t.ticketSelectedAria(category.name)
                              : t.ticketChooseAria(category.name)
                          }
                        >
                          {selected ? t.ticketSelected : t.ticketChoose}
                        </button>
                      )}
                    </article>
                  </li>
                );
              })}
            </ul>
            <CheckoutForm
              event={event}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              selectRef={selectRef}
            />
            {event.contact_whatsapp && (
              <div className="promotor-contact">
                <p className="meta">{t.contactPromotorNote}</p>
                <a
                  className="button ghost contact-promotor"
                  href={`https://wa.me/${event.contact_whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20.5 11.5a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.7-4.2A8.5 8.5 0 1 1 20.5 11.5Z" />
                  </svg>
                  {t.contactPromotor}
                </a>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function NotifyForm({ eventId }: { eventId: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  if (done) return <p className="meta">{t.notificationSaved}</p>;
  if (!open) {
    return (
      <button type="button" className="notify-trigger" onClick={() => setOpen(true)}>
        {t.setNotification}
      </button>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await setEventNotification(eventId, email);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.notificationError);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel stack checkout">
      <label>
        {t.notificationEmailLabel}
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? t.processing : t.notificationSubmit}
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

type CheckoutFormProps = {
  event: PublicEvent;
  categoryId: string;
  onCategoryChange: (id: string) => void;
  selectRef: RefObject<HTMLSelectElement | null>;
};

function CheckoutForm({ event, categoryId, onCategoryChange, selectRef }: CheckoutFormProps) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const now = event.server_time ? Date.parse(event.server_time) : Date.now();
  const open = event.categories.filter(
    (category) => categoryStatus(category, now) === 'available',
  );
  const [qty, setQty] = useState('1');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (open.length === 0) {
    const hasStock = event.categories.some((category) => category.remaining > 0);
    return (
      <p className="empty">
        {hasStock ? t.checkoutClosedHasStock : t.checkoutSoldOut}
      </p>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await createOrder({
        category_id: categoryId,
        qty: Number(qty),
        buyer_name: name,
        buyer_email: email,
        ...(promoCode.trim() ? { promo_code: promoCode.trim() } : {}),
      });
      savePendingOrder(result.access_token, result.expires_at);
      window.location.assign(`/orders/${encodeURIComponent(result.access_token)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.checkoutError);
      setBusy(false);
    }
  }

  return (
    <form id="checkout" onSubmit={submit} className="panel stack checkout">
      <h2>{t.checkoutTitle}</h2>
      <p className="checkout-hint">{t.checkoutHint}</p>
      <label>
        {t.checkoutCategory}
        <select
          ref={selectRef}
          value={categoryId}
          onChange={(e) => onCategoryChange(e.target.value)}
          required
        >
          {open.map((category) => (
            <option key={category.id} value={category.id}>
              {t.checkoutOption(
                category.name,
                fmt.price(currentPrice(category, now) ?? category.price),
                category.remaining,
              )}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.checkoutQty}
        <input
          type="number"
          min={1}
          max={4}
          step={1}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          required
        />
      </label>
      <label>
        {t.checkoutName}
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
      </label>
      <label>
        {t.checkoutEmail}
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
      </label>
      <label>
        {t.checkoutPromo}
        <input
          value={promoCode}
          onChange={(e) => setPromoCode(e.target.value)}
          placeholder={t.checkoutPromoPlaceholder}
          autoComplete="off"
        />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? t.checkoutBusy : t.checkoutSubmit}
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
