import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  createCategory,
  deleteCategory,
  deleteEvent,
  updateCategory,
  updateEvent,
} from './api';
import type { AdminCategory, AdminEvent } from './api';

type Shared = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
};

type CardProps = Shared & {
  event: AdminEvent;
  onChanged: (event: AdminEvent) => void;
  onDeleted: () => void;
};

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventCard({ token, event, describeError, onChanged, onDeleted }: CardProps) {
  const [name, setName] = useState(event.name);
  const [venue, setVenue] = useState(event.venue);
  const [startsAt, setStartsAt] = useState(toLocalInput(event.starts_at));
  const [posterUrl, setPosterUrl] = useState(event.poster_url ?? '');
  const [published, setPublished] = useState(event.published);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const idPrefix = `event-${event.id}`;

  async function run(action: () => Promise<AdminEvent>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      const saved = await action();
      setPublished(saved.published);
      onChanged(saved);
    } catch (err) {
      setError(describeError(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    void run(
      () =>
        updateEvent(token, event.id, {
          name,
          venue,
          starts_at: new Date(startsAt).toISOString(),
          poster_url: posterUrl.trim() || null,
          published,
        }),
      'Gagal menyimpan event',
    );
  }

  function togglePublished() {
    void run(
      () => updateEvent(token, event.id, { published: !event.published }),
      'Gagal mengubah status tayang',
    );
  }

  async function remove() {
    if (!window.confirm(`Hapus event "${event.name}"?`)) return;
    setBusy(true);
    setError('');
    try {
      await deleteEvent(token, event.id);
      onDeleted();
    } catch (err) {
      setError(describeError(err, 'Gagal menghapus event'));
      setBusy(false);
    }
  }

  function replaceCategory(updated: AdminCategory) {
    onChanged({
      ...event,
      categories: event.categories.map((c) => (c.id === updated.id ? updated : c)),
    });
  }

  return (
    <article className="event-card" aria-labelledby={`${idPrefix}-title`}>
      <div className="event-head">
        <h3 id={`${idPrefix}-title`}>{event.name}</h3>
        <span className={event.published ? 'state live' : 'state'}>
          {event.published ? 'Tayang' : 'Tersembunyi'}
        </span>
      </div>

      <form onSubmit={save} className="grid">
        <label>
          Nama event
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Lokasi
          <input value={venue} onChange={(e) => setVenue(e.target.value)} required />
        </label>
        <label>
          Mulai
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </label>
        <label>
          URL poster (opsional)
          <input type="url" value={posterUrl} onChange={(e) => setPosterUrl(e.target.value)} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          Tampil ke pembeli
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Memproses...' : 'Simpan event'}
          </button>
          <button type="button" className="ghost" onClick={togglePublished} disabled={busy}>
            {event.published ? 'Sembunyikan' : 'Tayangkan'}
          </button>
          <button type="button" className="danger" onClick={remove} disabled={busy}>
            Hapus event
          </button>
        </div>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <div className="categories">
        <h4>Kategori tiket</h4>
        {event.categories.length === 0 ? (
          <p className="empty">Belum ada kategori. Tambahkan minimal satu agar tiket bisa dijual.</p>
        ) : (
          event.categories.map((category) => (
            <CategoryRow
              key={category.id}
              token={token}
              category={category}
              describeError={describeError}
              onSaved={replaceCategory}
              onDeleted={() =>
                onChanged({
                  ...event,
                  categories: event.categories.filter((c) => c.id !== category.id),
                })
              }
            />
          ))
        )}
        <AddCategoryForm
          token={token}
          eventId={event.id}
          describeError={describeError}
          onCreated={(created) => onChanged({ ...event, categories: [...event.categories, created] })}
        />
      </div>
    </article>
  );
}

type RowProps = Shared & {
  category: AdminCategory;
  onSaved: (category: AdminCategory) => void;
  onDeleted: () => void;
};

function CategoryRow({ token, category, describeError, onSaved, onDeleted }: RowProps) {
  const [name, setName] = useState(category.name);
  const [price, setPrice] = useState(String(category.price));
  const [quota, setQuota] = useState(String(category.quota));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prefix = `cat-${category.id}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(
        await updateCategory(token, category.id, {
          name,
          price: Number(price),
          quota: Number(quota),
        }),
      );
    } catch (err) {
      setError(describeError(err, 'Gagal menyimpan kategori'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Hapus kategori "${category.name}"?`)) return;
    setBusy(true);
    setError('');
    try {
      await deleteCategory(token, category.id);
      onDeleted();
    } catch (err) {
      setError(describeError(err, 'Gagal menghapus kategori'));
      setBusy(false);
    }
  }

  return (
    <div className="category">
      <form onSubmit={save} className="category-row">
        <label htmlFor={`${prefix}-name`}>
          Nama kategori
          <input id={`${prefix}-name`} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label htmlFor={`${prefix}-price`}>
          Harga (Rp)
          <input
            id={`${prefix}-price`}
            type="number"
            min={0}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
        <label htmlFor={`${prefix}-quota`}>
          Kuota
          <input
            id={`${prefix}-quota`}
            type="number"
            min={0}
            step={1}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
            required
          />
        </label>
        <p className="metric">
          Terjual/ditahan <strong>{category.taken}</strong>
        </p>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Memproses...' : 'Simpan'}
          </button>
          <button type="button" className="danger" onClick={remove} disabled={busy}>
            Hapus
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

type AddProps = Shared & {
  eventId: string;
  onCreated: (category: AdminCategory) => void;
};

function AddCategoryForm({ token, eventId, describeError, onCreated }: AddProps) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [quota, setQuota] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prefix = `add-cat-${eventId}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createCategory(token, eventId, {
        name,
        price: Number(price),
        quota: Number(quota),
      });
      onCreated(created);
      setName('');
      setPrice('');
      setQuota('');
    } catch (err) {
      setError(describeError(err, 'Gagal menambah kategori'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="category add">
      <form onSubmit={submit} className="category-row">
        <label htmlFor={`${prefix}-name`}>
          Kategori baru
          <input
            id={`${prefix}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Reguler"
            required
          />
        </label>
        <label htmlFor={`${prefix}-price`}>
          Harga (Rp)
          <input
            id={`${prefix}-price`}
            type="number"
            min={0}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="100000"
            required
          />
        </label>
        <label htmlFor={`${prefix}-quota`}>
          Kuota
          <input
            id={`${prefix}-quota`}
            type="number"
            min={0}
            step={1}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
            placeholder="100"
            required
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Menyimpan...' : 'Tambah kategori'}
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
