# Architecture: Sistem Tiket Konser

Status: usulan, setujui dulu sebelum scaffold.

## Stack
| Bagian | Pilihan | Alasan |
|---|---|---|
| Frontend | React + Vite + TypeScript | SPA cukup untuk V1 |
| Backend/API | Node.js + Express + TypeScript, validasi Zod | Sederhana |
| Database | PostgreSQL + Prisma **(sulit dibalik)** | Transaksi dan update bersyarat |
| Auth | Better Auth: session cookie httpOnly untuk web (admin, petugas, promotor approved, pembeli via magic link) + bearer token untuk scanner; guest checkout tetap ada | Satu mekanisme session, bisa dicabut |
| Scanner | Flutter + mobile_scanner | Android dulu |
| Pembayaran | Midtrans Snap sandbox, di balik adapter (ada mode mock) | Load test tidak membebani Midtrans |
| Hosting/deploy | 1 VPS, Caddy (HTTPS) | Cukup untuk 500 pengunjung, dibuktikan dengan k6 |

Belum dipakai di V1: Redis, queue, microservices.

## Struktur folder
```text
apps/api/       REST API, job kedaluwarsa, migrasi Prisma
apps/web/       halaman pembeli dan dashboard admin
apps/scanner/   aplikasi Flutter petugas
load-test/      skrip k6
docs/           arsitektur dan spec
```

## Skema data
| Tabel | Field kunci | Catatan |
|---|---|---|
| users | id, email, password_hash nullable, role (admin/petugas/promotor/buyer), name, organization, status (pending/approved/rejected), rejection_reason, email_verified, created_at, updated_at | email unik; semua akun termasuk pembeli ada di sini |
| accounts | id, account_id, provider_id, user_id, password, ... | kredensial Better Auth (provider `credential`, hash bcrypt) |
| sessions | id, token, user_id, expires_at, ip_address, user_agent, ... | session Better Auth; logout menghapus baris |
| verifications | id, identifier, value, expires_at, ... | token magic link Better Auth (sekali pakai, 15 menit) |
| buyers, magic_link_tokens | tabel lama | dipertahankan untuk data asli, tidak dipakai kode baru |
| email_outbox | id, to, subject, body, html, template, order_id unik, status, attempts, error, created_at, sent_at | outbox dev untuk magic link/e-tiket; satu email e-tiket per order |
| audit_logs | id, actor_user_id, actor_role, action, entity_type, entity_id, metadata, created_at | hanya insert |
| events | id, name, venue, starts_at, poster_url, published, promoter_id, status (draft/pending_review/approved/rejected), published_at, rejection_reason, description, city, category_label, venue_address, map_url, lineup, schedule, faq | promoter_id nullable untuk event lama; index (city, starts_at), (category_label) |
| event_staff | id, event_id, user_id, created_at | unik (event_id, user_id); petugas hanya scan event yang ditugaskan |
| media_assets | id, path, mime, size, uploaded_by, created_at | metadata poster yang disimpan di disk lokal |
| categories | id, event_id, name, price, quota, taken | taken = ditahan + terjual; CHECK 0 <= taken <= quota |
| sale_windows | id, category_id, name, starts_at, ends_at, price | tahap penjualan; tidak boleh tumpang tindih per kategori |
| promo_codes | id, promoter_id, event_id nullable, code, discount_type (percent/fixed), value, max_uses, used_count, starts_at, expires_at, active | unik (promoter_id, code); kode uppercase |
| orders | id, category_id, qty, unit_price, discount, promo_code_id, sale_window_id, buyer_id nullable, total, buyer_name, buyer_email, status, access_token, expires_at, paid_at | status: pending/paid/expired/needs_review; index (status, expires_at), (category_id, status, paid_at), (status, paid_at); harga/diskon disimpan saat checkout; buyer_id diisi lewat klaim email terverifikasi/checkout login |
| tickets | id (UUID acak), order_id, seq, used_at, used_gate, used_by | unik (order_id, seq) |

