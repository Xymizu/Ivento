# Kontrak API

Status: draft, sumber rincian endpoint. Ringkasan ada di `docs/architecture.md`; aturan kerja di `AGENTS.md`. Requirement: `PRD.md` dan `docs/specs/`.

## Konvensi umum

- Base URL: `/` (same origin web; scanner memanggil URL yang sama).
- Body request/response: JSON (`Content-Type: application/json`), kecuali disebut lain.
- Waktu: ISO 8601 UTC (`2026-12-26T10:00:00.000Z`).
- Uang: integer rupiah (tanpa desimal).
- ID: UUID string.
- Auth: Better Auth. Web memakai cookie session httpOnly (`better-auth.session_token`, berisi token session dari database); scanner/API klien boleh memakai header `Authorization: Bearer <token session>` dari respons login. Role ada di tabel `users` (`admin` / `petugas` / `promotor` / `buyer`). Session hilang/kedaluwarsa/dicabut atau akun promotor belum/tidak approved → `401`.
- Validasi input memakai Zod; input tidak valid → `400` tanpa efek samping.
- Harga dan total selalu dihitung server; nilai uang dari client diabaikan/ditolak.
- Endpoint publik (`/auth/login`, `/events*`, `/orders*`, `/webhooks/*`) memakai rate limit; lewat batas → `429`.
- Bahasa pesan: default Indonesia. Bila header `Accept-Language` diawali `en`, field `message` diterjemahkan ke Inggris; `code` tidak berubah.
- Body JSON maksimal 256 KB (`413` lewat batas); `/uploads/*` disajikan statis tanpa daftar direktori/dotfile.
- Semua respons membawa header keamanan (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`) dan `X-Request-Id` (dari klien bila cocok `[A-Za-z0-9_.-]{1,64}`, selain itu UUID). Log server berbentuk JSON dengan `requestId` yang sama.
- Health check publik: `GET /healthz` → `200 { "status": "ok" }`; `GET /readyz` → `200 { "status": "ready" }` atau `503 { "status": "unavailable" }` bila DB tidak bisa dihubungi.

### Format error

```json
{ "error": { "code": "KODE_MESIN", "message": "Pesan untuk manusia" } }
```

`message` boleh ditampilkan ke pengguna; `code` untuk logika klien/tes.

## Hak akses

| Endpoint | Publik | petugas | promotor | admin |
|---|---|---|---|---|
| `POST /auth/login`, `/auth/register/promotor`, `/auth/magic-link/*` | ya | ya | ya | ya |
| `GET /auth/me` | - | token sendiri | token sendiri | token sendiri |
| `GET /events`, `GET /events/:id`, `/uploads/*` | ya | ya | ya | ya |
| `POST /orders`, `GET /orders/:access_token` | ya | ya | ya | ya |
| `POST /mock-pay/:orderId` | hanya `PAYMENT_MODE=mock` | - | - | - |
| `GET /buyer/orders` | - | - | ya (pembeli) | ya (pembeli) |
| `POST /webhooks/midtrans` | ya (verifikasi signature) | - | - | - |
| `/promotor/*` | 401 | 403 | ya (event miliknya) | 403 |
| `/admin/*` | 401 | 403 | 403 | ya |
| `GET /scan/events`, `POST /scan` | 401 | event yang ditugaskan | 403 | semua event approved |

## Auth

### POST /auth/login

Request: `{ "email": "admin@demo.test", "password": "..." }`

Response `200`: `{ "token": "<token session Better Auth>", "role": "admin" | "petugas" | "promotor" | "buyer" }` + header `Set-Cookie` session httpOnly. Token Bearer yang sama juga diterima endpoint terproteksi.

Error: `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS` (email tidak ada atau password salah, pesan sama untuk keduanya).

Akun admin dan petugas hanya dibuat lewat seed. Promotor mendaftar lewat endpoint publik dan harus disetujui admin sebelum bisa login. Password hash bcrypt lama di `users.password_hash` dipindahkan otomatis ke `accounts` saat login pertama. Tidak ada reset password atau refresh token.

### POST /auth/logout

Mencabut session aktif (cookie maupun Bearer) di database dan menghapus cookie. Response `204`.

### POST /auth/register/promotor

Request: `{ "name": "...", "organization": "...", "contact_wa": "08xx atau 628xx", "email": "...", "password": "min 8 karakter" }`

`contact_wa` wajib, dinormalisasi ke format `62...` dan disimpan sebagai kontak CS promotor. Response `201`: `{ "status": "pending" }`. Error: `400 VALIDATION_ERROR` (termasuk nomor WA tidak valid), `409 EMAIL_TAKEN`.

### POST /auth/login (promotor)

Selain admin/petugas, akun promotor berstatus `approved` bisa login. Promotor `pending` → `403 ACCOUNT_PENDING`; `rejected` → `403 ACCOUNT_REJECTED`.

### Magic link pembeli (opsional)

- `POST /auth/magic-link/request` body `{ "email": "..." }` → `202 { "message": "..." }`. Di luar `NODE_ENV=production` menyertakan `dev_link`. Link Better Auth berlaku 15 menit dan sekali pakai; email dicatat di `email_outbox`. Email milik akun non-pembeli tidak dikirimi link (respons tetap netral).
- `POST /auth/magic-link/verify` body `{ "token": "..." }` → `200 { "token": "<token session pembeli>", "buyer": { "id": "uuid", "email": "..." } }` + `Set-Cookie` session httpOnly; order guest dengan email sama diklaim ke `buyer_id`. Error: `400 INVALID_MAGIC_LINK`.
- Akun pembeli disimpan di `users` dengan role `buyer`.
- `GET /auth/me` (butuh session cookie/Bearer) → data akun sesuai role (`admin`/`petugas`/`promotor`/`buyer`).

### Approval & keuangan promotor (admin)

- `GET /admin/promoters` → `{ "promoters": [{ id, email, name, organization, status, rejection_reason, commission_percent, gross_revenue, platform_fee, net_revenue, paid_out, balance }] }`.
- `POST /admin/promoters/:id/approve` → promotor jadi `approved`.
- `POST /admin/promoters/:id/reject` body `{ "reason": "..." }` → promotor jadi `rejected` dengan alasan.
- `PATCH /admin/promoters/:id/commission` body `{ "commission_percent": 10 }` (0–100) → mengubah komisi promotor; order yang sudah lunas tidak berubah. Audit: `promotor_commission_update`.
- `POST /admin/promoters/:id/payouts` body `{ "amount": 100000, "note": "..."? }` → mencatat pencairan manual; `amount` integer > 0 dan tidak boleh melebihi `balance` (`409 INSUFFICIENT_BALANCE`). Response `201 { payout, promoter }`. Audit: `promotor_payout_create`.
- `GET /admin/promoters/:id/payouts` → `{ "payouts": [{ id, amount, note, created_at, created_by_email }] }` terbaru dulu.
- Approve/reject tercatat di `audit_logs` (`promotor_approve` / `promotor_reject`).

### Kelola akun (admin)

Semua endpoint hanya role `admin` (tanpa token `401`, role lain `403`). Objek akun: `{ id, email, name, organization, role, status, rejection_reason }`.

- `GET /admin/users` → `{ "users": [objek akun] }` untuk semua akun non-pembeli, urut role lalu email.
- `POST /admin/users` body `{ "email", "password" (min 8), "role": "admin" | "petugas" | "promotor", "name"?, "organization"? }` → `201` objek akun langsung `approved` dan bisa login; email terpakai → `409 EMAIL_TAKEN`. Audit: `user_create`.
- `POST /admin/users/:id/approve` → `200` objek akun `approved`, alasan penolakan dikosongkan. Akun tidak ada → `404 NOT_FOUND`. Audit: `user_approve`.
- `POST /admin/users/:id/reject` body `{ "reason": "..." }` (wajib, trim 1..500) → `200` objek akun `rejected` dengan alasan; alasan kosong → `400 VALIDATION_ERROR`; menolak akun sendiri → `409 CANNOT_MODIFY_SELF`; akun tidak ada → `404 NOT_FOUND`. Akun `rejected` tidak bisa login (`403 ACCOUNT_REJECTED`). Audit: `user_reject`.
- Catatan: listing hanya non-pembeli, tetapi approve/reject bekerja berdasarkan `id` akun yang ada; pembeli tidak dikelola lewat halaman ini.

## Events (publik)

Event yang tampil hanya yang `published = true` dan `status = 'approved'`. Sisa stok = `quota - taken`.

### GET /events

Response `200`:

```json
{
  "events": [
    {
      "id": "uuid",
      "name": "Konser Demo",
      "venue": "GBK",
      "starts_at": "2026-12-31T12:00:00.000Z",
      "poster_url": "https://... atau null",
      "categories": [
        { "id": "uuid", "name": "Reguler", "price": 100000, "remaining": 42 }
      ]
    }
  ]
}
```

Query opsional: `q` (cari case-insensitive di nama, venue, kota, deskripsi, lineup), `city`, `category` (cocok case-insensitive dengan `city`/`category_label`), `date_from`, `date_to` (ISO 8601 dengan offset, inklusif; format salah atau `date_from` > `date_to` ? `400 VALIDATION_ERROR`), `page` (bilangan bulat >= 1), `limit` (bilangan bulat 1-24). Tanpa `page`/`limit`, semua hasil dikembalikan seperti sebelumnya; bila salah satunya dikirim, default `page=1`, `limit=9`.

Response `200`: `{ "events": [...], "filters": { "cities": [...], "categories": [...] }, "server_time": "...", "page": 1, "page_size": 9, "total": 28, "total_pages": 4 }`. `filters` berisi semua opsi dari event tayang (tidak ikut terfilter). Event yang belum published, masih draft, menunggu review, atau ditolak tidak ikut. `page` di luar jangkauan mengembalikan `events: []` dengan `total` tetap.

Field event publik: `id, name, venue, starts_at, poster_url, featured, contact_whatsapp, description, city, category_label, venue_address, map_url, lineup, schedule, faq, categories`. `contact_whatsapp` berisi nomor CS promotor (format `62...`) atau `null`. `faq` array `{ question, answer }` (kosong bila belum ada). Tiap kategori berisi `id, name, price, remaining, sale_windows`; `sale_windows` array `{ id, name, starts_at, ends_at, price }` berurutan waktu. Urutan daftar: `featured` true lebih dulu, lalu `starts_at` terdekat.

### GET /events/:id

Response `200`: satu objek event dengan bentuk yang sama seperti item di atas, ditambah `server_time` (ISO 8601) untuk hitung mundur.

Error: `404 NOT_FOUND` (tidak ada atau belum approved/published).

### POST /events/:id/notification

Request: `{ "email": "pembeli@example.com" }`.

Mendaftarkan email untuk diberi tahu saat jadwal penjualan event mulai. Email di-trim/lowercase; email sama untuk event sama idempotent.

Response `201`: `{ "ok": true }`.

Error: `400 VALIDATION_ERROR` (email tidak valid), `404 NOT_FOUND` (event tidak ada/belum tayang), `409 NOT_ON_SALE` (event sudah on sale atau tidak punya jadwal penjualan mendatang), `429 RATE_LIMITED` (30/menit per IP).

## Admin: events dan categories

Semua butuh role `admin`. Objek admin:

```json
{
  "id": "uuid",
  "name": "Konser Demo",
  "venue": "GBK",
  "starts_at": "2026-12-31T12:00:00.000Z",
  "poster_url": null,
  "published": false,
  "featured": false,
  "status": "draft",
  "published_at": null,
  "rejection_reason": null,
  "promoter": null,
  "description": null,
  "city": null,
  "category_label": null,
  "venue_address": null,
  "map_url": null,
  "lineup": null,
  "schedule": null,
  "faq": [],
  "categories": [
    { "id": "uuid", "event_id": "uuid", "name": "Reguler", "price": 100000, "quota": 100, "taken": 0 }
  ]
}
```

Field detail event yang diterima `POST`/`PATCH` (admin maupun promotor): `description` (maks 10000), `city` (maks 120), `category_label` (maks 120), `venue_address` (maks 500), `map_url` (http/https, maks 1000), `lineup` (maks 5000), `schedule` (maks 5000), `faq` (array maks 50 `{ question (1..500), answer (1..2000) }`, boleh `null`). Field nullable dapat dikosongkan dengan `null`; `faq` `null` dibaca kembali sebagai `[]`.

### POST /admin/upload/poster

Sama dengan upload poster promotor: body biner gambar (Content-Type `image/png`, `image/jpeg`, atau `image/webp`, maks 2 MB) → `201 { url, mime, size }`. Error: `400 INVALID_IMAGE`, `413 PAYLOAD_TOO_LARGE`.

### GET /admin/events

Response `200`: `{ "events": [objek admin event, termasuk yang belum published] }`.

### POST /admin/events

Request: `{ "name": "...", "venue": "...", "starts_at": "ISO 8601", "poster_url": "...?" , "published": false?, "featured": false? }`

Response `201`: objek admin event (`categories: []`). Field `featured` menandai event unggulan yang ditampilkan lebih dulu di daftar publik/beranda; tetap tersembunyi bila belum `published`.

### PATCH /admin/events/:id

Request: sebagian field `name`, `venue`, `starts_at`, `poster_url`, `published`, `featured`. Untuk menyembunyikan event: `{ "published": false }`. Untuk menjadikan event unggulan: `{ "featured": true }`.

Response `200`: objek admin event. Error: `404 NOT_FOUND`.

### DELETE /admin/events/:id

Response `204` (tanpa body), hanya jika belum ada pesanan pada event ini.

Error: `404 NOT_FOUND`; `409 EVENT_HAS_ORDERS` (event yang sudah punya pesanan tidak bisa dihapus, sembunyikan lewat `PATCH published=false`).

### POST /admin/categories

Request: `{ "event_id": "uuid", "name": "...", "price": 100000, "quota": 100 }` (`price` dan `quota` integer >= 0).

Response `201`: objek admin category. Error: `404 NOT_FOUND` (event tidak ada).

### PATCH /admin/categories/:id

Request: sebagian field `name`, `price`, `quota`.

Response `200`: objek admin category.
Error: `404 NOT_FOUND`; `409 QUOTA_BELOW_TAKEN` jika `quota` baru < `taken`.

### DELETE /admin/categories/:id

Response `204`. Error: `404 NOT_FOUND`; `409 CATEGORY_HAS_ORDERS` jika kategori sudah punya pesanan.

## Promotor: event, poster, staff

Semua butuh role `promotor` yang sudah approved. Event promotor lain diperlakukan `404 NOT_FOUND`.

- `GET /promotor/events` → `{ "events": [ objek event promotor ] }`; field: `id, name, venue, starts_at, poster_url, published, status, published_at, rejection_reason`, field detail event (`description, city, category_label, venue_address, map_url, lineup, schedule, faq`), dan `categories` (termasuk `quota`, `taken`, `sale_windows`).
- `POST /promotor/events` body `{ name, venue, starts_at, poster_url? }` + field detail opsional di atas → `201` event `status: "draft"`, `published: false`. `poster_url` boleh URL absolut atau URL relatif `/uploads/...` hasil upload.
- `PATCH /promotor/events/:id` body sebagian field event (termasuk field detail) → `200`. Hanya boleh saat status `draft` atau `rejected`; selain itu `409 EVENT_LOCKED`.
- `POST /promotor/events/:id/submit` → `200 status: "pending_review"`. Hanya dari `draft`/`rejected`; selain itu `409 INVALID_EVENT_STATE`.
- `POST /promotor/upload/poster` body biner gambar (Content-Type `image/png`, `image/jpeg`, atau `image/webp`, maks 2 MB) → `201 { url, mime, size }`. Isi diperiksa lewat magic bytes dan harus cocok dengan Content-Type. Error: `400 INVALID_IMAGE`, `413 PAYLOAD_TOO_LARGE`. Dengan `STORAGE_DRIVER=local` (default), file disimpan di folder upload lokal dan disajikan di `GET /uploads/:file`; dengan `STORAGE_DRIVER=r2`, file diunggah ke Cloudflare R2 dan `url` berbentuk `/media/posters/<uuid>.<ext>` yang di-stream API dari R2. Kegagalan storage mengembalikan `502 STORAGE_UNAVAILABLE`.
- `GET /promotor/petugas` → `{ "petugas": [{ id, email, name }] }` (hanya role `petugas` approved).
- `GET /promotor/events/:id/staff` → `{ "staff": [{ id, email, name }] }`.
- `PUT /promotor/events/:id/staff` body `{ "user_ids": ["uuid", ...] }` → mengganti seluruh daftar petugas event; duplikat diabaikan; selain petugas approved → `400 INVALID_STAFF`. Tercatat di `audit_logs` (`event_staff_update`).
- `GET /promotor/dashboard?event_id=uuid?` → `{ event_id, commission_percent, totals: { tickets_sold, revenue, platform_fee, promoter_net, check_ins }, payouts: { paid_out, balance }, daily: [{ date, tickets_sold, revenue }] }`. `totals` dan `daily` mengikuti filter event (tanggal WIB); `payouts` selalu total akun promotor; `commission_percent` tarif aktif promotor.

### Jadwal penjualan & kode promo (promotor)

Semua endpoint memerlukan role `promotor` approved; kategori/event/jadwal/promo milik promotor lain → `404 NOT_FOUND` (tanpa membocorkan keberadaan).

- `GET /promotor/categories/:categoryId/sale-windows` → `{ "sale_windows": [{ id, category_id, name, starts_at, ends_at, price }] }` urut waktu.
- `POST /promotor/categories/:categoryId/sale-windows` body `{ name (1..80), starts_at, ends_at, price (int >= 0) }` → `201` objek sale window. `starts_at < ends_at`; jadwal tidak boleh tumpang tindih pada kategori yang sama (`400 VALIDATION_ERROR`). Audit: `sale_window_create`.
- `PATCH /promotor/sale-windows/:windowId` body sebagian field yang sama → `200` objek sale window. Audit: `sale_window_update`.
- `DELETE /promotor/sale-windows/:windowId` → `204`. Audit: `sale_window_delete`.
- `GET /promotor/promos` → `{ "promos": [{ id, event_id, code, discount_type, value, max_uses, used_count, starts_at, expires_at, active, created_at }] }` milik promotor (terbaru dulu).
- `POST /promotor/promos` body `{ code (2..40, di-uppercase), event_id? (nullable), discount_type: "percent" | "fixed", value (int >= 1; percent maks 100), max_uses? (int >= 1 | null), starts_at?, expires_at?, active? }` → `201` objek promo. Kode unik per promotor (`409 PROMO_CODE_EXISTS`); `starts_at < expires_at`; event yang dirujuk harus milik promotor. Audit: `promo_create`.
- `PATCH /promotor/promos/:promoId` body sebagian field → `200` objek promo. Audit: `promo_update`.
- `DELETE /promotor/promos/:promoId` → `204`; promo yang sudah dipakai order → `409 PROMO_HAS_ORDERS` (nonaktifkan saja lewat `active: false`). Audit: `promo_delete`.

## Admin: approval event & staff

- `GET /admin/events?status=pending_review` memfilter antrean review; nilai status di luar `draft/pending_review/approved/rejected` → `400 VALIDATION_ERROR`. Objek admin event sudah memuat `featured, status, published_at, rejection_reason, promoter`, field detail event, dan `categories`.
- `POST /admin/events/:id/approve` → hanya dari `pending_review`; menjadi `approved`, `published: true`, `published_at` terisi. Selain itu `409 INVALID_EVENT_STATE`. Audit: `event_approve`.
- `POST /admin/events/:id/reject` body `{ "reason": "..." }` → hanya dari `pending_review`; menjadi `rejected`, `published: false`, alasan tersimpan. Audit: `event_reject`.
- `GET /admin/events/:id/staff` dan `PUT /admin/events/:id/staff` (body sama dengan promotor) untuk menugaskan petugas; audit: `event_staff_update`.
- `GET /admin/petugas` → daftar petugas approved.

## Orders (publik)

Status order: `pending`, `paid`, `expired`, `needs_review`. `access_token` adalah token acak (>= 128 bit) dan tidak bisa ditebak; salah token → `404`.

### POST /orders

Request:

```json
{ "category_id": "uuid", "qty": 2, "buyer_name": "Budi", "buyer_email": "budi@example.com", "promo_code": "HEMAT10" }
```

Aturan:
- `qty` integer 1..4. `promo_code` opsional.
- Harga diambil dari database: jika kategori punya `sale_windows`, wajib ada tahap aktif (`starts_at <= now < ends_at`, memakai `now()` DB); tidak ada ? `409 SALE_WINDOW_CLOSED`. Tanpa jadwal memakai harga kategori.
- Promo dicari berdasarkan promotor event + kode uppercase: tidak ada/nonaktif/salah event/di luar masa berlaku ? `400 PROMO_INVALID`; kuota habis ? `409 PROMO_EXHAUSTED`.
- Diskon `percent` = `floor(harga ? qty ? value / 100)`; `fixed` = `min(value, harga ? qty)`; total minimal 0. `total = harga ? qty ? diskon`. `used_count` naik bersyarat di transaksi yang sama dengan tahan stok.
- Saat order `pending` kedaluwarsa, stok dan kuota promo dikembalikan. Pembayaran terlambat setelah expired mencoba menahan ulang stok dan kuota promo; bila salah satu tidak tersedia ? `needs_review`.
- Webhook mencocokkan `gross_amount` dengan `total` yang sudah didiskon.
- Saat order menjadi `paid`, `platform_fee = floor(total * commission_bps / 10000)` dan `promoter_net = total - platform_fee` disimpan di order; komisi promotor default 10% (`1000` bps). Order lunas lama tidak dipotong (`platform_fee = 0`, `promoter_net = total`).
- Dalam satu transaksi database:
  `UPDATE categories SET taken = taken + :qty WHERE id = :id AND taken + :qty <= quota`
  lalu buat order `status = pending`, `expires_at = now() + interval '10 minutes'`.
  Jika update mengenai 0 baris → `409 TICKET_SOLD_OUT` dengan pesan "Tiket habis".
- URL bayar (Midtrans Snap sandbox, masa bayar 10 menit) dibuat **setelah** transaksi selesai. Jika gagal → order diubah `pending → expired` dan stok dikembalikan (bersyarat), lalu `502 PAYMENT_PROVIDER_ERROR`.

Response `201`:

```json
{ "access_token": "opaque-token", "payment_url": "https://app.sandbox.midtrans.com/snap/...", "expires_at": "2026-12-26T10:10:00.000Z" }
```

Saat order dibuat oleh pembeli yang login (session cookie/Bearer `buyer`), `buyer_id` langsung diisi. Checkout guest tetap boleh tanpa token.

Error: `400 VALIDATION_ERROR`; `404 CATEGORY_NOT_FOUND`; `409 TICKET_SOLD_OUT`; `502 PAYMENT_PROVIDER_ERROR`; `429 RATE_LIMITED`.

### GET /orders/:access_token

Response `200`:

```json
{
  "status": "paid",
  "qty": 2,
  "total": 200000,
  "unit_price": 100000,
  "discount": 0,
  "promo_code": null,
  "email_status": "queued",
  "expires_at": "2026-12-26T10:10:00.000Z",
  "server_time": "2026-12-26T10:00:00.000Z",
  "payment_url": null,
  "event": { "id": "uuid", "name": "Konser Demo", "venue": "GBK", "starts_at": "2026-12-31T12:00:00.000Z" },
  "category": { "id": "uuid", "name": "Reguler", "price": 100000 },
  "tickets": [
    { "id": "uuid", "seq": 1, "qr": "base64url(ticket_id.event_id).base64url(signature)" }
  ]
}
```

- `tickets` hanya berisi QR jika `status = paid`; selain itu array kosong (QR tidak pernah dikirim sebelum lunas).
- `payment_url` hanya untuk `status = pending` (boleh dibuat ulang lewat adapter bila perlu); selain itu `null`.
- `email_status` adalah status kirim e-tiket (`queued`/`sent`/`failed`) atau `null` bila belum/tidak ada email; alamat dan isi email tidak pernah dikembalikan.
- Saat order bertransisi ke `paid` (termasuk pembayaran terlambat yang berhasil), satu email e-tiket (`template = eticket`, `order_id` unik) dibuat di transaksi yang sama dengan penerbitan tiket, lalu dikirim worker di luar transaksi. Retry maksimal 3 kali; gagal kirim hanya menandai email `failed` dan tidak membatalkan tiket. Di dev, outbox mencatat dan menganggap email terkirim; provider production belum dikonfigurasi.
- Selama `status = pending`, UI menampilkan "Memverifikasi pembayaran".
- `status = needs_review` dan `expired` ditampilkan apa adanya; tidak ada QR.
- `404 NOT_FOUND` untuk token tidak dikenal.

### Transisi status order

| Dari | Ke | Pemicu |
|---|---|---|
| `pending` | `paid` | Webhook sah: lunas tepat waktu → tiket terbit dalam transaksi yang sama |
| `pending` | `expired` | Job tiap 30 detik untuk `expires_at < now()`; atau gagal membuat URL bayar; atau notifikasi deny/cancel/expire |
| `expired` | `paid` | Webhook lunas datang terlambat dan stok berhasil ditahan ulang → tiket terbit |
| `expired` | `needs_review` | Webhook lunas datang terlambat tetapi stok habis → tanpa tiket |
| `needs_review` | `paid` | Resolve admin `mark_paid`: stok (dan kuota promo bila ada) berhasil ditahan ulang -> tiket terbit + email |
| `needs_review` | `expired` | Resolve admin `cancel` (refund manual): status ditutup, stok/kuota tidak disentuh |
| `paid`, `expired` | - | final |

Semua perubahan status memakai `UPDATE ... WHERE id = :id AND status = :status_sebelumnya` (bersyarat). Pengembalian stok saat expired juga bersyarat dan hanya terjadi sekali. Transisi ke `paid` (termasuk dari `expired` dan resolve admin `mark_paid`) membuat satu email e-tiket; transisi ke `needs_review` tidak membuat email. Saat order masuk `needs_review` karena pembayaran terlambat, `paid_at` diisi waktu pembayaran diterima.

### GET /buyer/orders

Auth: role `buyer` (session cookie atau Bearer token hasil magic link). Tanpa token/token salah  `401`; role lain  `403`.

Response `200`: `{ "orders": [{ id, access_token, qty, total, discount, paid_at, event: { id, name, venue, starts_at }, category: { id, name }, tickets: [{ id, seq, qr }] }] }` hanya order `paid` yang `buyer_id`-nya milik pembeli ini, terbaru dulu. QR memakai token bertanda tangan yang sama dengan halaman order.

## Admin: operasional needs_review & audit log

Semua endpoint di bagian ini hanya untuk role `admin` (tanpa token `401`, role lain `403`).

### GET /admin/needs-review

Response `200`: `{ "orders": [{ id, qty, total, discount, buyer_name, buyer_email, paid_at, expires_at, event: { id, name }, category: { id, name }, promo_code }] }` hanya order berstatus `needs_review`, terbaru dulu berdasarkan `expires_at`.

### POST /admin/orders/:id/resolve

Request: `{ "action": "mark_paid" | "cancel", "reason": "alasan wajib 1..500 karakter" }`.

- `mark_paid`: dalam satu transaksi, ubah bersyarat `needs_review -> paid` (`paid_at = COALESCE(paid_at, now())`), tahan ulang stok (`taken + qty <= quota`), tahan ulang kuota promo (bila order memakai promo: aktif, dalam masa berlaku, kuota tersedia), terbitkan tiket, dan buat email e-tiket. Gagal stok -> `409 STOCK_UNAVAILABLE`; gagal promo -> `409 PROMO_UNAVAILABLE`; keduanya rollback total dan order tetap `needs_review`. Pengiriman email dilakukan di luar transaksi.
- `cancel`: ubah bersyarat `needs_review -> expired` tanpa menyentuh stok/kuota/tiket (sudah dilepas saat masuk `needs_review`).
- Order tidak ada -> `404 NOT_FOUND`; status bukan `needs_review` -> `409 INVALID_ORDER_STATE`; input tidak valid -> `400 VALIDATION_ERROR`.
- Response `200`: `{ "id": "uuid", "status": "paid" | "expired", "resolution": "mark_paid" | "cancel", "reason": "..." }`.
- Audit: `order_resolve` dengan `entity_type = order`, `metadata = { resolution, reason }`. Resolve paralel hanya satu yang sukses.

### GET /admin/audit-logs

Query opsional: `actor` (UUID user atau email user, case-insensitive untuk email), `action` (nama aksi persis), `from`, `to` (ISO 8601 dengan offset, inklusif), `limit` (default 50, 1..200), `offset` (default 0). Nilai query tidak valid atau `from > to` -> `400 VALIDATION_ERROR`.

Response `200`: `{ "logs": [{ id, actor_user_id, actor_role, actor_email, action, entity_type, entity_id, metadata, created_at }], "total": n }` urut `created_at` turun (lalu `id` turun). `actor_email` dari tabel `users` bila ada. Aktor tidak dikenal -> daftar kosong.

Aksi penting yang dicatat: `admin_login`; `promotor_register`, `promotor_approve`, `promotor_reject`, `promotor_commission_update`, `promotor_payout_create`; `user_create`, `user_approve`, `user_reject`; `event_approve`, `event_reject`, `event_create`, `event_update`, `event_delete`, `event_submit`; `category_create`, `category_update`, `category_delete`; `event_staff_update`; `sale_window_create`, `sale_window_update`, `sale_window_delete`; `promo_create`, `promo_update`, `promo_delete`; `order_resolve`.

## Pembayaran mock

### POST /mock-pay/:orderId

Hanya aktif saat `PAYMENT_MODE=mock`; di mode `midtrans` (atau bila `orderId` tidak dikenal/bukan UUID) → `404 NOT_FOUND`. Tanpa auth, rate limit default. Menandai order lunas lewat alur yang sama dengan webhook (idempoten; tiket + email terbit) dan response `200`: `{ "access_token": "<token order>" }`.

Dipakai halaman `/mock-pay/:orderId` untuk demo lokal dan load test; jangan diekspos di deployment produksi.

## Webhook pembayaran

### POST /webhooks/midtrans

Request: notifikasi Midtrans (JSON). Field yang dipakai: `order_id` (= `orders.id`), `status_code`, `gross_amount` (string desimal, mis. `"200000.00"`), `signature_key`, `transaction_status`, `fraud_status`.

Verifikasi:
1. `signature_key == SHA512_hex(order_id + status_code + gross_amount + MIDTRANS_SIGNATURE_KEY)`. `gross_amount` memakai string persis dari body. Salah → `403 INVALID_SIGNATURE`, status tidak berubah.
2. `order_id` dikenal dan `gross_amount` (dibulatkan/dibandingkan sebagai integer rupiah) == `orders.total`. Tidak cocok → `400 AMOUNT_MISMATCH`, status tidak berubah.
3. Lunas = `transaction_status = settlement`, atau `capture` dengan `fraud_status = accept`.
4. Selain status yang dikenal (mis. `deny`, `cancel`, `expire`) → order `pending → expired` (bersyarat) dan stok kembali sekali; yang sudah final diabaikan.
5. Idempoten: webhook sama dikirim berkali-kali tidak mengubah status/tiket lagi.

Response `200`: `{ "received": true }` untuk notifikasi dengan signature sah (termasuk order tidak dikenal, duplikat, atau status diabaikan) supaya Midtrans tidak retry. Error internal → `500` agar Midtrans retry.

Redirect browser setelah bayar bukan bukti lunas; status hanya berubah dari webhook.

## Tiket QR

- Satu order `paid` menerbitkan `qty` baris `tickets` dengan `id` UUID acak dan `seq` 1..qty, dalam transaksi yang sama dengan perubahan status ke `paid`. Unik `(order_id, seq)`.
- Payload QR: `base64url(utf8("<ticket_id>.<event_id>")) + "." + base64url(ed25519_sign(payload))`.
- `event_id` adalah event dari tiket (lewat order → category → event).
- Private key Ed25519 hanya di server (env), tidak pernah dikirim ke klien. Private key belum diset → API gagal start dengan pesan jelas.
- Verifikasi: decode, cek format UUID, verifikasi signature Ed25519 dengan public key server, lalu cocokkan tiket dan event di database.

## Scan pintu

### GET /scan/events

Auth: role `petugas` atau `admin`. Response `200`: `{ "events": [{ id, name, venue }] }`. Admin melihat semua event `approved` + `published`; petugas hanya event yang ditugaskan padanya lewat `event_staff`.

### POST /scan

Petugas yang tidak ditugaskan ke `event_id` → `403 FORBIDDEN` (admin selalu boleh).

Auth: role `petugas` atau `admin`. Tanpa token/token invalid → `401`; role lain → `403`. Input tidak valid → `400 VALIDATION_ERROR`.

Request: `{ "qr": "<string QR dari pembeli>", "event_id": "uuid", "gate": "GATE-1" }`

Langkah server (satu alur, tanpa panggilan layanan luar):
1. Verifikasi format dan signature QR. Gagal → `invalid`.
2. Cari tiket; pastikan event tiket == `event_id` yang dipilih petugas. Tidak cocok/tidak ada → `invalid`.
3. `UPDATE tickets SET used_at = now(), used_gate = :gate, used_by = :user WHERE id = :id AND used_at IS NULL`.
   - 1 baris berubah → `accepted`.
   - 0 baris → sudah dipakai → `used` dengan `used_at`, `used_gate` dari database.

Response selalu `200` untuk hasil scan yang valid diproses:

```json
{ "result": "accepted" }
```

```json
{ "result": "used", "used_at": "2026-12-31T12:01:00.000Z", "used_gate": "GATE-1" }
```

```json
{ "result": "invalid" }
```

- `invalid` tidak membedakan alasan (signature salah, QR asing, tiket event lain) di response.
- Dua scan paralel tiket sama → tepat satu `accepted`, sisanya `used`.
- Target waktu respons < 2 detik. Offline/timeout di sisi app ditampilkan "Tidak ada koneksi" dan tiket tidak diloloskan.
- `used_by` = user id petugas yang scan; `used_by` di-set `NULL` jika user dihapus.

## Daftar kode error

| HTTP | Code | Arti |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/parameter tidak valid |
| 400 | `AMOUNT_MISMATCH` | Nominal webhook ≠ total order |
| 400 | `INVALID_IMAGE` | File poster bukan PNG/JPEG/WebP valid |
| 400 | `INVALID_MAGIC_LINK` | Token magic link tidak valid/kedaluwarsa/sudah dipakai |
| 400 | `INVALID_STAFF` | User yang ditugaskan bukan petugas approved |
| 400 | `PROMO_INVALID` | Kode promo tidak valid/nonaktif/kedaluwarsa/salah event |
| 401 | `UNAUTHORIZED` | Token tidak ada/invalid/kedaluwarsa |
| 401 | `INVALID_CREDENTIALS` | Login gagal |
| 403 | `ACCOUNT_PENDING` | Promotor belum disetujui admin |
| 403 | `ACCOUNT_REJECTED` | Akun ditolak admin |
| 403 | `FORBIDDEN` | Role tidak sesuai |
| 403 | `INVALID_SIGNATURE` | Signature webhook salah |
| 404 | `NOT_FOUND` | Resource/token tidak ditemukan |
| 404 | `CATEGORY_NOT_FOUND` | Kategori order tidak ada |
| 409 | `EMAIL_TAKEN` | Email sudah terdaftar saat admin membuat akun |
| 409 | `CANNOT_MODIFY_SELF` | Admin mencoba menolak akunnya sendiri |
| 409 | `TICKET_SOLD_OUT` | Stok tidak cukup ("Tiket habis") |
| 409 | `QUOTA_BELOW_TAKEN` | Kuota baru < taken |
| 409 | `EVENT_HAS_ORDERS` | Hapus event yang sudah punya pesanan |
| 409 | `CATEGORY_HAS_ORDERS` | Hapus kategori yang sudah punya pesanan |
| 409 | `EVENT_LOCKED` | Promotor mengedit event yang sedang review/approved |
| 409 | `INVALID_EVENT_STATE` | Transisi status event tidak diizinkan |
| 409 | `SALE_WINDOW_CLOSED` | Kategori tidak sedang dijual pada tahap aktif |
| 409 | `NOT_ON_SALE` | Event sudah on sale / tidak punya jadwal mendatang saat daftar notifikasi |
| 409 | `PROMO_EXHAUSTED` | Kuota kode promo sudah habis |
| 409 | `PROMO_CODE_EXISTS` | Kode promo sudah dipakai promotor yang sama |
| 409 | `PROMO_HAS_ORDERS` | Hapus promo yang sudah punya pesanan |
| 409 | `INVALID_ORDER_STATE` | Order tidak sedang needs_review |
| 409 | `STOCK_UNAVAILABLE` | Stok tidak cukup saat resolve mark_paid |
| 409 | `INSUFFICIENT_BALANCE` | Nominal payout melebihi saldo promotor |
| 409 | `PROMO_UNAVAILABLE` | Kuota/masa berlaku promo tidak tersedia saat resolve mark_paid |
| 413 | `PAYLOAD_TOO_LARGE` | File upload melebihi 2 MB |
| 502 | `STORAGE_UNAVAILABLE` | Upload poster ke object storage (R2) gagal |
| 429 | `RATE_LIMITED` | Lewat batas rate limit |
| 502 | `PAYMENT_PROVIDER_ERROR` | Gagal membuat URL bayar di gateway |

## Di luar scope saat ini

Dashboard penjualan real-time (R10 masih agregasi saat halaman dimuat), refund otomatis gateway, transfer tiket, reset password, scan offline, waiting room, denah kursi, deploy publik.
