# Plan: Pengembangan V2 Ivento

Status: Fase 0-7 selesai; fase 8 (hardening/verifikasi) berjalan dan fase 9 (deploy) ditunda. Sumber scope: `PRD.md` requirement R11-R31. Aturan kerja: `AGENTS.md`.

Catatan implementasi (2026-12-28): selain fase 1-7, sudah dikerjakan perluasan di luar rencana awal: "Set notification" + email pengingat penjualan (`docs/specs/2026-12-28-13-notifikasi-penjualan.md`), kontak CS WhatsApp promotor (`14-kontak-cs-promotor.md`), komisi platform + pencairan manual + dashboard penghasilan (`15-komisi-pencairan.md`), migrasi auth ke Better Auth (`16-better-auth.md`), kelola akun admin/petugas/promotor (`17-kelola-akun-admin.md`), hardening API/UI + bahasa ID/EN + CI (`18-hardening-ui-observability.md`), serta event unggulan (`featured`) dan katalog `/events` berpaginasi. Fase 9 (deploy publik) belum dijalankan.

## Prinsip pengerjaan

- Satu fase = satu spec di `docs/specs/` (dibuat dari `_template.md`, disetujui dulu).
- Satu task/commit maksimal ~200 baris berubah; test-first untuk auth, migrasi, stok, pembayaran, tiket.
- Migrasi DB dan perubahan data asli: berhenti dan minta persetujuan sebelum dijalankan.
- Harga, total, diskon, dan stok tetap dihitung/diubah di server lewat update bersyarat.
- Layanan luar (email, storage, Midtrans) tidak dipanggil di dalam transaksi DB.
- Mulai dari fondasi yang dipakai banyak fitur, lalu irisan vertikal yang bisa dites.

## Keputusan yang perlu dijawab sebelum mulai

| # | Pertanyaan | Dibutuhkan di |
|---|---|---|
| 1 | Layanan email: provider nyata atau adapter outbox/log dulu untuk dev? | Fase 5 |
| 2 | Login pembeli: Google OAuth, magic link, atau keduanya? Magic link butuh email (poin 1). | Fase 1 |
| 3 | Upload poster: disk lokal + URL statis, atau object storage? | Fase 3 |
| 4 | Peta venue: embed OpenStreetMap/Google Maps atau cukup link + alamat? | Fase 4 |
| 5 | Aturan kode promo: per promotor, per event, per kategori? Batas pemakaian, masa berlaku, bisa digabung? | Fase 6 |
| 6 | Penyelesaian `needs_review`: tandai lunas manual (terbit tiket) atau tandai batal (stok dikembalikan)? Refund tetap di luar sistem. | Fase 7 |

## Urutan fase

| Fase | Fitur | Requirement |
|---|---|---|
| 0 | Bereskan dokumentasi & commit V1 | - |
| 1 | Auth pembeli opsional, peran promotor, approval admin, audit log dasar | R11, R16, R23, R25 |
| 2 | Profil promotor, event draft/publish, upload poster, petugas per event | R17, R22 |
| 3 | Halaman publik: cari/filter, detail lengkap, hitung mundur, share | R13, R14, R15 |
| 4 | Jadwal penjualan per kategori & kode promo | R18, R19 |
| 5 | E-tiket email & halaman "Tiket Saya" | R11, R12 |
| 6 | Dashboard penjualan promotor & export CSV | R20, R21 |
| 7 | Admin: approval penuh, `needs_review`, audit log lengkap | R23, R24, R25 |
| 8 | Hardening, verifikasi menyeluruh, dokumentasi | semua |
| 9 | Deploy publik (opsional, ditunda) | - |

---

## Fase 0: Bereskan V1

- Update `docs/api-contract.md` dan `README.md`: signature webhook memakai `MIDTRANS_SIGNATURE_KEY`; catat pembayaran sandbox dan scan APK sudah teruji.
- Review dan commit perubahan yang belum di-commit (hapus Docker, env signature key).
- Pastikan `npm run lint && npm run typecheck && npm test && npm run build` dan `cd apps/scanner && flutter analyze && flutter test` hijau.

## Fase 1: Fondasi akun, peran, approval, audit log

Spec: `docs/specs/YYYY-MM-DD-06-akun-peran-approval.md`.

Skema:
- `UserRole` tambah `promotor`; `User` tambah `name`, `status` (`pending`/`approved`/`rejected`), `createdAt`; password opsional bila login Google.
- `Buyer` (atau `User` dengan role `buyer`): id, email unik, nama, `googleId`, `createdAt`. Order guest tetap tanpa `buyerId`.
- `PromoterProfile`: userId unik, nama organisasi, kontak, status approval, alasan penolakan.
- `MagicLinkToken`: hash token, email, expiresAt, usedAt (sekali pakai, TTL pendek).
- `AuditLog`: id, actorUserId nullable, actorRole, action, entityType, entityId, metadata JSON, createdAt. Hanya insert.

