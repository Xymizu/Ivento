import { useEffect, useState } from 'react';
import { listNeedsReview, resolveNeedsReview } from './api';
import type { NeedsReviewOrder } from './api';
import { formatters, useLanguage } from './i18n';
import { ListSkeleton } from './Skeleton';

export function AdminNeedsReview({
  token,
  describeError,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [orders, setOrders] = useState<NeedsReviewOrder[] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let cancelled = false;
    listNeedsReview(token)
      .then((list) => {
        if (!cancelled) setOrders(list);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadNeedsReviewError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, describeError, t]);

  async function run(id: string, action: 'mark_paid' | 'cancel') {
    const reason = reasons[id]?.trim() ?? '';
    if (!reason) {
      setError(t.reasonRequiredError);
      return;
    }
    setBusyId(id);
    setError('');
    try {
      await resolveNeedsReview(token, id, action, reason);
      setOrders((list) => list?.filter((o) => o.id !== id) ?? list);
    } catch (err) {
      setError(describeError(err, t.processOrderError));
    } finally {
      setBusyId('');
    }
  }

  return (
    <section aria-labelledby="needs-review-title" className="section">
      <h2 id="needs-review-title">{t.needsReviewTitle}</h2>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {orders === null ? (
        <ListSkeleton label={t.loadingNeedsReview} rows={2} />
      ) : orders.length === 0 ? (
        <p className="empty">{t.noNeedsReview}</p>
      ) : (
        <div className="event-list">
          {orders.map((order) => (
            <article key={order.id} className="panel stack">
              <div>
                <strong>{order.event.name}</strong>
                <p className="meta">
                  {order.category.name} x {order.qty} · {fmt.price(order.total)}
                  {order.promo_code ? ` · promo ${order.promo_code}` : ''}
                </p>
                <p className="meta">
                  {order.buyer_name} · {order.buyer_email}
                </p>
                <p className="meta">
                  {t.paidAtLabel} {order.paid_at ? fmt.dateTime(order.paid_at) : '-'}
                </p>
              </div>
              <label>
                {t.actionReasonLabel}
                <input
                  value={reasons[order.id] ?? ''}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [order.id]: e.target.value }))
                  }
                  maxLength={500}
                  placeholder={t.actionReasonPlaceholder}
                />
              </label>
              <div className="actions">
                <button
                  type="button"
                  disabled={busyId === order.id}
                  onClick={() => void run(order.id, 'mark_paid')}
                >
                  {t.markPaidIssue}
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busyId === order.id}
                  onClick={() => void run(order.id, 'cancel')}
                >
                  {t.cancelRefund}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
