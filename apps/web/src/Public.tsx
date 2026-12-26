import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, createOrder, getPublicEvent, listPublicEvents } from './api';
import type { PublicEvent } from './api';
import { MockPayPage, OrderPage } from './OrderStatus';

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

const formatPrice = (price: number) => rupiah.format(price);
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} WIB`;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Terjadi kesalahan');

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

export function PublicApp({ path }: { path: string }) {
  const detail = /^\/events\/([^/]+)\/?$/.exec(path);
  const order = /^\/orders\/([^/]+)\/?$/.exec(path);
  const mockPay = /^\/mock-pay\/([^/]+)\/?$/.exec(path);
  return (
    <div className="page">
      <header className="topbar">
        <a className="brand" href="/">
          Ivento
        </a>
        <nav className="nav">
          <a href="/admin">Admin</a>
        </nav>
      </header>
      <main>
        {path === '/' ? (
          <EventList />
        ) : detail ? (
          <EventDetail id={decodeURIComponent(detail[1])} />
        ) : order ? (
          <OrderPage accessToken={decodeURIComponent(order[1])} />
        ) : mockPay ? (
          <MockPayPage orderId={decodeURIComponent(mockPay[1])} />
        ) : (
          <section>
            <h1>Halaman tidak ditemukan</h1>
            <p className="empty">
              Alamat yang dibuka tidak ada. <a href="/">Lihat daftar event</a>.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

function EventList() {
  const { data, error, retry } = useLoad(listPublicEvents, []);

  return (
    <section aria-labelledby="events-title">
      <h1 id="events-title">Event mendatang</h1>
      <div className="section">
        {error ? (
          <div className="notice error" role="alert">
            <p>Gagal memuat event: {messageOf(error)}</p>
            <button type="button" onClick={retry}>
              Coba lagi
            </button>
          </div>
        ) : data === null ? (
          <p role="status">Memuat event...</p>
        ) : data.length === 0 ? (
          <div className="empty">
            <p>Belum ada event.</p>
            <p>Event yang sudah tayang akan muncul di sini.</p>
          </div>
        ) : (
          <div className="event-grid">
            {data.map((event) => (
              <EventSummary key={event.id} event={event} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Poster({ event }: { event: PublicEvent }) {
  if (!event.poster_url) return null;
  return (
    <img
      className="poster"
      src={event.poster_url}
      alt={`Poster ${event.name}`}
      width={1200}
      height={675}
      loading="lazy"
    />
  );
}

function EventSummary({ event }: { event: PublicEvent }) {
  const open = event.categories.filter((c) => c.remaining > 0);
  const priceLine =
    event.categories.length === 0
      ? 'Tiket belum tersedia'
      : open.length === 0
        ? 'Tiket habis'
        : `Mulai ${formatPrice(Math.min(...open.map((c) => c.price)))}`;
  return (
    <article className="public-event">
      <Poster event={event} />
      <div className="public-event-body">
        <h2>
          <a href={`/events/${event.id}`}>{event.name}</a>
        </h2>
        <p className="meta">
          {event.venue} · {formatDate(event.starts_at)}
        </p>
        <p className="price-line">{priceLine}</p>
      </div>
    </article>
  );
}

function EventDetail({ id }: { id: string }) {
  const { data, error, retry } = useLoad(() => getPublicEvent(id), [id]);

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <section>
        <p>
          <a href="/">Kembali ke daftar event</a>
        </p>
        {notFound ? (
          <div className="empty" role="alert">
            <p>Event tidak ditemukan.</p>
            <p>Event mungkin sudah disembunyikan atau tautannya salah.</p>
          </div>
        ) : (
          <div className="notice error" role="alert">
            <p>Gagal memuat event: {messageOf(error)}</p>
            <button type="button" onClick={retry}>
              Coba lagi
            </button>
          </div>
        )}
      </section>
    );
  }

  if (data === null) return <p role="status">Memuat detail event...</p>;

  return (
    <article className="detail">
      <p>
        <a href="/">Kembali ke daftar event</a>
      </p>
      <h1>{data.name}</h1>
      <p className="meta">{data.venue}</p>
      <p className="meta">{formatDate(data.starts_at)}</p>
      <Poster event={data} />

      <h2 className="section">Pilih kategori tiket</h2>
      {data.categories.length === 0 ? (
        <p className="empty">Tiket untuk event ini belum tersedia.</p>
      ) : (
        <>
          <ul className="ticket-list">
            {data.categories.map((category) => (
              <li key={category.id}>
                <div>
                  <strong>{category.name}</strong>
                  <span className={category.remaining > 0 ? 'meta' : 'meta sold-out'}>
                    {category.remaining > 0 ? `Sisa ${category.remaining} tiket` : 'Habis'}
                  </span>
                </div>
                <span className="ticket-price">{formatPrice(category.price)}</span>
              </li>
            ))}
          </ul>
          <CheckoutForm event={data} />
        </>
      )}
    </article>
  );
}

function CheckoutForm({ event }: { event: PublicEvent }) {
  const open = event.categories.filter((c) => c.remaining > 0);
  const [categoryId, setCategoryId] = useState(open[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (open.length === 0) {
    return <p className="empty">Tiket habis. Semua kategori untuk event ini sudah tidak tersedia.</p>;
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
      });
      window.location.assign(result.payment_url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat pesanan');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel stack checkout">
      <h2>Beli tiket</h2>
      <label>
        Kategori tiket
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
          {open.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}, {formatPrice(category.price)} (sisa {category.remaining})
            </option>
          ))}
        </select>
      </label>
      <label>
        Jumlah tiket (1 sampai 4)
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
        Nama pembeli
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
      </label>
      <label>
        Email pembeli
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
      </label>
      <p className="meta">
        Stok ditahan 10 menit setelah pesanan dibuat. Harga dan total dihitung server.
      </p>
      <button type="submit" disabled={busy}>
        {busy ? 'Memproses...' : 'Lanjut bayar'}
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
