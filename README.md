# Ivento - Sistem Tiket Konser (Demo)

Demo alur tiket konser: pembeli melihat event, checkout dengan stok yang ditahan, membayar lewat
Midtrans sandbox (atau mode mock), mendapat QR bertanda tangan Ed25519, lalu petugas memindai QR
di pintu lewat aplikasi Flutter.

Semua pembayaran hanya sandbox. Tidak ada uang sungguhan, refund, atau transfer tiket.

## Status fitur

| Spec | Fitur | Status |
|---|---|---|
| [01](docs/specs/2026-12-26-01-fondasi-auth-event.md) | Fondasi, auth admin/petugas, event & kategori | Selesai |
| [02](docs/specs/2026-12-26-02-checkout-tahan-stok.md) | Checkout, tahan stok atomik, order kedaluwarsa | Selesai |
| [03](docs/specs/2026-12-26-03-pembayaran-webhook.md) | Pembayaran mock/Midtrans, webhook, tiket | Selesai |
| [04](docs/specs/2026-12-26-04-tiket-qr.md) | Tiket QR bertanda tangan Ed25519, halaman tiket "Demo" | Selesai |
| [05](docs/specs/2026-12-26-05-scan-pintu.md) | Scan pintu + aplikasi scanner Flutter | Selesai (kecuali uji dua HP fisik) |
| [06](docs/specs/2026-12-27-06-akun-peran-approval.md) | Login opsional pembeli (magic link), registrasi & approval promotor, audit log dasar | Selesai |
| [07](docs/specs/2026-12-27-07-event-promotor.md) | Event milik promotor, draft/upload poster/publish, approval event, petugas per event | Selesai |
| [08](docs/specs/2026-12-27-08-discovery-event.md) | Halaman publik lengkap, cari/filter, hitung mundur, share | Selesai |
| [09](docs/specs/2026-12-27-09-jadwal-promo.md) | Jadwal penjualan per kategori (harga per tahap) & kode promo | Selesai |
| [10](docs/specs/2026-12-27-10-email-tiket.md) | E-tiket email ber-QR & halaman "Tiket Saya" | Selesai |
| [11](docs/specs/2026-12-27-11-dashboard-promotor.md) | Dashboard penjualan promotor & export CSV peserta | Selesai |
| [12](docs/specs/2026-12-27-12-admin-operasional.md) | Tindak lanjut `needs_review` admin & audit log lengkap | Selesai |
| [13](docs/specs/2026-12-28-13-notifikasi-penjualan.md) | Tombol "Set notification" & email pengingat saat penjualan dibuka | Selesai |
| [14](docs/specs/2026-12-28-14-kontak-cs-promotor.md) | Kontak CS WhatsApp promotor di registrasi & detail event | Selesai |
| [15](docs/specs/2026-12-28-15-komisi-pencairan.md) | Komisi platform per order, pencairan manual, dashboard penghasilan promotor | Selesai |
| [16](docs/specs/2026-12-28-16-better-auth.md) | Migrasi auth ke Better Auth (session DB + cookie httpOnly) | Selesai |
| [17](docs/specs/2026-12-28-17-kelola-akun-admin.md) | Kelola akun admin/petugas/promotor dari dashboard admin + audit log | Selesai |
| [18](docs/specs/2026-12-28-18-hardening-ui-observability.md) | Hardening API (header keamanan, request ID, log JSON, health, shutdown), UI dwibahasa ID/EN, skeleton, halaman 404/500, CI | Selesai |
| Tambahan | Event unggulan (`featured`), katalog `/events` berpaginasi, preview beranda | Selesai |
| Deploy | Deploy publik | Belum disiapkan |

