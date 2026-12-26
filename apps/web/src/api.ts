const TOKEN_KEY = 'ivento_admin_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string | null) {
  const res = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.message ?? `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

export type AdminCategory = {
  id: string;
  event_id: string;
  name: string;
  price: number;
  quota: number;
  taken: number;
};

export type AdminEvent = {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  published: boolean;
  categories: AdminCategory[];
};

export type EventInput = {
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  published: boolean;
};

export type CategoryInput = {
  name: string;
  price: number;
  quota: number;
};

export type PublicCategory = {
  id: string;
  name: string;
  price: number;
  remaining: number;
};

export type PublicEvent = {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  categories: PublicCategory[];
};

export type OrderStatus = 'pending' | 'paid' | 'expired' | 'needs_review';

export type OrderDetail = {
  status: OrderStatus;
  qty: number;
  total: number;
  expires_at: string;
  payment_url: string | null;
  event: { id: string; name: string; venue: string; starts_at: string };
  category: { id: string; name: string; price: number };
  tickets: { id: string; seq: number; qr: string }[];
};

export function createOrder(input: {
  category_id: string;
  qty: number;
  buyer_name: string;
  buyer_email: string;
}) {
  return request<{ access_token: string; payment_url: string; expires_at: string }>(
    'POST',
    '/orders',
    input,
  );
}

export const getOrder = (accessToken: string) =>
  request<OrderDetail>('GET', `/orders/${encodeURIComponent(accessToken)}`);

export const mockPay = (orderId: string) =>
  request<{ access_token: string }>('POST', `/mock-pay/${encodeURIComponent(orderId)}`);

export async function listPublicEvents() {
  const data = await request<{ events: PublicEvent[] }>('GET', '/events');
  return data.events;
}

export const getPublicEvent = (id: string) =>
  request<PublicEvent>('GET', `/events/${encodeURIComponent(id)}`);

export function login(email: string, password: string) {
  return request<{ token: string }>('POST', '/auth/login', { email, password });
}

export async function listEvents(token: string) {
  const data = await request<{ events: AdminEvent[] }>('GET', '/admin/events', undefined, token);
  return data.events;
}

export const createEvent = (token: string, input: EventInput) =>
  request<AdminEvent>('POST', '/admin/events', input, token);

export const updateEvent = (token: string, id: string, input: Partial<EventInput>) =>
  request<AdminEvent>('PATCH', `/admin/events/${id}`, input, token);

export const deleteEvent = (token: string, id: string) =>
  request<void>('DELETE', `/admin/events/${id}`, undefined, token);

export const createCategory = (token: string, eventId: string, input: CategoryInput) =>
  request<AdminCategory>('POST', '/admin/categories', { event_id: eventId, ...input }, token);

export const updateCategory = (token: string, id: string, input: Partial<CategoryInput>) =>
  request<AdminCategory>('PATCH', `/admin/categories/${id}`, input, token);

export const deleteCategory = (token: string, id: string) =>
  request<void>('DELETE', `/admin/categories/${id}`, undefined, token);
