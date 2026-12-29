# Architecture: Sistem Tiket Konser

Status: aktif, dipakai. Terakhir diperbarui 2026-12-28.

## Stack
| Bagian | Pilihan | Alasan |
|---|---|---|
| Frontend | React + Vite + TypeScript | SPA cukup untuk V1 |
| Backend/API | Node.js + Express + TypeScript, validasi Zod | Sederhana |
| Database | PostgreSQL + Prisma **(sulit dibalik)** | Transaksi dan update bersyarat |
| Auth | Better Auth: session cookie httpOnly untuk web (admin, petugas, promotor approved, pembeli via magic link) + bearer token untuk scanner; guest checkout tetap ada | Satu mekanisme session, bisa dicabut |
| Scanner | Flutter + mobile_scanner | Android dulu |
| Pembayaran | Midtrans Snap sandbox, di balik adapter (ada mode mock) | Load test tidak membebani Midtrans |
| Web UI | React SPA dwibahasa ID/EN (`localStorage`), skeleton loading, error boundary 404/500 | Satu bundle untuk demo, tanpa SSR |
| Operasional API | Header keamanan, `X-Request-Id`, log JSON, `/healthz` + `/readyz`, graceful shutdown, batas body 256 KB & pool/query DB | Siap dijalankan di belakang reverse proxy |
| CI | GitHub Actions (PostgreSQL 18 + API/web + Flutter) | Menjaga verifikasi tetap hijau |
| Hosting/deploy | 1 VPS, Caddy (HTTPS) | Cukup untuk 500 pengunjung, dibuktikan dengan k6 |

Belum dipakai: Redis, queue, microservices, tracing/metrics eksternal, provider email produksi.

## Struktur folder
```text
apps/api/       REST API, job kedaluwarsa/email/pengingat, migrasi Prisma
apps/web/       halaman publik/pembeli, dashboard promotor, dashboard admin, i18n ID/EN
apps/scanner/   aplikasi Flutter petugas
load-test/      skrip k6
docs/           arsitektur, kontrak API, spec fitur
.github/        workflow CI (api+web, scanner)
```

