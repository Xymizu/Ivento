import QRCode from 'qrcode';
import { prisma } from './db.js';
import { env } from './env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { signTicketQr } from './tickets.js';

const isDev = () => process.env.NODE_ENV !== 'production';
export const MAX_EMAIL_ATTEMPTS = 3;

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// Outbox dev: email dicatat di DB dan dianggap terkirim tanpa layanan luar.
export async function sendEmail(input: { to: string; subject: string; body: string }) {
  const dev = isDev();
  const email = await prisma.emailOutbox.create({
    data: {
      to: input.to,
      subject: input.subject,
      body: input.body,
      status: dev ? 'sent' : 'queued',
      attempts: dev ? 1 : 0,
      sentAt: dev ? new Date() : null,
    },
  });
  if (dev) {
    console.log(`[email:dev] to=${input.to} subject=${input.subject}\n${input.body}`);
  }
  return email;
}

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

async function renderTicketEmail(order: {
  buyerName: string;
  accessToken: string;
  qty: number;
  total: number;
  event: { name: string; venue: string; startsAt: Date };
  category: { name: string };
  tickets: { seq: number; qr: string; qrImage: string }[];
}) {
  const orderUrl = `${env.APP_BASE_URL}/orders/${encodeURIComponent(order.accessToken)}`;
  const when = `${dateFormat.format(order.event.startsAt)} WIB`;
  const subject = `E-tiket ${order.event.name}`;
  const lines = [
    `Terima kasih, ${order.buyerName}. Pembayaran pesananmu sudah lunas.`,
    '',
    `Event: ${order.event.name}`,
    `Venue: ${order.event.venue}`,
    `Waktu: ${when}`,
    `Kategori: ${order.category.name} x ${order.qty}`,
    `Total: Rp ${order.total.toLocaleString('id-ID')}`,
    '',
    `Halaman pesanan (QR tiket juga tersedia di sini): ${orderUrl}`,
    '',
    'Tunjukkan QR berikut saat scan di pintu masuk:',
    ...order.tickets.map((t) => `Tiket ${t.seq}: ${t.qr}`),
  ];
  const htmlTickets = order.tickets
    .map(
      (t) =>
        `<li><strong>Tiket ${t.seq}</strong><br><img src="${t.qrImage}" alt="QR tiket ${t.seq}" width="240" height="240"></li>`,
    )
    .join('');
  const html = `<!doctype html><html><body style="font-family:sans-serif;line-height:1.5">
<h2>E-tiket ${escapeHtml(order.event.name)}</h2>
<p>Terima kasih, ${escapeHtml(order.buyerName)}. Pembayaran pesananmu sudah lunas.</p>
<p><strong>Venue:</strong> ${escapeHtml(order.event.venue)}<br>
<strong>Waktu:</strong> ${escapeHtml(when)}<br>
<strong>Kategori:</strong> ${escapeHtml(order.category.name)} x ${order.qty}<br>
<strong>Total:</strong> Rp ${order.total.toLocaleString('id-ID')}</p>
<p><a href="${escapeHtml(orderUrl)}">Buka halaman pesanan</a></p>
<p>Tunjukkan QR berikut saat scan di pintu masuk:</p>
<ul style="list-style:none;padding:0">${htmlTickets}</ul>
</body></html>`;
  return { subject, body: lines.join('\n'), html };
}

/** Dipanggil di dalam transaksi saat order bertransisi ke paid; satu email per order. */
export async function queueTicketEmail(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      category: { include: { event: true } },
      tickets: { orderBy: { seq: 'asc' } },
    },
  });
  const signed = order.tickets.map((t) => ({
    seq: t.seq,
    qr: signTicketQr(t.id, order.category.event.id),
    qrImage: '',
  }));
  for (const ticket of signed) {
    ticket.qrImage = await QRCode.toDataURL(ticket.qr, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
  }
  const rendered = await renderTicketEmail({
    buyerName: order.buyerName,
    accessToken: order.accessToken,
    qty: order.qty,
    total: order.total,
    event: {
      name: order.category.event.name,
      venue: order.category.event.venue,
      startsAt: order.category.event.startsAt,
    },
    category: { name: order.category.name },
    tickets: signed,
  });
  await tx.emailOutbox.create({
    data: {
      orderId: order.id,
      to: order.buyerEmail,
      subject: rendered.subject,
      body: rendered.body,
      html: rendered.html,
      template: 'eticket',
      status: 'queued',
    },
  });
}

async function deliverEmail(row: { to: string; subject: string; body: string }) {
  if (!isDev()) {
    throw new Error('Provider email production belum dikonfigurasi');
  }
  console.log(`[email:dev] to=${row.to} subject=${row.subject}\n${row.body}`);
}

/** Worker pengiriman di luar transaksi order; gagal kirim tidak menyentuh order/tiket. */
export async function processEmailOutbox(
  deliver: (row: { to: string; subject: string; body: string }) => Promise<void> = deliverEmail,
  options: { orderId?: string } = {},
) {
  const rows = await prisma.emailOutbox.findMany({
    where: {
      status: { in: ['queued', 'failed'] },
      attempts: { lt: MAX_EMAIL_ATTEMPTS },
      ...(options.orderId ? { orderId: options.orderId } : {}),
    },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const row of rows) {
    const claimed = await prisma.emailOutbox.updateMany({
      where: {
        id: row.id,
        attempts: row.attempts,
        status: { in: ['queued', 'failed'] },
      },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    try {
      await deliver({ to: row.to, subject: row.subject, body: row.body });
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: { status: 'sent', sentAt: new Date(), error: null },
      });
    } catch (err) {
      const attempts = row.attempts + 1;
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: {
          status: attempts >= MAX_EMAIL_ATTEMPTS ? 'failed' : 'queued',
          error: err instanceof Error ? err.message : 'Gagal mengirim email',
        },
      });
    }
  }
}

export async function runEmailJob(): Promise<void> {
  await processEmailOutbox();
}

/** Kirim email ke pendaftar "Set notification" saat jadwal penjualan event mulai. */
export async function runSaleReminderJob(): Promise<void> {
  const now = new Date();
  const pending = await prisma.eventNotification.findMany({
    where: {
      notifiedAt: null,
      event: {
        published: true,
        status: 'approved',
        categories: { some: { saleWindows: { some: { startsAt: { lte: now } } } } },
      },
    },
    include: { event: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  for (const row of pending) {
    const claimed = await prisma.eventNotification.updateMany({
      where: { id: row.id, notifiedAt: null },
      data: { notifiedAt: now },
    });
    if (claimed.count === 0) continue;
    const url = `${env.APP_BASE_URL}/events/${encodeURIComponent(row.event.id)}`;
    try {
      await sendEmail({
        to: row.email,
        subject: `Tiket ${row.event.name} sudah dijual`,
        body: `Penjualan tiket ${row.event.name} sudah dibuka.\n\nBeli tiket di: ${url}`,
      });
    } catch (err) {
      await prisma.eventNotification.update({ where: { id: row.id }, data: { notifiedAt: null } });
      throw err;
    }
  }
}
