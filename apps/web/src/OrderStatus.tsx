import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import QRCode from 'qrcode';
import { ApiError, getOrder, mockPay } from './api';
import type { OrderDetail } from './api';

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

export function OrderPage({ accessToken }: { accessToken: string }) {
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

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <section>
        <p>
          <a href="/">Kembali ke daftar event</a>
        </p>
        {notFound ? (
          <div className="empty" role="alert">
            <p>Pesanan tidak ditemukan.</p>
            <p>Periksa kembali tautan pesanan dari halaman pembayaran.</p>
          </div>
        ) : (
          <div className="notice error" role="alert">
            <p>Gagal memuat pesanan: {error instanceof Error ? error.message : 'Terjadi kesalahan'}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Coba lagi
            </button>
          </div>
        )}
      </section>
    );
  }

  if (!order) return <p role="status">Memuat pesanan...</p>;

  return (
    <article className="order">
      <p>
        <a href="/">Kembali ke daftar event</a>
      </p>
      <div className="order-head">
        <h1>Status pesanan</h1>
        <span className="state">Demo</span>
      </div>

      <div className="panel">
        <h2>{order.event.name}</h2>
        <p className="meta">
          {order.event.venue} · {formatDate(order.event.starts_at)}
        </p>
        <dl className="order-facts">
          <div>
            <dt>Kategori</dt>
            <dd>{order.category.name}</dd>
          </div>
          <div>
            <dt>Jumlah</dt>
            <dd>{order.qty} tiket</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{formatPrice(order.total)}</dd>
          </div>
          <div>
            <dt>Batas bayar</dt>
            <dd>{formatDate(order.expires_at)}</dd>
          </div>
        </dl>
      </div>

      {order.status === 'pending' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>Memverifikasi pembayaran</h2>
          <p>
            Pembayaran belum kami terima. Halaman ini diperbarui otomatis setelah pembayaran
            dikonfirmasi.
          </p>
          {order.payment_url && (
            <p>
              <a className="button" href={order.payment_url}>
                Lanjutkan pembayaran
              </a>
            </p>
          )}
        </section>
      )}

      {order.status === 'paid' && (
        <section className="status-panel" aria-live="polite">
          <h2>Pembayaran lunas</h2>
          <p>Tunjukkan QR tiket di bawah ke petugas pintu masuk.</p>
          <ul className="tickets">
            {order.tickets.map((ticket) => (
              <TicketQr key={ticket.id} seq={ticket.seq} qr={ticket.qr} />
            ))}
          </ul>
        </section>
      )}

      {order.status === 'expired' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>Pesanan kedaluwarsa</h2>
          <p>Batas waktu pembayaran lewat. Stok tiket sudah dikembalikan.</p>
          <p>
            <a href={`/events/${order.event.id}`}>Pesan ulang tiket</a>
          </p>
        </section>
      )}

      {order.status === 'needs_review' && (
        <section className="panel status-panel" aria-live="polite">
          <h2>Pembayaran perlu ditinjau</h2>
          <p>
            Pembayaran diterima setelah pesanan kedaluwarsa dan stok tiket sudah habis, jadi tiket
            belum bisa diterbitkan. Hubungi panitia dengan menyebutkan halaman ini.
          </p>
        </section>
      )}
    </article>
  );
}

function TicketQr({ seq, qr }: { seq: number; qr: string }) {
  const [src, setSrc] = useState('');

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

  return (
    <li className="ticket">
      <h3>Tiket {seq}</h3>
      {src ? (
        <img className="qr" src={src} alt={`QR tiket ${seq}`} width={280} height={280} />
      ) : (
        <p className="meta">Menyiapkan QR...</p>
      )}
      <p className="meta">Tanda tangan digital diperiksa saat scan di pintu.</p>
    </li>
  );
}

export function MockPayPage({ orderId }: { orderId: string }) {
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
      setError(err instanceof Error ? err.message : 'Gagal memproses pembayaran mock');
      setBusy(false);
    }
  }

  return (
    <article className="detail">
      <p>
        <a href="/">Kembali ke daftar event</a>
      </p>
      <h1>Pembayaran sandbox</h1>
      <p className="meta">
        Mode mock untuk pengujian. Tidak ada uang sungguhan yang dipindahkan.
      </p>
      <form onSubmit={pay} className="panel stack">
        <p>Tekan tombol di bawah untuk mensimulasikan notifikasi pembayaran lunas.</p>
        <button type="submit" disabled={busy}>
          {busy ? 'Memproses...' : 'Bayar sekarang'}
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
