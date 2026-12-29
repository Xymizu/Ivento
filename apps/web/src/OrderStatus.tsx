import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import QRCode from 'qrcode';
import { ApiError, getOrder, mockPay } from './api';
import type { OrderDetail } from './api';
import { Countdown } from './Countdown';
import { formatters, useLanguage } from './i18n';
import { ListSkeleton } from './Skeleton';

const PENDING_ORDER_KEY = 'ivento-pending-order';

export function savePendingOrder(accessToken: string, expiresAt: string) {
  try {
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ accessToken, expiresAt }));
  } catch {
    // order can still be continued from the current page
  }
}

export function clearPendingOrder(accessToken: string) {
  try {
    if (getPendingOrder()?.accessToken === accessToken) localStorage.removeItem(PENDING_ORDER_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getPendingOrder(): { accessToken: string; expiresAt: string } | null {
  try {
    const raw = localStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { accessToken?: unknown; expiresAt?: unknown };
    if (typeof data.accessToken !== 'string' || typeof data.expiresAt !== 'string') return null;
    if (Date.parse(data.expiresAt) <= Date.now()) {
      localStorage.removeItem(PENDING_ORDER_KEY);
      return null;
    }
    return { accessToken: data.accessToken, expiresAt: data.expiresAt };
  } catch {
    return null;
  }
}

export function OrderPage({ accessToken }: { accessToken: string }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setOrder(null);
    setError(null);
    getOrder(accessToken)
      .then((data) => {
        if (!cancelled) setOrder(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, attempt]);

  useEffect(() => {
    if (order?.status !== 'pending') return;
    const timer = setInterval(() => {
      getOrder(accessToken)
        .then(setOrder)
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [order?.status, accessToken]);

  useEffect(() => {
    if (!order) return;
    if (order.status === 'pending') savePendingOrder(accessToken, order.expires_at);
    else clearPendingOrder(accessToken);
  }, [order, accessToken]);

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <section className="order">
        <p className="back-link">
          <a href="/">{t.orderBack}</a>
        </p>
        {notFound ? (
          <div className="empty" role="alert">
            <p>{t.orderNotFoundTitle}</p>
            <p>{t.orderNotFoundBody}</p>
          </div>
        ) : (
          <div className="notice error" role="alert">
            <p>
              {t.orderLoadError}: {error instanceof Error ? error.message : t.errorFallback}
            </p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              {t.tryAgain}
            </button>
          </div>
        )}
      </section>
    );
  }

  if (!order) {
    return (
      <article className="order">
        <ListSkeleton label={t.orderLoading} rows={1} />
      </article>
    );
  }

  return (
    <article className="order">
      <p className="back-link">
        <a href="/">{t.orderBack}</a>
      </p>
      <div className="order-head">
        <h1>{t.orderTitle}</h1>
        <span className="state">Demo</span>
      </div>

      <div className="panel">
        <h2>{order.event.name}</h2>
        <p className="meta">
          {order.event.venue} · {fmt.date(order.event.starts_at)}
        </p>
        <dl className="order-facts">
          <div>
            <dt>{t.orderCategory}</dt>
            <dd>{order.category.name}</dd>
          </div>
          <div>
            <dt>{t.orderQty}</dt>
            <dd>{t.orderTicketsCount(order.qty)}</dd>
          </div>
          {order.discount > 0 && (
            <div>
              <dt>
                {t.orderDiscount}
                {order.promo_code ? ` (${order.promo_code})` : ''}
              </dt>
              <dd>- {fmt.price(order.discount)}</dd>
            </div>
          )}
          <div>
            <dt>{t.orderTotal}</dt>
            <dd>{fmt.price(order.total)}</dd>
          </div>
          <div>
            <dt>{t.orderPayBefore}</dt>
            <dd>
              {fmt.date(order.expires_at)}
              <br />
              <span className="meta">
                <Countdown
                  target={order.expires_at}
                  serverTime={order.server_time}
                  prefix={t.orderRemainingPrefix}
                  expiredText={t.orderTimeUp}
                />
              </span>
            </dd>
          </div>
        </dl>
      </div>

      {order.status === 'pending' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>{t.orderPendingTitle}</h2>
          <p>{t.orderPendingBody}</p>
          {order.payment_url && (
            <p>
              <a className="button" href={order.payment_url}>
                {t.orderContinuePay}
              </a>
            </p>
          )}
        </section>
      )}

      {order.status === 'paid' && (
        <section className="status-panel" aria-live="polite">
          <h2>{t.orderPaidTitle}</h2>
          <p>{t.orderPaidBody}</p>
          {order.email_status && (
            <p className="meta">
              {order.email_status === 'sent' && t.orderEmailSent}
              {order.email_status === 'queued' && t.orderEmailQueued}
              {order.email_status === 'failed' && t.orderEmailFailed}
            </p>
          )}
          <ul className="tickets">
            {order.tickets.map((ticket) => (
              <TicketQr
                key={ticket.id}
                seq={ticket.seq}
                qr={ticket.qr}
                eventName={order.event.name}
                venue={order.event.venue}
                startsAt={order.event.starts_at}
                category={order.category.name}
              />
            ))}
          </ul>
        </section>
      )}

      {order.status === 'expired' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>{t.orderExpiredTitle}</h2>
          <p>{t.orderExpiredBody}</p>
          <p>
            <a href={`/events/${order.event.id}`}>{t.orderReorder}</a>
          </p>
        </section>
      )}

      {order.status === 'needs_review' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>{t.orderReviewTitle}</h2>
          <p>{t.orderReviewBody}</p>
        </section>
      )}
    </article>
  );
}

export function TicketQr({
  seq,
  qr,
  eventName,
  venue,
  startsAt,
  category,
}: {
  seq: number;
  qr: string;
  eventName: string;
  venue: string;
  startsAt: string;
  category: string;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [src, setSrc] = useState('');
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qr, { width: 280, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [qr]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  const ticketNo = String(seq).padStart(2, '0');

  return (
    <li className="ticket">
      <div className="ticket-info">
        <div className="ticket-top">
          <span className="ticket-kicker">Admit one</span>
          <span className="ticket-no">{t.ticketLabel(ticketNo)}</span>
        </div>
        <h3>{eventName}</h3>
        <dl className="ticket-facts">
          <div>
            <dt>{t.ticketVenue}</dt>
            <dd>{venue}</dd>
          </div>
          <div>
            <dt>{t.ticketSchedule}</dt>
            <dd>{fmt.date(startsAt)}</dd>
          </div>
          <div>
            <dt>{t.ticketCategory}</dt>
            <dd>{category}</dd>
          </div>
        </dl>
        <p className="ticket-note">{t.ticketNote}</p>
      </div>
      <div className="ticket-code">
        {src ? (
          <>
            <button
              type="button"
              className="qr-button"
              onClick={() => setZoomed(true)}
              aria-label={t.ticketZoomAria(seq)}
            >
              <img
                className="qr"
                src={src}
                alt={t.ticketQrAlt(seq)}
                width={280}
                height={280}
              />
            </button>
            <span className="qr-hint">{t.ticketZoomHint}</span>
          </>
        ) : (
          <p className="meta">{t.ticketPreparing}</p>
        )}
      </div>
      {zoomed && src && (
        <div
          className="qr-zoom"
          role="dialog"
          aria-modal="true"
          aria-label={t.ticketQrAlt(seq)}
          onClick={() => setZoomed(false)}
        >
          <div className="qr-zoom-panel" onClick={(e) => e.stopPropagation()}>
            <span className="ticket-kicker">{t.ticketLabel(ticketNo)}</span>
            <img className="qr" src={src} alt={t.ticketQrAlt(seq)} width={280} height={280} />
            <p className="ticket-note">
              {eventName} · {category}
            </p>
            <button type="button" className="ghost" onClick={() => setZoomed(false)}>
              {t.ticketClose}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function MockPayPage({ orderId }: { orderId: string }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pay(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await mockPay(orderId);
      window.location.assign(`/orders/${encodeURIComponent(result.access_token)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.mockPayError);
      setBusy(false);
    }
  }

  return (
    <article className="detail">
      <p className="back-link">
        <a href="/">{t.orderBack}</a>
      </p>
      <h1>{t.mockPayTitle}</h1>
      <p className="meta">{t.mockPayMode}</p>
      <form onSubmit={pay} className="panel stack">
        <p>{t.mockPayHint}</p>
        <button type="submit" disabled={busy}>
          {busy ? t.mockPayBusy : t.mockPaySubmit}
        </button>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>
    </article>
  );
}