Aturan data:
- Tahan stok: `UPDATE categories SET taken = taken + :qty WHERE id = :id AND taken + :qty <= quota`
- Masuk: `UPDATE tickets SET used_at = now(), used_gate = :gate, used_by = :user WHERE id = :id AND used_at IS NULL`
- Perubahan status order selalu bersyarat pada status sebelumnya.
- Order `needs_review` tidak memegang stok/kuota; `mark_paid` menahan ulang secara bersyarat, `cancel` hanya mengubah status ke `expired`.
- Harga disimpan sebagai integer rupiah.

## Kontrak API
Detail lengkap: `docs/api-contract.md` (konvensi, auth, request/response, error, transisi status order, format QR).

Ringkasan endpoint:
| Endpoint | Auth | Fungsi |
|---|---|---|
| POST /auth/login, /auth/logout, /auth/register/promotor, /auth/magic-link/* | publik | session Better Auth (cookie httpOnly + bearer token) untuk admin/petugas/promotor approved/pembeli |
| GET /events?q=&city=&category=&date_from=&date_to=, /events/:id | publik | event approved + published + sisa stok, filter, detail lengkap + `server_time` |
| /admin/events, /admin/categories (GET/POST/PATCH/DELETE) | admin | kelola event/kategori, approval event, staff |
| /promotor/events, /promotor/upload/poster, /promotor/petugas | promotor | event miliknya, upload poster, staff event |
| /promotor/categories/:id/sale-windows, /promotor/sale-windows/:id | promotor | CRUD jadwal penjualan per kategori event miliknya |
| /promotor/promos, /promotor/promos/:id | promotor | CRUD kode promo miliknya |
| /promotor/dashboard, /promotor/events/:id/participants.csv | promotor | ringkasan penjualan/check-in & CSV peserta event miliknya |
| /admin/needs-review, /admin/orders/:id/resolve | admin | daftar order needs_review & resolusi mark_paid/cancel dengan alasan |
| /admin/audit-logs | admin | baca audit log dengan filter aktor/aksi/tanggal & paginasi |
| GET /scan/events | petugas/admin | daftar event sesuai penugasan untuk scanner |
| POST /orders | publik | validasi tahap + promo, tahan stok & kuota promo, buat order pending, URL bayar (opsional token pembeli untuk mengaitkan buyer_id) |
| GET /buyer/orders | buyer | daftar order paid milik pembeli yang login + QR |
| GET /orders/:access_token | publik | status order + `server_time` + QR (hanya jika lunas) |
| POST /webhooks/midtrans | signature | verifikasi pembayaran, terbitkan tiket |
| POST /scan | petugas/admin | verifikasi QR + tandai masuk |

Format QR: `base64url(ticket_id.event_id).base64url(tanda tangan Ed25519)`

## Keputusan penting
| Tanggal | Keputusan | Ditolak | Alasan |
|---|---|---|---|
| 2026-12-26 | Kolom `taken` + update bersyarat | Hitung baris lalu insert | Rawan oversold |
| 2026-12-26 | Job kedaluwarsa di proses API tiap 30 detik | Redis/queue | Belum dibutuhkan; 1 instance |
| 2026-12-26 | Scan online saja | Offline | Butuh aturan sinkronisasi |
| 2026-12-26 | Paksa sesi DB UTC di adapter Prisma (`-c timezone=UTC`) | Mengandalkan timezone server DB | Tanpa ini `timestamptz` bergeser dan order langsung kedaluwarsa |
| 2026-12-26 | `HOST` default `0.0.0.0` | Hanya IPv6 loopback | k6/klien IPv4 harus bisa menjangkau API |
| 2026-12-27 | Kuota promo dipesan saat checkout, dikembalikan saat expired, diambil ulang saat bayar terlambat (gagal ? `needs_review`) | Kuota tidak dikembalikan / tanpa cek ulang | Pembeli tidak rugi saat batal bayar dan `max_uses` tetap tidak terlampaui |

## Verifikasi & deploy
- Verifikasi: lihat `AGENTS.md`
- Deploy: `git pull`, build, migrasi (setelah disetujui), restart proses API dan web
- Rollback: checkout tag sebelumnya lalu build ulang; migrasi dibuat kompatibel mundur
- Backup: `pg_dump` harian