Rencana fitur V2 ada di [`PRD.md`](PRD.md) requirement R11-R34 dan [`plan.md`](plan.md). Fase 1-7 sudah jalan: login opsional pembeli via magic link (outbox dev), pendaftaran promotor (dengan kontak WA CS) + approval admin, event milik promotor (draft, upload poster ke disk lokal, ajukan publish, approval/reject admin), penugasan petugas per event, pencarian/filter event, katalog `/events` berpaginasi 9 per halaman, event unggulan (`featured`) yang tampil lebih dulu di beranda/katalog, detail lengkap (deskripsi, lineup, jadwal, venue/peta, FAQ, share, tombol "CS promotor"), hitung mundur berbasis waktu server, tombol "Set notification" + email pengingat saat jadwal penjualan mulai, jadwal penjualan per kategori dengan harga per tahap, kode promo (percent/fixed, kuota, masa berlaku; kuota kembali saat order kedaluwarsa), e-tiket email ber-QR (outbox dev + retry; gagal kirim tidak membatalkan tiket), halaman "Tiket Saya" dengan klaim order guest lewat email terverifikasi, dashboard penjualan promotor (tiket terjual, pendapatan, grafik harian WIB, check-in) dengan export CSV peserta yang aman dari formula injection, komisi platform per order (snapshot saat `paid`) + pencairan manual admin + saldo/penghasilan promotor, tindak lanjut order `needs_review` oleh admin (`mark_paid`/`cancel` dengan alasan tercatat), audit log lengkap dengan filter aktor/aksi/tanggal, kelola akun admin/petugas/promotor (buat, approve, reject dengan alasan), serta auth Better Auth (session cookie httpOnly, bearer token scanner, logout mencabut session). Web dwibahasa ID/EN (pilihan tersimpan di `localStorage`), skeleton loading, dan halaman error 404/500; pesan error API bisa berbahasa Inggris lewat header `Accept-Language: en`. Halaman: `/`, `/events`, `/events/:id`, `/login`, `/buyer/login`, `/buyer/verify`, `/buyer/tickets`, `/promotor`, `/promotor/register`, `/admin`, `/orders/:token`, `/mock-pay/:orderId`, dan scanner hanya menampilkan event yang ditugaskan ke petugas. Poster tersimpan di `apps/api/uploads/` (bisa diubah lewat `UPLOAD_DIR`).

## Arsitektur

```mermaid
flowchart LR
    Pembeli[Browser pembeli] -->|HTTP/HTTPS| Web[Vite / React SPA]
    Admin[Browser admin] --> Web
    Web -->|/auth /events /admin /promotor /uploads /orders /webhooks /scan| API[Express API<br/>+ job kedaluwarsa 30 dtk]
    Scanner[Aplikasi Flutter petugas] -->|POST /auth/login, GET /scan/events, POST /scan| API
    API -->|update bersyarat| DB[(PostgreSQL)]
    Midtrans[Midtrans sandbox] -->|POST /webhooks/midtrans| API
    API -->|payment_url| Pembeli
```

- **`apps/web`**: React + Vite + TypeScript. Halaman publik (`/`, `/events`, `/events/:id`, `/orders/:token`,
  `/mock-pay/:orderId`), pilihan login (`/login`), login pembeli (`/buyer/login`, `/buyer/verify`), tiket pembeli (`/buyer/tickets`), dashboard promotor (`/promotor`), dan
  dashboard admin (`/admin`, termasuk tab Events, Promotor, Earnings, Users, Antrean, Audit). Header publik membaca `/auth/me` untuk menampilkan tautan dashboard sesuai peran yang sedang login. Tersedia pilihan bahasa ID/EN, skeleton loading, serta halaman error 404/500.
- **`apps/api`**: Express + Zod + Prisma + PostgreSQL + Better Auth (session cookie httpOnly di web, bearer token untuk scanner). Harga dan total dihitung di server. Stok dan
  status tiket hanya diubah lewat `UPDATE ... WHERE` bersyarat. Header keamanan, `X-Request-Id`, log JSON, `/healthz`, `/readyz`, batas body 256 KB, dan graceful shutdown tersedia di semua environment.
- **CI**: `.github/workflows/ci.yml` menjalankan migrasi PostgreSQL 18, lint, typecheck, test API, build web, lalu `flutter analyze` dan `flutter test` untuk scanner.
- **`apps/scanner`**: Flutter Android. Login petugas, pilih event, isi gate, scan QR, layar hasil
  penuh warna (hijau "Masuk", merah "Sudah dipakai" dengan jam & gate, merah "Tidak valid", merah
  "Tidak ada koneksi").
- **`load-test/order.js`**: skrip k6 untuk 500 pembeli serentak memperebutkan kuota 100.

Detail kontrak API: [`docs/api-contract.md`](docs/api-contract.md). Keputusan arsitektur:
[`docs/architecture.md`](docs/architecture.md).

## Struktur folder

```text
apps/api/        REST API, Prisma schema + migrasi, seed, test
apps/web/        halaman publik/pembeli, dashboard promotor & admin, i18n ID/EN
apps/scanner/    aplikasi Flutter petugas (Android)
load-test/       skrip k6
docs/            arsitektur, kontrak API, spec fitur, screenshot
.github/         workflow CI (API, web, scanner)
```

## Menjalankan lokal

