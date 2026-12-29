function isEnglish() {
  try {
    return localStorage.getItem('ivento-lang') === 'en';
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const langHeader = () => ({ 'Accept-Language': isEnglish() ? 'en' : 'id' });

async function request<T>(method: string, path: string, body?: unknown, _token?: string | null) {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: {
      ...langHeader(),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.message ??
        (isEnglish() ? `Request failed (${res.status})` : `Permintaan gagal (${res.status})`),
    );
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

export type EventStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';

export type EventPromoter = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
};

export type EventFaq = { question: string; answer: string };

export type EventDetails = {
  description: string | null;
  city: string | null;
  category_label: string | null;
  venue_address: string | null;
  map_url: string | null;
  lineup: string | null;
  schedule: string | null;
  faq: EventFaq[];
};

export type EventDetailInput = {
  description: string | null;
  city: string | null;
  category_label: string | null;
  venue_address: string | null;
  map_url: string | null;
  lineup: string | null;
  schedule: string | null;
  faq: EventFaq[] | null;
};

export type AdminEvent = EventDetails & {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  published: boolean;
  featured: boolean;
  status: EventStatus;
  published_at: string | null;
  rejection_reason: string | null;
  promoter: EventPromoter | null;
  categories: AdminCategory[];
};

export type SaleWindow = {
  id: string;
  category_id?: string;
  name: string;
  starts_at: string;
  ends_at: string;
  price: number;
};

export type PromotorCategory = AdminCategory & { sale_windows: SaleWindow[] };

export type PromotorEvent = Omit<AdminEvent, 'promoter' | 'categories' | 'featured'> & {
  categories: PromotorCategory[];
};

export type SaleWindowInput = {
  name: string;
  starts_at: string;
  ends_at: string;
  price: number;
};

export type PromoDiscountType = 'percent' | 'fixed';

export type PromoCode = {
  id: string;
  event_id: string | null;
  code: string;
  discount_type: PromoDiscountType;
  value: number;
  max_uses: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  active: boolean;
  created_at: string;
};

export type PromoInput = {
  code: string;
  event_id: string | null;
  discount_type: PromoDiscountType;
  value: number;
  max_uses: number | null;
  starts_at: string | null;
  expires_at: string | null;
  active: boolean;
};

export type EventInput = Partial<EventDetailInput> & {
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  published: boolean;
  featured?: boolean;
};

export type PromotorEventInput = Partial<EventDetailInput> & {
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
};

export type Petugas = { id: string; email: string; name: string | null };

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
  sale_windows: SaleWindow[];
};

export type PublicEvent = EventDetails & {
  id: string;
  name: string;
  venue: string;
  starts_at: string;
  poster_url: string | null;
  featured: boolean;
  contact_whatsapp: string | null;
  server_time?: string;
  categories: PublicCategory[];
};

export type PublicEventFilters = {
  q?: string;
  city?: string;
  category?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  limit?: number;
};

export type PublicEventMeta = { cities: string[]; categories: string[] };

export type PublicEventsResponse = {
  events: PublicEvent[];
  filters: PublicEventMeta;
  server_time: string;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
};

export type OrderStatus = 'pending' | 'paid' | 'expired' | 'needs_review';

export type OrderDetail = {
  status: OrderStatus;
  qty: number;
  total: number;
  unit_price: number;
  discount: number;
  promo_code: string | null;
  email_status: 'queued' | 'sent' | 'failed' | null;
  expires_at: string;
  server_time: string;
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
  promo_code?: string;
}) {
  return request<{ access_token: string; payment_url: string; expires_at: string }>(
    'POST',
    '/orders',
    input,
  );
}

export type BuyerOrder = {
  id: string;
  access_token: string;
  qty: number;
  total: number;
  discount: number;
  paid_at: string | null;
  event: { id: string; name: string; venue: string; starts_at: string };
  category: { id: string; name: string };
  tickets: { id: string; seq: number; qr: string }[];
};

export async function getBuyerOrders(token?: string) {
  const data = await request<{ orders: BuyerOrder[] }>('GET', '/buyer/orders', undefined, token);
  return data.orders;
}

export const getOrder = (accessToken: string) =>
  request<OrderDetail>('GET', `/orders/${encodeURIComponent(accessToken)}`);

export const mockPay = (orderId: string) =>
  request<{ access_token: string }>('POST', `/mock-pay/${encodeURIComponent(orderId)}`);

export async function listPublicEvents(filters: PublicEventFilters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return request<PublicEventsResponse>('GET', query ? `/events?${query}` : '/events');
}

export const getPublicEvent = (id: string) =>
  request<PublicEvent>('GET', `/events/${encodeURIComponent(id)}`);

export const setEventNotification = (id: string, email: string) =>
  request<{ ok: true }>('POST', `/events/${encodeURIComponent(id)}/notification`, { email });

export type Role = 'admin' | 'petugas' | 'promotor' | 'buyer';

export function login(email: string, password: string) {
  return request<{ token: string; role: Role }>('POST', '/auth/login', { email, password });
}

