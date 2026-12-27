import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  createSaleWindow,
  deleteSaleWindow,
  listSaleWindows,
} from './api';
import type { SaleWindow } from './api';
import { formatters, useLanguage } from './i18n';

type Shared = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
};

export function PromotorSaleWindows({
  token,
  categoryId,
  categoryName,
  initialWindows,
  describeError,
}: Shared & {
  categoryId: string;
  categoryName: string;
  initialWindows: SaleWindow[];
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [windows, setWindows] = useState<SaleWindow[]>(initialWindows);
  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    listSaleWindows(token, categoryId)
      .then((data) => {
        if (!cancelled) setWindows(data);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.saleWindowLoadError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, categoryId, describeError, t]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createSaleWindow(token, categoryId, {
        name,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        price: Number(price),
      });
      setWindows((list) => [...list, created].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
      setName('');
      setStartsAt('');
      setEndsAt('');
      setPrice('');
    } catch (err) {
      setError(describeError(err, t.saleWindowAddError));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t.confirmDeleteSaleWindow)) return;
    setBusy(true);
    setError('');
    try {
      await deleteSaleWindow(token, id);
      setWindows((list) => list.filter((w) => w.id !== id));
    } catch (err) {
      setError(describeError(err, t.saleWindowRemoveError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="category">
      <h4>{t.saleWindowsTitle(categoryName)}</h4>
      {windows.length === 0 ? (
        <p className="meta">{t.saleWindowsEmpty}</p>
      ) : (
        <ul className="ticket-list">
          {windows.map((w) => (
            <li key={w.id}>
              <div>
                <strong>{w.name}</strong>
                <span className="meta">
                  {fmt.dateTime(w.starts_at)} - {fmt.dateTime(w.ends_at)}
                </span>
              </div>
              <span className="ticket-price">{fmt.price(w.price)}</span>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => void remove(w.id)}
              >
                {t.deleteButton}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid category add">
        <label>
          {t.saleWindowName}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.saleWindowNamePlaceholder}
            required
          />
        </label>
        <label>
          {t.startsAtLabel}
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </label>
        <label>
          {t.saleWindowEnd}
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            required
          />
        </label>
        <label>
          {t.priceIdrLabel}
          <input
            type="number"
            min={0}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t.processing : t.addSaleWindow}
          </button>
        </div>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
