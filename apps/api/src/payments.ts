import { env } from './env.js';

export interface PaymentInput {
  orderId: string;
  total: number;
  finishUrl: string;
}

export interface PaymentAdapter {
  createPayment(input: PaymentInput): Promise<{ paymentUrl: string }>;
}

const mockAdapter: PaymentAdapter = {
  async createPayment({ orderId }) {
    return { paymentUrl: `${env.APP_BASE_URL}/mock-pay/${orderId}` };
  },
};

const midtransAdapter: PaymentAdapter = {
  async createPayment({ orderId, total, finishUrl }) {
    const res = await fetch('https://app.sandbox.midtrans.com/snap/v1/transactions', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64')}`,
      },
      body: JSON.stringify({
        transaction_details: { order_id: orderId, gross_amount: total },
        expiry: { duration: 10, unit: 'minutes' },
        callbacks: { finish: finishUrl },
      }),
    });
    if (!res.ok) throw new Error(`Midtrans Snap gagal: HTTP ${res.status}`);
    const data = (await res.json()) as { redirect_url?: string };
    if (!data.redirect_url) throw new Error('Midtrans Snap tidak mengembalikan redirect_url');
    return { paymentUrl: data.redirect_url };
  },
};

export const payments: PaymentAdapter = env.PAYMENT_MODE === 'midtrans' ? midtransAdapter : mockAdapter;

const paymentUrls = new Map<string, { url: string; expiresAt: number }>();

// Satu transaksi Snap per order: halaman status polling tiap 3 detik dan Midtrans menolak
// order_id ganda. Cache hilang saat restart; order tetap valid sampai expires_at.
export async function paymentUrlFor(order: {
  id: string;
  total: number;
  expiresAt: Date;
  accessToken: string;
}): Promise<string> {
  const now = Date.now();
  const cached = paymentUrls.get(order.id);
  if (cached && cached.expiresAt > now) return cached.url;
  for (const [id, entry] of paymentUrls) {
    if (entry.expiresAt <= now) paymentUrls.delete(id);
  }
  const { paymentUrl } = await payments.createPayment({
    orderId: order.id,
    total: order.total,
    finishUrl: `${env.APP_BASE_URL}/orders/${encodeURIComponent(order.accessToken)}`,
  });
  paymentUrls.set(order.id, { url: paymentUrl, expiresAt: order.expiresAt.getTime() });
  return paymentUrl;
}