## Skema data
| Tabel | Field kunci | Catatan |
|---|---|---|
| users | id, email, password_hash nullable, role (admin/petugas/promotor/buyer), name, organization, contact_wa, commission_bps, status (pending/approved/rejected), rejection_reason, email_verified, created_at, updated_at | email unik; semua akun termasuk pembeli ada di sini; admin bisa membuat/menyetujui/menolak akun non-pembeli dari dashboard; `contact_wa` nomor CS promotor (`62...`); `commission_bps` default 1000 (10%) |
| accounts | id, account_id, provider_id, user_id, password, ... | kredensial Better Auth (provider `credential`, hash bcrypt) |
| sessions | id, token, user_id, expires_at, ip_address, user_agent, ... | session Better Auth; logout menghapus baris |
| verifications | id, identifier, value, expires_at, ... | token magic link Better Auth (sekali pakai, 15 menit) |
| buyers, magic_link_tokens | tabel lama | dipertahankan untuk data asli, tidak dipakai kode baru |
| email_outbox | id, to, subject, body, html, template, order_id unik, status, attempts, error, created_at, sent_at | outbox dev untuk magic link, e-tiket, dan pengingat penjualan; satu email e-tiket per order |
| audit_logs | id, actor_user_id, actor_role, action, entity_type, entity_id, metadata, created_at | hanya insert |
| events | id, name, venue, starts_at, poster_url, published, featured, promoter_id, status (draft/pending_review/approved/rejected), published_at, rejection_reason, description, city, category_label, venue_address, map_url, lineup, schedule, faq | promoter_id nullable untuk event lama; `featured` untuk urutan publik (featured dulu, lalu starts_at terdekat); index (city, starts_at), (category_label) |
| event_staff | id, event_id, user_id, created_at | unik (event_id, user_id); petugas hanya scan event yang ditugaskan |
| media_assets | id, path, mime, size, uploaded_by, created_at | metadata poster; `path` berisi URL `/uploads/...` (disk lokal) atau URL publik R2 |
| categories | id, event_id, name, price, quota, taken | taken = ditahan + terjual; CHECK 0 <= taken <= quota |
| sale_windows | id, category_id, name, starts_at, ends_at, price | tahap penjualan; tidak boleh tumpang tindih per kategori |
| promo_codes | id, promoter_id, event_id nullable, code, discount_type (percent/fixed), value, max_uses, used_count, starts_at, expires_at, active | unik (promoter_id, code); kode uppercase |
| orders | id, category_id, qty, unit_price, discount, promo_code_id, sale_window_id, buyer_id nullable, total, platform_fee, promoter_net, buyer_name, buyer_email, status, access_token, expires_at, paid_at | status: pending/paid/expired/needs_review; index (status, expires_at), (category_id, status, paid_at), (status, paid_at); harga/diskon disimpan saat checkout; `platform_fee` & `promoter_net` di-snapshot saat order paid; buyer_id diisi lewat klaim email terverifikasi/checkout login |
| promoter_payouts | id, promoter_id, amount, note, created_by_id, created_at | pencairan manual admin; total payout tidak boleh melebihi total `promoter_net` |
| event_notifications | id, event_id, email, created_at, notified_at | unik (event_id, email); job pengingat menandai `notified_at` setelah email terkirim |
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
| POST /auth/login, /auth/logout, /auth/register/promotor, /auth/magic-link/*, GET /auth/me | publik/session | session Better Auth (cookie httpOnly + bearer token) untuk admin/petugas/promotor approved/pembeli |
| GET /events?q=&city=&category=&date_from=&date_to=&page=&limit=, /events/:id | publik | event approved + published + sisa stok, urut `featured` lalu `starts_at`, paginasi + total, detail lengkap + `server_time` + `contact_whatsapp` |
| POST /events/:id/notification | publik | daftar email pengingat saat jadwal penjualan event mulai (idempotent) |
| /admin/events, /admin/categories (GET/POST/PATCH/DELETE), /admin/upload/poster | admin | kelola event/kategori, upload poster, approval event, staff |
| /promotor/events, /promotor/upload/poster, /promotor/petugas | promotor | event miliknya, upload poster, staff event |
| /promotor/categories/:id/sale-windows, /promotor/sale-windows/:id | promotor | CRUD jadwal penjualan per kategori event miliknya |
| /promotor/promos, /promotor/promos/:id | promotor | CRUD kode promo miliknya |
| /promotor/dashboard, /promotor/events/:id/participants.csv | promotor | ringkasan penjualan/check-in & CSV peserta event miliknya |
| /admin/needs-review, /admin/orders/:id/resolve | admin | daftar order needs_review & resolusi mark_paid/cancel dengan alasan |
| /admin/audit-logs | admin | baca audit log dengan filter aktor/aksi/tanggal & paginasi |
| /admin/promoters, /admin/promoters/:id/commission, /admin/promoters/:id/payouts | admin | daftar promotor + ringkasan keuangan, ubah komisi, catat & lihat riwayat payout |
| /admin/users, /admin/users/:id/approve, /admin/users/:id/reject | admin | daftar akun non-pembeli, buat akun admin/petugas/promotor, approve/reject dengan alasan (audit `user_*`) |
| /promotor/dashboard | promotor | ringkasan penjualan/check-in, komisi, pendapatan bersih, saldo & payout |
| GET /scan/events | petugas/admin | daftar event sesuai penugasan untuk scanner |
| POST /orders | publik | validasi tahap + promo, tahan stok & kuota promo, buat order pending, URL bayar (opsional token pembeli untuk mengaitkan buyer_id) |
| GET /buyer/orders | buyer | daftar order paid milik pembeli yang login + QR |
| GET /orders/:access_token | publik | status order + `server_time` + QR (hanya jika lunas) |
| POST /webhooks/midtrans | signature | verifikasi pembayaran, terbitkan tiket |
| POST /mock-pay/:orderId | publik (hanya `PAYMENT_MODE=mock`) | tandai order lunas untuk demo lokal/load test |
| GET /healthz, GET /readyz | publik | liveness dan readiness (cek koneksi DB); `503` bila DB tidak siap |
| GET /uploads/:file | publik | sajikan poster upload lokal (tanpa daftar direktori/dotfile) |
| POST /scan | petugas/admin | verifikasi QR + tandai masuk |

Format QR: `base64url(ticket_id.event_id).base64url(tanda tangan Ed25519)`

## Operasional & UI web
- **Keamanan HTTP**: setiap respons API membawa `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Resource-Policy: same-site`, dan `X-Request-Id` (header klien dipakai bila cocok `[\\w.-]{1,64}`, selain itu UUID baru).
- **Logging**: request log JSON (`requestId`, `method`, `path` tanpa token, `status`, `durationMs`) kecuali `/healthz`/`/readyz`; error log JSON menyertakan `requestId`, `message`, `stack`. Transport tidak menyimpan body/secret.
- **Batas & shutdown**: body JSON maks 256 KB; `TRUST_PROXY` untuk reverse proxy; pool pg dibatasi `DB_POOL_MAX` dan timeout `DB_POOL_*`; `SIGTERM`/`SIGINT` menutup HTTP + Prisma dengan batas paksa 10 detik. Job berjalan di proses API dengan interval `EXPIRY_JOB_INTERVAL_MS` (default 30 dtk).
- **Lokalisasi**: web punya kamus ID/EN (`i18n.tsx`) dan menyimpan pilihan di `localStorage` (`ivento-lang`); API memakai `Accept-Language: en*` untuk menerjemahkan `message` error tanpa mengubah `code`.
- **Status UI**: skeleton untuk daftar/detail/statistik, halaman 404 untuk route/event tidak dikenal, ErrorBoundary 500 untuk error render; navigasi mobile, footer, dan tautan dashboard mengikuti peran dari `/auth/me`.
- **CI**: `.github/workflows/ci.yml` menyediakan job `api-web` (PostgreSQL 18, generate, migrate, lint, typecheck, test, build) dan `scanner` (`flutter pub get`, analyze, test).

## Keputusan penting
| Tanggal | Keputusan | Ditolak | Alasan |
|---|---|---|---|
| 2026-12-26 | Kolom `taken` + update bersyarat | Hitung baris lalu insert | Rawan oversold |
| 2026-12-26 | Job kedaluwarsa di proses API tiap 30 detik | Redis/queue | Belum dibutuhkan; 1 instance |
| 2026-12-26 | Scan online saja | Offline | Butuh aturan sinkronisasi |
| 2026-12-26 | Paksa sesi DB UTC di adapter Prisma (`-c timezone=UTC`) | Mengandalkan timezone server DB | Tanpa ini `timestamptz` bergeser dan order langsung kedaluwarsa |
| 2026-12-26 | `HOST` default `0.0.0.0` | Hanya IPv6 loopback | k6/klien IPv4 harus bisa menjangkau API |
| 2026-12-27 | Kuota promo dipesan saat checkout, dikembalikan saat expired, diambil ulang saat bayar terlambat (gagal ? `needs_review`) | Kuota tidak dikembalikan / tanpa cek ulang | Pembeli tidak rugi saat batal bayar dan `max_uses` tetap tidak terlampaui |
| 2026-12-28 | Better Auth dengan session DB + cookie httpOnly di web, bearer token untuk scanner | JWT buatan sendiri / token di `localStorage` | Session bisa dicabut saat logout/reject, cookie tidak terbaca JavaScript |
| 2026-12-28 | Event unggulan memakai flag `events.featured`, urutan publik `featured DESC, starts_at ASC` | Skor popularitas/peringkat terpisah | Cukup satu flag admin; tidak perlu tabel ranking |
| 2026-12-28 | Komisi di-snapshot di order saat `paid` (`platform_fee`, `promoter_net`); payout dicatat manual oleh admin | Hitung komisi saat baca / disbursement otomatis | Order lama tidak berubah saat tarif diubah; saldo tidak overdraw (update bersyarat/transaksi) |
| 2026-12-28 | Email pakai `email_outbox` dev + retry; upload poster ke disk lokal | Provider email/object storage eksternal | Cukup untuk demo, tidak menambah dependensi layanan luar |
| 2026-12-29 | Upload poster lewat adapter: `STORAGE_DRIVER=local` (default) atau `r2` (Cloudflare R2, disajikan lewat `GET /media/posters/:file` dari API) | Presigned URL / upload langsung dari browser | Satu adapter, dev/test tetap tanpa layanan luar, `r2.dev` tidak dipakai karena diblokir ISP |
| 2026-12-28 | Notifikasi penjualan unik per (event, email), job menandai `notified_at` | Kirim berulang tiap job | Idempotent; kegagalan kirim mengembalikan `notified_at` ke null untuk dicoba lagi |
| 2026-12-28 | Admin kelola akun non-pembeli via `/admin/users` (buat/approve/reject, larang reject diri sendiri) | Tetap hanya seed admin/petugas | Operasional tidak butuh akses DB; setiap aksi masuk audit log |
| 2026-12-28 | Header keamanan + `X-Request-Id` + log JSON + health/readiness + graceful shutdown | Log teks polos tanpa request ID | Bisa ditelusuri di reverse proxy dan siap deploy |
| 2026-12-28 | Web i18n ID/EN di client (`localStorage`) + terjemahan pesan error API via `Accept-Language` | Routing URL per bahasa / library i18n | Cukup untuk demo tanpa menambah dependensi; kode error tetap stabil |

## Verifikasi & deploy
- Verifikasi lokal & CI: `npm run lint && npm run typecheck && npm test && npm run build`, `cd apps/scanner && flutter analyze && flutter test`
- Deploy: `git pull`, build, migrasi (setelah disetujui), restart proses API dan web
- Rollback: checkout tag sebelumnya lalu build ulang; migrasi dibuat kompatibel mundur
- Backup: `pg_dump` harian
- Belum ada di repo: konfigurasi Caddy/VPS/deploy (fase 9 ditunda)