Prasyarat: Node.js 22+, PostgreSQL 18 lokal, JDK + Android SDK untuk build scanner.

```bash
npm install
cp .env.example .env    # isi DATABASE_URL, JWT_SECRET (secret Better Auth), TICKET_SIGNING_PRIVATE_KEY, dll
npm run db:migrate && npm run seed
npm run seed:demo       # opsional: event dummy + poster lokal (ditandai [DUMMY]) + akun promotor dummy
npm run dev             # API :3000 dan web :5173
```

Membuat private key Ed25519 untuk `TICKET_SIGNING_PRIVATE_KEY` (satu baris base64 PKCS8 DER):

```bash
node -e "const {generateKeyPairSync}=require('crypto');const {privateKey}=generateKeyPairSync('ed25519');console.log(privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))"
```

Variabel penting di `.env` (nama lengkap ada di `.env.example`):

- `APP_BASE_URL`: URL publik web, dipakai untuk `payment_url` dan redirect setelah bayar.
- `PAYMENT_MODE`: `mock` (tanpa Midtrans) atau `midtrans` (butuh `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_KEY`).
- `MIDTRANS_SIGNATURE_KEY`: key verifikasi signature webhook; kalau kosong fallback ke `MIDTRANS_SERVER_KEY`.
- `RATE_LIMIT_DISABLED=true` hanya untuk load test.
- `TRUST_PROXY=true` bila API berada di balik reverse proxy tepercaya (rate limit memakai IP klien).
- `HOST` default `0.0.0.0`; `PORT` default `3000`.
- `UPLOAD_DIR` (opsional): folder poster upload lokal; default `uploads` relatif terhadap proses API (`apps/api/uploads`).
- `STORAGE_DRIVER`: `local` (default, pakai `UPLOAD_DIR`) atau `r2` (Cloudflare R2; wajib isi `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`). Poster disimpan di prefix `posters/` dan disajikan API lewat `GET /media/posters/<uuid>.<ext>` (tidak butuh public access bucket / domain publik R2).
- `EXPIRY_JOB_INTERVAL_MS` (opsional): interval job kedaluwarsa/email/pengingat, default 30000 ms.
- `DB_POOL_MAX`, `DB_POOL_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS` (opsional): batas pool koneksi PostgreSQL dan timeout query.
- `SEED_ADMIN_*`, `SEED_PETUGAS_*`, `SEED_DUMMY_PROMOTOR_PASSWORD`: kredensial seed lokal (`npm run seed` / `npm run seed:demo`).
- Health check: `GET /healthz` (liveness) dan `GET /readyz` (cek koneksi DB, `503` bila DB tidak siap). Server menutup koneksi HTTP dan DB dengan rapi saat `SIGTERM`/`SIGINT` (batas paksa 10 detik).

Alur demo:

1. Buka `http://localhost:5173`, pilih event, isi checkout. Dengan `PAYMENT_MODE=mock` kamu
   diarahkan ke halaman pembayaran sandbox lokal lalu kembali ke halaman status.
2. Setelah lunas, halaman status menampilkan QR per tiket dengan label "Demo".
3. Jalankan scanner petugas untuk memindai QR tersebut.

## Aplikasi scanner

```bash
cd apps/scanner
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000     # emulator Android ke API lokal
flutter build apk --dart-define=API_BASE_URL=https://domain-kamu
```

- `10.0.2.2` adalah localhost mesin host dari emulator Android. Di HP fisik pakai IP LAN laptop
  (mis. `http://192.168.1.10:3000`) atau URL HTTPS produksi.
- `AndroidManifest.xml` mengizinkan HTTP polos (`usesCleartextTraffic`) hanya untuk API dev.
  Hapus atribut itu saat API sudah HTTPS.
- Kamera berhenti membaca selama layar hasil tampil dan baru aktif lagi setelah petugas menekan
  "Scan berikutnya".
- Token kedaluwarsa (401) mengembalikan petugas ke layar login.

## Verifikasi

```bash
npm run lint && npm run typecheck && npm test && npm run build
cd apps/scanner && flutter analyze && flutter test
```

Hasil terakhir (28 Desember 2026):

