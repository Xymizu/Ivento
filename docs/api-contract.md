# Kontrak API

Status: draft, sumber rincian endpoint. Ringkasan ada di `docs/architecture.md`; aturan kerja di `AGENTS.md`. Requirement: `PRD.md` dan `docs/specs/`.

## Konvensi umum

- Base URL: `/` (same origin web; scanner memanggil URL yang sama).
- Body request/response: JSON (`Content-Type: application/json`), kecuali disebut lain.
- Waktu: ISO 8601 UTC (`2026-12-26T10:00:00.000Z`).
- Uang: integer rupiah (tanpa desimal).
- ID: UUID string.
- Auth: header `Authorization: Bearer <jwt>`. JWT berisi `sub` (user id) dan `role` (`admin` / `petugas`), ada `exp`. Token hilang/kedaluwarsa/tidak valid → `401`.
- Validasi input memakai Zod; input tidak valid → `400` tanpa efek samping.
- Harga dan total selalu dihitung server; nilai uang dari client diabaikan/ditolak.
- Endpoint publik (`/auth/login`, `/events*`, `/orders*`, `/webhooks/*`) memakai rate limit; lewat batas → `429`.

### Format error

```json
{ "error": { "code": "KODE_MESIN", "message": "Pesan untuk manusia" } }
```

`message` boleh ditampilkan ke pengguna; `code` untuk logika klien/tes.

## Hak akses

| Endpoint | Publik | petugas | admin |
|---|---|---|---|
| `POST /auth/login` | ya | - | - |
| `GET /events`, `GET /events/:id` | ya | ya | ya |
| `POST /orders`, `GET /orders/:access_token` | ya | ya | ya |
| `POST /webhooks/midtrans` | ya (verifikasi signature) | - | - |
| `/admin/*` | 401 | 403 | ya |
| `POST /scan` | 401 | ya | ya |

## Auth

### POST /auth/login

Request: `{ "email": "admin@demo.test", "password": "..." }`

Response `200`: `{ "token": "<jwt>" }`

Error: `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS` (email tidak ada atau password salah, pesan sama untuk keduanya).

Akun admin dan petugas hanya dibuat lewat seed. Tidak ada registrasi publik, reset password, atau refresh token.

## Events (publik)

Event yang tampil hanya yang `published = true`. Sisa stok = `quota - taken`.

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

Daftar kosong = `{ "events": [] }` (UI menampilkan "Belum ada event"). Event yang belum published tidak ikut.

### GET /events/:id

Response `200`: satu objek event dengan bentuk yang sama seperti item di atas.

Error: `404 NOT_FOUND` (tidak ada atau belum published).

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
  "categories": [
    { "id": "uuid", "event_id": "uuid", "name": "Reguler", "price": 100000, "quota": 100, "taken": 0 }
  ]
}
```

### GET /admin/events

Response `200`: `{ "events": [objek admin event, termasuk yang belum published] }`.

### POST /admin/events

Request: `{ "name": "...", "venue": "...", "starts_at": "ISO 8601", "poster_url": "...?" , "published": false? }`

Response `201`: objek admin event (`categories: []`).

### PATCH /admin/events/:id

Request: sebagian field `name`, `venue`, `starts_at`, `poster_url`, `published`. Untuk menyembunyikan event: `{ "published": false }`.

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

## Orders (publik)

Status order: `pending`, `paid`, `expired`, `needs_review`. `access_token` adalah token acak (>= 128 bit) dan tidak bisa ditebak; salah token → `404`.

### POST /orders

Request:

```json
{ "category_id": "uuid", "qty": 2, "buyer_name": "Budi", "buyer_email": "budi@example.com" }
```

Aturan:
- `qty` integer 1..4.
- Harga diambil dari database; `total = price * qty`.
- Dalam satu transaksi database:
  `UPDATE categories SET taken = taken + :qty WHERE id = :id AND taken + :qty <= quota`
  lalu buat order `status = pending`, `expires_at = now() + interval '10 minutes'`.
  Jika update mengenai 0 baris → `409 TICKET_SOLD_OUT` dengan pesan "Tiket habis".
- URL bayar (Midtrans Snap sandbox, masa bayar 10 menit) dibuat **setelah** transaksi selesai. Jika gagal → order diubah `pending → expired` dan stok dikembalikan (bersyarat), lalu `502 PAYMENT_PROVIDER_ERROR`.

Response `201`:

```json
{ "access_token": "opaque-token", "payment_url": "https://app.sandbox.midtrans.com/snap/...", "expires_at": "2026-12-26T10:10:00.000Z" }
```

Error: `400 VALIDATION_ERROR`; `404 CATEGORY_NOT_FOUND`; `409 TICKET_SOLD_OUT`; `502 PAYMENT_PROVIDER_ERROR`; `429 RATE_LIMITED`.

### GET /orders/:access_token

Response `200`:

```json
{
  "status": "paid",
  "qty": 2,
  "total": 200000,
  "expires_at": "2026-12-26T10:10:00.000Z",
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
| `paid`, `needs_review` | - | final |

Semua perubahan status memakai `UPDATE ... WHERE id = :id AND status = :status_sebelumnya` (bersyarat). Pengembalian stok saat expired juga bersyarat dan hanya terjadi sekali.

## Webhook pembayaran

### POST /webhooks/midtrans

Request: notifikasi Midtrans (JSON). Field yang dipakai: `order_id` (= `orders.id`), `status_code`, `gross_amount` (string desimal, mis. `"200000.00"`), `signature_key`, `transaction_status`, `fraud_status`.

Verifikasi:
1. `signature_key == SHA512_hex(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)`. Salah → `403 INVALID_SIGNATURE`, status tidak berubah.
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

### POST /scan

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
| 401 | `UNAUTHORIZED` | Token tidak ada/invalid/kedaluwarsa |
| 401 | `INVALID_CREDENTIALS` | Login gagal |
| 403 | `FORBIDDEN` | Role tidak sesuai |
| 403 | `INVALID_SIGNATURE` | Signature webhook salah |
| 404 | `NOT_FOUND` | Resource/token tidak ditemukan |
| 404 | `CATEGORY_NOT_FOUND` | Kategori order tidak ada |
| 409 | `TICKET_SOLD_OUT` | Stok tidak cukup ("Tiket habis") |
| 409 | `QUOTA_BELOW_TAKEN` | Kuota baru < taken |
| 409 | `EVENT_HAS_ORDERS` | Hapus event yang sudah punya pesanan |
| 409 | `CATEGORY_HAS_ORDERS` | Hapus kategori yang sudah punya pesanan |
| 429 | `RATE_LIMITED` | Lewat batas rate limit |
| 502 | `PAYMENT_PROVIDER_ERROR` | Gagal membuat URL bayar di gateway |

## Di luar V1

Dashboard penjualan real-time (R10, rilis berikutnya), email e-tiket, refund, transfer tiket, registrasi/reset password, scan offline, waiting room, denah kursi.