export type Me = {
  role: Role;
  id: string;
  email: string;
  name: string | null;
  organization?: string | null;
  contact_wa?: string | null;
  status?: 'pending' | 'approved' | 'rejected';
};

export function getMe() {
  return request<Me>('GET', '/auth/me');
}

export function logout() {
  return request<void>('POST', '/auth/logout');
}

export function tokenRole(token: string): Role | null {
  return token === 'admin' || token === 'petugas' || token === 'promotor' || token === 'buyer'
    ? token
    : null;
}

export async function listEvents(token: string, status?: EventStatus) {
  const data = await request<{ events: AdminEvent[] }>(
    'GET',
    status ? `/admin/events?status=${status}` : '/admin/events',
    undefined,
    token,
  );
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

export const approveEvent = (token: string, id: string) =>
  request<AdminEvent>('POST', `/admin/events/${id}/approve`, undefined, token);

export const rejectEvent = (token: string, id: string, reason: string) =>
  request<AdminEvent>('POST', `/admin/events/${id}/reject`, { reason }, token);

export async function listAdminStaff(token: string, eventId: string) {
  const data = await request<{ staff: Petugas[] }>(
    'GET',
    `/admin/events/${eventId}/staff`,
    undefined,
    token,
  );
  return data.staff;
}

export async function setAdminStaff(token: string, eventId: string, userIds: string[]) {
  const data = await request<{ staff: Petugas[] }>(
    'PUT',
    `/admin/events/${eventId}/staff`,
    { user_ids: userIds },
    token,
  );
  return data.staff;
}

export async function listPromotorEvents(token: string) {
  const data = await request<{ events: PromotorEvent[] }>(
    'GET',
    '/promotor/events',
    undefined,
    token,
  );
  return data.events;
}

export const createPromotorEvent = (token: string, input: PromotorEventInput) =>
  request<PromotorEvent>('POST', '/promotor/events', input, token);

export const updatePromotorEvent = (
  token: string,
  id: string,
  input: Partial<PromotorEventInput>,
) => request<PromotorEvent>('PATCH', `/promotor/events/${id}`, input, token);

export const submitPromotorEvent = (token: string, id: string) =>
  request<PromotorEvent>('POST', `/promotor/events/${id}/submit`, undefined, token);

export async function uploadPoster(token: string, file: File) {
  const res = await fetch(token === 'admin' ? '/admin/upload/poster' : '/promotor/upload/poster', {
    method: 'POST',
    credentials: 'include',
    headers: { ...langHeader(), 'Content-Type': file.type },
    body: file,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.message ??
        (isEnglish() ? `Upload failed (${res.status})` : `Upload gagal (${res.status})`),
    );
  }
  return data as { url: string; mime: string; size: number };
}

export async function listPromotorPetugas(token: string) {
  const data = await request<{ petugas: Petugas[] }>('GET', '/promotor/petugas', undefined, token);
  return data.petugas;
}

export async function listPromotorStaff(token: string, eventId: string) {
  const data = await request<{ staff: Petugas[] }>(
    'GET',
    `/promotor/events/${eventId}/staff`,
    undefined,
    token,
  );
  return data.staff;
}

export async function setPromotorStaff(token: string, eventId: string, userIds: string[]) {
  const data = await request<{ staff: Petugas[] }>(
    'PUT',
    `/promotor/events/${eventId}/staff`,
    { user_ids: userIds },
    token,
  );
  return data.staff;
}

export async function listSaleWindows(token: string, categoryId: string) {
  const data = await request<{ sale_windows: SaleWindow[] }>(
    'GET',
    `/promotor/categories/${categoryId}/sale-windows`,
    undefined,
    token,
  );
  return data.sale_windows;
}

export const createSaleWindow = (token: string, categoryId: string, input: SaleWindowInput) =>
  request<SaleWindow>('POST', `/promotor/categories/${categoryId}/sale-windows`, input, token);

export const updateSaleWindow = (
  token: string,
  id: string,
  input: Partial<SaleWindowInput>,
) => request<SaleWindow>('PATCH', `/promotor/sale-windows/${id}`, input, token);

export const deleteSaleWindow = (token: string, id: string) =>
  request<void>('DELETE', `/promotor/sale-windows/${id}`, undefined, token);

export async function listPromos(token: string) {
  const data = await request<{ promos: PromoCode[] }>('GET', '/promotor/promos', undefined, token);
  return data.promos;
}

export const createPromo = (token: string, input: Partial<PromoInput> & { code: string; discount_type: PromoDiscountType; value: number }) =>
  request<PromoCode>('POST', '/promotor/promos', input, token);

export const updatePromo = (token: string, id: string, input: Partial<PromoInput>) =>
  request<PromoCode>('PATCH', `/promotor/promos/${id}`, input, token);

export const deletePromo = (token: string, id: string) =>
  request<void>('DELETE', `/promotor/promos/${id}`, undefined, token);

export type PromotorDashboard = {
  event_id: string | null;
  commission_percent: number;
  totals: {
    tickets_sold: number;
    revenue: number;
    platform_fee: number;
    promoter_net: number;
    check_ins: number;
  };
  payouts: { paid_out: number; balance: number };
  daily: { date: string; tickets_sold: number; revenue: number }[];
};

export function getPromotorDashboard(token: string, eventId?: string) {
  const query = eventId ? `?event_id=${encodeURIComponent(eventId)}` : '';
  return request<PromotorDashboard>('GET', `/promotor/dashboard${query}`, undefined, token);
}

export async function downloadParticipantsCsv(_token: string, eventId: string) {
  const res = await fetch(`/promotor/events/${encodeURIComponent(eventId)}/participants.csv`, {
    credentials: 'include',
    headers: { ...langHeader() },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      data?.error?.message ??
        (isEnglish() ? `CSV download failed (${res.status})` : `Unduh CSV gagal (${res.status})`),
    );
  }
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  return {
    blob: await res.blob(),
    filename: match?.[1] ?? `${isEnglish() ? 'attendees' : 'peserta'}-${eventId}.csv`,
  };
}

export type NeedsReviewOrder = {
  id: string;
  qty: number;
  total: number;
  discount: number;
  buyer_name: string;
  buyer_email: string;
  paid_at: string | null;
  expires_at: string;
  event: { id: string; name: string };
  category: { id: string; name: string };
  promo_code: string | null;
};

export async function listNeedsReview(token: string) {
  const data = await request<{ orders: NeedsReviewOrder[] }>(
    'GET',
    '/admin/needs-review',
    undefined,
    token,
  );
  return data.orders;
}

export function resolveNeedsReview(
  token: string,
  id: string,
  action: 'mark_paid' | 'cancel',
  reason: string,
) {
  return request<{ id: string; status: string; resolution: string; reason: string }>(
    'POST',
    `/admin/orders/${encodeURIComponent(id)}/resolve`,
    { action, reason },
    token,
  );
}

export type AuditLogEntry = {
  id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type AuditLogFilters = {
  actor?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

export function listAuditLogs(token: string, filters: AuditLogFilters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return request<{ logs: AuditLogEntry[]; total: number }>(
    'GET',
    query ? `/admin/audit-logs?${query}` : '/admin/audit-logs',
    undefined,
    token,
  );
}

export type Promoter = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  commission_percent: number;
  gross_revenue: number;
  platform_fee: number;
  net_revenue: number;
  paid_out: number;
  balance: number;
};

export type PromoterPayout = {
  id: string;
  amount: number;
  note: string | null;
  created_at: string;
  created_by_email?: string;
};

export async function listPromoters(token: string) {
  const data = await request<{ promoters: Promoter[] }>('GET', '/admin/promoters', undefined, token);
  return data.promoters;
}

export const approvePromoter = (token: string, id: string) =>
  request<Promoter>('POST', `/admin/promoters/${id}/approve`, undefined, token);

export const rejectPromoter = (token: string, id: string, reason: string) =>
  request<Promoter>('POST', `/admin/promoters/${id}/reject`, { reason }, token);

export const updatePromoterCommission = (token: string, id: string, commissionPercent: number) =>
  request<Promoter>(
    'PATCH',
    `/admin/promoters/${id}/commission`,
    { commission_percent: commissionPercent },
    token,
  );

export const createPromoterPayout = (token: string, id: string, amount: number, note?: string) =>
  request<{ payout: PromoterPayout; promoter: Promoter }>(
    'POST',
    `/admin/promoters/${id}/payouts`,
    { amount, note },
    token,
  );

export async function listPromoterPayouts(token: string, id: string) {
  const data = await request<{ payouts: PromoterPayout[] }>(
    'GET',
    `/admin/promoters/${id}/payouts`,
    undefined,
    token,
  );
  return data.payouts;
}

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  role: 'admin' | 'petugas' | 'promotor';
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
};

export async function listAdminUsers(token: string) {
  const data = await request<{ users: AdminUser[] }>('GET', '/admin/users', undefined, token);
  return data.users;
}

export const createAdminUser = (
  token: string,
  input: {
    email: string;
    password: string;
    role: 'admin' | 'petugas' | 'promotor';
    name?: string;
    organization?: string;
  },
) => request<AdminUser>('POST', '/admin/users', input, token);

export const approveAdminUser = (token: string, id: string) =>
  request<AdminUser>('POST', `/admin/users/${id}/approve`, undefined, token);

export const rejectAdminUser = (token: string, id: string, reason: string) =>
  request<AdminUser>('POST', `/admin/users/${id}/reject`, { reason }, token);

export const registerPromotor = (input: {
  name: string;
  organization: string;
  contact_wa: string;
  email: string;
  password: string;
}) => request<{ status: string }>('POST', '/auth/register/promotor', input);

export const requestMagicLink = (email: string) =>
  request<{ message: string; dev_link?: string }>('POST', '/auth/magic-link/request', { email });

export const verifyMagicLink = (token: string) =>
  request<{ token: string; buyer: { id: string; email: string } }>(
    'POST',
    '/auth/magic-link/verify',
    { token },
  );
