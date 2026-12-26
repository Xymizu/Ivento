import { env } from './env.js';

export interface PaymentInput {
  orderId: string;
  total: number;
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
  async createPayment({ orderId, total }) {
    const res = await fetch('https://app.sandbox.midtrans.com/snap/v1/transactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64')}`,
      },
      body: JSON.stringify({
        transaction_details: { order_id: orderId, gross_amount: total },
        expiry: { duration: 10, unit: 'minutes' },
      }),
    });
    if (!res.ok) throw new Error(`Midtrans Snap gagal: HTTP ${res.status}`);
    const data = (await res.json()) as { redirect_url?: string };
    if (!data.redirect_url) throw new Error('Midtrans Snap tidak mengembalikan redirect_url');
    return { paymentUrl: data.redirect_url };
  },
};

export const payments: PaymentAdapter = env.PAYMENT_MODE === 'midtrans' ? midtransAdapter : mockAdapter;