| Pemeriksaan | Hasil |
|---|---|
| `npm run lint` | lulus |
| `npm run typecheck` | lulus (api + web) |
| `npm test` | 49/49 subtest API lulus, termasuk kelola akun admin/petugas/promotor (buat, approve/reject, tolak akun sendiri, akses non-admin, audit), health check + header keamanan + `X-Request-Id`, pesan error ID/EN, resolve `needs_review` (sukses/gagal stok-promo rollback/resolve paralel) & audit log admin/promotor, dashboard penjualan & CSV peserta (agregasi paid, harian WIB, IDOR, escaping formula), komisi platform & pencairan (snapshot fee, ubah tarif, overdraw, payout paralel, saldo dashboard, otorisasi), notifikasi penjualan (validasi, idempotensi, penolakan saat on sale, job kirim sekali), e-tiket email idempoten/gagal kirim/pembayaran terlambat, klaim & otorisasi "Tiket Saya", jadwal penjualan & promo (harga tahap, diskon, promo habis/kedaluwarsa, checkout bersamaan, kuota kembali saat expired, bayar terlambat ? `needs_review`, webhook total diskon), katalog berpaginasi + event unggulan + filter/pencarian & detail event + `server_time`, auth Better Auth/approval promotor/kontak WA CS, magic link, IDOR & approval event, upload poster, penugasan petugas & otorisasi scan, scan paralel, tiket QR diubah, batas kuota, kedaluwarsa order, dan regresi timezone `expires_at` |
| `npm run build` | lulus (tsc + vite build) |
| `flutter analyze` | no issues found |
| `flutter test` | 12/12 lulus (layar hasil 5, klien API 7) |
| Smoke web headless (skrip manual, tidak di-commit) | alur checkout -> mock pay -> QR "Demo" -> "Tiket habis" dan alur admin 9 langkah lulus |

Yang **tidak** dicakup test otomatis: kamera nyata di HP, pembayaran Midtrans sandbox sungguhan
(hanya adapter + signature webhook yang dites), dan pembukaan kamera dengan izin ditolak di
perangkat fisik. Alur pembayaran Midtrans sandbox nyata dan scan APK di HP sudah diuji manual.

Catatan: pengujian manual webhook Midtrans butuh server key dan signature key sandbox yang cocok
di `.env`, serta URL ngrok yang diisi di Payment Notification URL dashboard Midtrans.

## Hasil load test k6

Skenario: 500 VU serentak, masing-masing satu `POST /orders` qty 1, kuota kategori 100
(`load-test/order.js`).

```bash
k6 run -e BASE_URL=http://127.0.0.1:3000 \
  -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... \
  -e QUOTA=100 -e VUS=500 load-test/order.js
```

Hasil run 26 Desember 2026 (Windows, API + PostgreSQL di mesin yang sama):

| Metrik | Hasil |
|---|---|
| Iterasi | 500 |
| `orders_created` | 100 (threshold `count==100` lulus) |
| `orders_sold_out` | 400 (threshold `count==400` lulus) |
| `orders_unexpected` | 0 (threshold `count==0` lulus) |
| `checks_succeeded` | 100% (500/500) |
| `taken` di DB setelah selesai | 100 dari kuota 100, tidak oversold |
| `orders_dial_retries` | 769 |
| Durasi | sekitar 3,2 detik |
| `http_req_duration` request sukses | avg 1,23 dtk, p95 1,5 dtk |

Catatan jujur:

- Di Windows loopback, koneksi TCP yang ditolak saat 500 dial serentak membuat sebagian request
  gagal sebelum menyentuh server. Skrip mengulang request yang error `connection refused` (aman
  karena koneksi belum terbentuk), sehingga `http_req_failed` k6 tinggi (91,83%) dan p95 ikut
  membengkak. Di Linux/VPS retry ini seharusnya mendekati 0 dan perlu diukur ulang.
- p95 1,5 dtk masih di atas target PRD (1 dtk) pada run lokal ini. Sebelum menambah server,
  langkah berikutnya adalah profiling query dan ukuran connection pool di VPS, lalu jalankan k6
  lagi. Hasil itu belum ada karena deploy belum dijalankan.
- Skrip membuat event uji baru dan tidak menghapusnya otomatis; bersihkan event, order, dan
  tiket load test lewat SQL setelah selesai.

## Screenshot

Diambil dari aplikasi web yang berjalan (`docs/screenshots/`):

| Beranda | Checkout |
|---|---|
| ![Beranda](docs/screenshots/01-beranda.png) | ![Checkout](docs/screenshots/02-checkout.png) |

| Tiket QR (tampilan HP) | Dashboard admin |
|---|---|
| ![Tiket QR](docs/screenshots/03-tiket-qr.png) | ![Admin](docs/screenshots/04-admin.png) |

Screenshot layar scanner (login, pilih event, layar hasil) belum ada karena mesin ini tidak punya
HP/emulator Android yang bisa menjalankan kamera.

