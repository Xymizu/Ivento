import { useEffect, useState } from 'react';
import { ApiError, getBuyerOrders, getBuyerToken, setBuyerToken } from './api';
import type { BuyerOrder } from './api';
import { formatters, useLanguage } from './i18n';
import { TicketQr } from './OrderStatus';

export function BuyerTickets() {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const token = getBuyerToken();
  const [orders, setOrders] = useState<BuyerOrder[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getBuyerOrders(token)
      .then((data) => {
        if (!cancelled) setOrders(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setBuyerToken(null);
          setError(t.myTicketsSessionEnded);
          return;
        }
        setError(err instanceof Error ? err.message : t.myTicketsLoadError);
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  if (!token) {
    return (
      <section className="panel narrow-panel">
        <h1>{t.navTickets}</h1>
        <p>{t.myTicketsNeedLogin}</p>
        <p>
          <a href="/buyer/login">{t.loginBuyerTitle}</a>
        </p>
      </section>
    );
  }

  return (
    <section className="buyer-page">
      <h1>{t.navTickets}</h1>
      <p className="meta">
        {t.myTicketsOnlyPaid} <a href="/buyer/login">{t.myTicketsSwitchAccount}</a>
      </p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {!orders && !error && <p role="status">{t.myTicketsLoading}</p>}
      {orders && orders.length === 0 && (
        <div className="empty">
          <p>{t.myTicketsEmpty}</p>
          <p>
            <a href="/">{t.myTicketsBrowse}</a>
          </p>
        </div>
      )}
      {orders?.map((order) => (
        <article key={order.id} className="buyer-order">
          <p className="meta">
            {t.myTicketsCount(order.qty)} · {fmt.price(order.total)}
            {order.paid_at && (
              <>
                {' · '}
                {t.myTicketsPaid} {fmt.date(order.paid_at)} ·{' '}
                <a href={`/orders/${encodeURIComponent(order.access_token)}`}>
                  {t.orderPageLink}
                </a>
              </>
            )}
          </p>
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
        </article>
      ))}
    </section>
  );
}
