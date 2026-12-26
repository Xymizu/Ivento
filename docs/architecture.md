# Architecture: Sistem Tiket Konser

Status: usulan, setujui dulu sebelum scaffold.

## Stack
| Bagian | Pilihan | Alasan |
|---|---|---|
| Frontend | React + Vite + TypeScript | SPA cukup untuk V1 |
| Backend/API | Node.js + Express + TypeScript, validasi Zod | Sederhana |
| Database | PostgreSQL + Prisma **(sulit dibalik)** | Transaksi dan update bersyarat |
| Auth | JWT untuk admin dan petugas; pembeli tanpa akun | Lebih sedikit friksi |
| Scanner | Flutter + mobile_scanner | Android dulu |
| Pembayaran | Midtrans Snap sandbox, di balik adapter (ada mode mock) | Load test tidak membebani Midtrans |
| Hosting/deploy | 1 VPS, Docker Compose, Caddy (HTTPS) | Cukup untuk 500 pengunjung, dibuktikan dengan k6 |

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
| users | id, email, password_hash, role (admin/petugas) | email unik |
| events | id, name, venue, starts_at, poster_url, published | |
| categories | id, event_id, name, price, quota, taken | taken = ditahan + terjual; CHECK 0 <= taken <= quota |
| orders | id, category_id, qty, total, buyer_name, buyer_email, status, access_token, expires_at, paid_at | status: pending/paid/expired/needs_review; index (status, expires_at) |
| tickets | id (UUID acak), order_id, seq, used_at, used_gate, used_by | unik (order_id, seq) |

Aturan data:
- Tahan stok: `UPDATE categories SET taken = taken + :qty WHERE id = :id AND taken + :qty <= quota`
- Masuk: `UPDATE tickets SET used_at = now(), used_gate = :gate, used_by = :user WHERE id = :id AND used_at IS NULL`
- Perubahan status order selalu bersyarat pada status sebelumnya.
- Harga disimpan sebagai integer rupiah.

## Kontrak API
Detail lengkap: `docs/api-contract.md` (konvensi, auth, request/response, error, transisi status order, format QR).

Ringkasan endpoint:
| Endpoint | Auth | Fungsi |
|---|---|---|
| POST /auth/login | publik | token JWT admin/petugas |
| GET /events, /events/:id | publik | event published + sisa stok |
| /admin/events, /admin/categories (GET/POST/PATCH/DELETE) | admin | kelola event dan kategori |
| POST /orders | publik | tahan stok, buat order pending, URL bayar |
| GET /orders/:access_token | publik | status order + QR (hanya jika lunas) |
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

## Verifikasi & deploy
- Verifikasi: lihat `AGENTS.md`
- Deploy: `git pull`, `docker compose build`, migrasi (setelah disetujui), `docker compose up -d`
- Rollback: checkout tag sebelumnya lalu build ulang; migrasi dibuat kompatibel mundur
- Backup: `pg_dump` harian
