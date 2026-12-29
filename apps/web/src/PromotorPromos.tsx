import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createPromo, deletePromo, listPromos, updatePromo } from './api';
import type { PromoCode, PromoDiscountType, PromotorEvent } from './api';
import { formatters, useLanguage } from './i18n';
import { ListSkeleton } from './Skeleton';

type Shared = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
};

export function PromotorPromos({
  token,
  events,
  describeError,
}: Shared & { events: PromotorEvent[] }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [promos, setPromos] = useState<PromoCode[] | null>(null);
  const [code, setCode] = useState('');
  const [eventId, setEventId] = useState('');
  const [discountType, setDiscountType] = useState<PromoDiscountType>('percent');
  const [value, setValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    listPromos(token)
      .then((data) => {
        if (!cancelled) setPromos(data);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.promoLoadError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, describeError, t]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createPromo(token, {
        code,
        event_id: eventId || null,
        discount_type: discountType,
        value: Number(value),
        max_uses: maxUses ? Number(maxUses) : null,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        active: true,
      });
      setPromos((list) => [created, ...(list ?? [])]);
      setCode('');
      setEventId('');
      setDiscountType('percent');
      setValue('');
      setMaxUses('');
      setStartsAt('');
      setExpiresAt('');
    } catch (err) {
      setError(describeError(err, t.promoCreateError));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(promo: PromoCode) {
    setBusy(true);
    setError('');
    try {
      const updated = await updatePromo(token, promo.id, { active: !promo.active });
      setPromos((list) => list?.map((p) => (p.id === updated.id ? updated : p)) ?? list);
    } catch (err) {
      setError(describeError(err, t.promoUpdateError));
    } finally {
      setBusy(false);
    }
  }

  async function remove(promo: PromoCode) {
    if (!window.confirm(t.confirmDeletePromo(promo.code))) return;
    setBusy(true);
    setError('');
    try {
      await deletePromo(token, promo.id);
      setPromos((list) => list?.filter((p) => p.id !== promo.id) ?? list);
    } catch (err) {
      setError(describeError(err, t.promoDeleteError));
    } finally {
      setBusy(false);
    }
  }

  const eventName = (id: string | null) =>
    id ? events.find((e) => e.id === id)?.name ?? t.tabEvent : t.allMyEvents;

  return (
    <section aria-labelledby="promotor-promos-title" className="section">
      <h2 id="promotor-promos-title">{t.promoTitle}</h2>
      <div className="panel">
        <form onSubmit={add} className="grid">
          <label>
            {t.promoCodeLabel}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="HEMAT10"
              required
            />
          </label>
          <label>
            {t.promoAppliesTo}
            <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">{t.allMyEvents}</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.promoDiscountType}
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as PromoDiscountType)}
            >
              <option value="percent">{t.promoPercent}</option>
              <option value="fixed">{t.promoFixed}</option>
            </select>
          </label>
          <label>
            {t.promoValue}
            <input
              type="number"
              min={1}
              max={discountType === 'percent' ? 100 : undefined}
              step={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </label>
          <label>
            {t.promoMaxUses}
            <input
              type="number"
              min={1}
              step={1}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder={t.promoNoLimit}
            />
          </label>
          <label>
            {t.promoStartsAt}
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label>
            {t.promoExpiresAt}
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </label>
          <div className="actions">
            <button type="submit" disabled={busy}>
              {busy ? t.processing : t.promoCreateSubmit}
            </button>
          </div>
        </form>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="event-list section">
        {promos === null ? (
          <ListSkeleton label={t.promoLoading} rows={3} />
        ) : promos.length === 0 ? (
          <p className="empty">{t.promoEmpty}</p>
        ) : (
          promos.map((promo) => (
            <article key={promo.id} className="panel promoter-row">
              <div>
                <strong>{promo.code}</strong>
                <p className="meta">
                  {promo.discount_type === 'percent'
                    ? `${promo.value}%`
                    : fmt.price(promo.value)}{' '}
                  · {eventName(promo.event_id)} ·{' '}
                  {t.promoUsed(
                    `${promo.used_count}${promo.max_uses !== null ? `/${promo.max_uses}` : ''}`,
                  )}
                </p>
                {(promo.starts_at || promo.expires_at) && (
                  <p className="meta">
                    {promo.starts_at ? t.promoStart(fmt.dateTime(promo.starts_at)) : ''}
                    {promo.starts_at && promo.expires_at ? ' · ' : ''}
                    {promo.expires_at ? t.promoUntil(fmt.dateTime(promo.expires_at)) : ''}
                  </p>
                )}
                {promo.starts_at === null && promo.expires_at === null && (
                  <p className="meta">{t.promoNoTimeLimit}</p>
                )}
              </div>
              <div className="actions">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={promo.active}
                    disabled={busy}
                    onChange={() => void toggle(promo)}
                  />
                  {t.promoActive}
                </label>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => void remove(promo)}
                >
                  {t.deleteButton}
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