API:
- `POST /auth/register/promotor`, `GET /auth/me`.
- `POST /auth/magic-link/request`, `POST /auth/magic-link/verify` (rate limit ketat, respons netral untuk email tidak terdaftar).
- Login Google (callback) bila dipilih.
- `GET /admin/promoters`, `POST /admin/promoters/:id/approve|reject`.

UI:
- Register promotor, halaman menunggu approval.
- Login pembeli opsional; checkout guest tidak berubah.
- Admin daftar promotor + tombol setujui/tolak.

Task kecil:
1. Migrasi skema akun/peran + seed/test migrasi.
2. Middleware role `promotor` + audit helper (dipanggil di luar transaksi berat).
3. Endpoint register promotor + approval admin (test: tidak bisa login/kelola sebelum approved).
4. Magic link/Google login pembeli (test: token sekali pakai, kedaluwarsa, email tidak bocor).
5. UI register/approval/login opsional.

Verifikasi: test API auth/role/approval; `POST /orders` tetap bisa tanpa login.

## Fase 2: Event milik promotor, draft/publish, upload poster, petugas per event

Spec: `docs/specs/YYYY-MM-DD-07-event-promotor.md`.

Skema:
- `Event` tambah `promoterId` (nullable untuk data V1), `status` (`draft`/`pending_review`/`approved`/`rejected`), `publishedAt`, `rejectionReason`; `published` tetap untuk kompatibilitas atau diganti view derived.
- `EventStaff`: eventId + userId unik, ditugaskan admin/promotor.
- `MediaAsset`/file lokal: path, mime, ukuran, uploadedBy (validasi tipe gambar & ukuran).

API:
- Promotor: `GET/POST/PATCH /promotor/events` (hanya event miliknya), `POST /promotor/events/:id/submit`, `POST /promotor/upload/poster`, `GET/PUT /promotor/events/:id/staff`.
- Admin: `GET /admin/events?status=pending_review`, `POST /admin/events/:id/approve|reject`.
- `POST /scan`: tolak petugas yang tidak ditugaskan ke event (admin tetap boleh).
- Event publik hanya `status=approved` (atau `published=true` untuk data V1).

UI:
- Dashboard promotor: daftar event, form event, upload poster, simpan draft, ajukan publish, status review.
- Admin: antrean approval event.
- Scanner: daftar event disaring sesuai penugasan petugas.

Risiko: otorisasi kepemilikan event (IDOR) — semua query promotor wajib filter `promoterId`; path upload tidak boleh bisa diakses sebagai executable.

## Fase 3: Halaman publik lengkap, pencarian, filter, hitung mundur, share

Spec: `docs/specs/YYYY-MM-DD-08-discovery-event.md`.

Skema:
- `Event` tambah `bannerUrl`, `description`, `lineup` (JSON/teks terstruktur), `schedule` (JSON), `venueAddress`, `mapUrl`/koordinat, `faq` (JSON), `city`, `categoryLabel` (atau relasi kategori event).
- Index: `events(city, starts_at)`, teks search sederhana (ILIKE) dulu; full-text menyusul bila perlu.

API:
- `GET /events?q=&city=&date_from=&date_to=&category=` (publik, hanya approved/published).
- `GET /events/:id` mengembalikan field detail baru + jadwal penjualan + `server_time` (untuk hitung mundur).

UI:
- Filter kota/tanggal/kategori + pencarian, empty state kombinasi kosong.
- Detail: banner, deskripsi, lineup, jadwal, peta/link venue, FAQ, tombol share (Web Share API + fallback salin link), meta OG.
- Hitung mundur penjualan & batas bayar memakai selisih waktu server (bukan jam klien).

## Fase 4: Jadwal penjualan per kategori & kode promo

Spec: `docs/specs/YYYY-MM-DD-09-jadwal-promo.md`.

Skema:
- `SaleWindow`: id, categoryId, name/tahap (`presale`/`reguler`), startsAt, endsAt, price (harga per tahap), urutan.
- `PromoCode`: id, promoterId, eventId nullable, code unik per promotor, discountType (`percent`/`fixed`), value, maxUses, usedCount, startsAt, expiresAt, active.
- `Order` tambah `promoCodeId` nullable, `discount` (integer), `saleWindowId` nullable; simpan harga satuan saat checkout agar tidak berubah.

Aturan:
- Checkout memilih jadwal aktif berdasarkan `now()` server; di luar jadwal → `409`.
- Promo divalidasi dan pemakaian dinaikkan lewat update bersyarat (`used_count < max_uses`) di transaksi yang sama dengan tahan stok; total = harga tahap × qty − diskon (minimal 0).
- Webhook nominal dicocokkan dengan `order.total` yang sudah terdiskon.