## Deploy

Belum disiapkan. Saat deploy nanti, `apps/web` perlu di-build
(`npm run build`) dan disajikan dengan fallback SPA ke `index.html`, request API diteruskan ke
`apps/api` di port 3000, serta `APP_BASE_URL` diisi URL publik HTTPS. Endpoint `/mock-pay/:orderId`
hanya aktif saat `PAYMENT_MODE=mock` (404 di mode Midtrans). CI di `.github/workflows/ci.yml` sudah
menjalankan migrasi, lint, typecheck, test, build, dan pemeriksaan scanner pada push/PR.

## Catatan teknis penting

- **Koneksi Prisma dipaksa UTC** (`-c timezone=UTC` di `apps/api/src/db.ts`). Tanpa ini, adapter
  `@prisma/adapter-pg` mengirim waktu sebagai wall-clock UTC sehingga kolom `timestamptz` seperti
  `expires_at` bergeser mengikuti timezone sesi database (di mesin ini +07) dan order langsung
  kedaluwarsa. Ada test regresi untuk ini.
- **Stok**: `UPDATE categories SET taken = taken + qty WHERE id = ... AND taken + qty <= quota`.
  **Scan**: `UPDATE tickets SET used_at = now(), ... WHERE id = ... AND used_at IS NULL`. Tidak ada
  baca-lalu-tulis untuk stok/status.
- **QR tiket**: `base64url(ticket_id.event_id).base64url(Ed25519_signature)`. Verifikasi menolak
  encoding non-kanonik sehingga mengubah satu karakter pun gagal. Private key hanya di server.
- **Webhook Midtrans**: verifikasi SHA512 `order_id+status_code+gross_amount+MIDTRANS_SIGNATURE_KEY`, nominal
  dicocokkan, idempoten. Pembayaran yang datang setelah order kedaluwarsa menjadi `paid` (stok
  masih ada) atau `needs_review` (stok sudah habis).
- **Job kedaluwarsa** berjalan di proses API tiap 30 detik. Untuk skala ini satu instance cukup. Job lain: pengiriman ulang email outbox dan pengingat penjualan (`event_notifications`).
- **Auth**: Better Auth menyimpan session di tabel `sessions`; web memakai cookie httpOnly (`credentials: 'include'`) dan scanner memakai bearer token. Logout menghapus session di DB, jadi cookie/token lama langsung 401.
- **Komisi**: `platform_fee` dan `promoter_net` di-snapshot di order saat menjadi `paid`; perubahan `users.commission_bps` hanya berlaku untuk order berikutnya. Payout dicatat admin di `promoter_payouts` dengan cek saldo bersyarat agar dua payout bersamaan tidak overdraw.
- **Event unggulan**: flag `events.featured`; daftar publik diurutkan `featured DESC, starts_at ASC` dan dipaginasi (`page`, `limit` maks 24, default daftar penuh untuk kompatibilitas).
- **Kelola akun**: admin bisa membuat akun `admin`/`petugas`/`promotor` (langsung approved), approve/reject akun dengan alasan (reject akun sendiri `409 CANNOT_MODIFY_SELF`); semua tercatat di audit log (`user_create`, `user_approve`, `user_reject`).
- **Bahasa**: web punya sakelar ID/EN yang disimpan di `localStorage` (`ivento-lang`); API menerjemahkan `message` error ke Inggris bila `Accept-Language` diawali `en` (kode error tetap sama).
- **Keamanan & observabilitas**: setiap respons API membawa `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, dan `X-Request-Id` (diteruskan dari header atau dibuat UUID). Request log dan error log berbentuk JSON dengan `requestId`; body JSON dibatasi 256 KB; `/uploads` disajikan tanpa direktori/dotfile.

## Belum selesai / risiko yang perlu diketahui

- Deploy HTTPS ke VPS belum dijalankan (tidak ada VPS/domain di mesin ini); file deploy belum
  disiapkan.
- Pembayaran Midtrans sandbox nyata dan scan APK di HP sudah diuji manual (tiket tidak bisa dipakai
  dua kali). Uji dua HP fisik bersamaan dengan satu tiket masih belum dilakukan; yang teruji adalah
  scan paralel di test API (tepat satu `accepted`) dan scan ulang di perangkat.
- Video demo dua HP belum dibuat karena tidak ada perangkat Android/kamera yang terdeteksi.
- p95 load test lokal masih di atas 1 detik dan perlu diukur ulang di VPS.