Task:
1. Migrasi + seed jadwal untuk data V1 agar tetap bisa dibeli.
2. Endpoint CRUD jadwal & promo milik promotor.
3. Integrasi checkout + test promo habis/kedaluwarsa/salah, dan dua checkout bersamaan untuk promo terbatas.
4. UI form jadwal & promo di dashboard promotor; input kode promo di checkout.

## Fase 5: E-tiket email & "Tiket Saya"

Spec: `docs/specs/YYYY-MM-DD-10-email-tiket.md`.

Skema:
- `EmailOutbox`: id, to, subject, body/html, template, status (`queued`/`sent`/`failed`), attempts, error, createdAt, sentAt.
- `Order` tambah `buyerUserId` nullable (guest tetap null); klaim tiket guest ke akun berdasarkan email terverifikasi dengan aturan yang jelas.

Aturan:
- Saat order `paid` (termasuk pembayaran terlambat), buat record email di transaksi DB; pengiriman dilakukan worker/job di luar transaksi, retry terbatas; gagal kirim tidak membatalkan tiket.
- QR di email memakai token yang sama dengan halaman tiket (tetap ditandatangani Ed25519).
- "Tiket Saya": hanya tiket milik pembeli yang login; butuh email terverifikasi; guest tidak bisa melihat berdasarkan email saja.

UI:
- Halaman "Tiket Saya" (daftar order paid + QR).
- Tampilan status kirim email di halaman order (tanpa membocorkan data).

Task:
1. Adapter email (dev: outbox/log; prod: provider) + worker retry.
2. Hook setelah settle order (di luar transaksi pembayaran) + test idempoten (satu order paid → satu email).
3. Endpoint & halaman "Tiket Saya" + test otorisasi antar pembeli.
4. Template email + QR.

## Fase 6: Dashboard promotor & export CSV

Spec: `docs/specs/YYYY-MM-DD-11-dashboard-promotor.md`.

API:
- `GET /promotor/dashboard?event_id=` → total tiket terjual, pendapatan (paid), jumlah check-in, pendapatan per hari (agregasi SQL).
- `GET /promotor/events/:id/participants.csv` → daftar peserta + status check-in, hanya event milik promotor; escaping formula CSV (`=`, `+`, `-`, `@`) untuk mencegah CSV injection.

UI:
- Ringkasan angka + grafik harian sederhana (tanpa library berat bila cukup), filter per event.
- Tombol unduh CSV.

Performance: agregasi pakai index `orders(category_id/status, paid_at)` dan `tickets(used_at)`; uji dengan data seed cukup besar.

## Fase 7: Admin approval penuh, `needs_review`, audit log lengkap

Spec: `docs/specs/YYYY-MM-DD-12-admin-operasional.md`.

API/UI:
- `GET /admin/needs-review`, `POST /admin/orders/:id/resolve` dengan aksi `mark_paid` (terbitkan tiket bila stok masih cukup; jika tidak, tolak) atau `cancel` (kembalikan stok bila belum dikembalikan), alasan wajib.
- Semua aksi admin/promotor penting tercatat di `AuditLog`: login admin, approval/reject promotor/event, ubah event/harga/kuota, promo, resolve needs_review, perubahan staff.
- Halaman admin audit log dengan filter aktor/aksi/tanggal.

Risiko: penanganan `needs_review` menyentuh stok dan tiket — wajib test konkurensi/transaksi dan update bersyarat; tidak boleh dobel tiket atau dobel kembalikan stok.

## Fase 8: Hardening & verifikasi

- Update `docs/architecture.md`, `docs/api-contract.md`, spec, README, dan `.env.example` untuk variabel baru (secret email/Google/storage).
- Test API: approval/otorisasi promotor, filter, jadwal/promo, email idempoten, dashboard/CSV, needs_review, audit log, regresi V1 (guest checkout, scan, webhook).
- Hardening API/UI: header keamanan, `X-Request-Id`, log JSON, `/healthz` + `/readyz`, graceful shutdown, batas pool/query DB, skeleton loading, halaman 404/500, bahasa ID/EN, kelola akun admin, CI GitHub Actions.
- Load test ulang alur checkout dengan jadwal/promo.
- Review diff per task; pastikan tidak ada secret ter-commit.

## Fase 9: Deploy (opsional)

- Build web, sajikan dengan fallback SPA, proxy API, HTTPS/Caddy, `APP_BASE_URL` publik, migrasi dengan persetujuan, ukur ulang p95 di VPS.

## Definisi selesai per fase

- Acceptance criteria spec fase terpenuhi.
- Test otomatis baru tersedia dan `npm run lint && npm run typecheck && npm test && npm run build` hijau.
- Scanner tetap lolos `flutter analyze && flutter test`.
- Cara verifikasi manual dijelaskan di ringkasan tugas.
