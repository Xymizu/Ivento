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
| Deploy | Deploy publik | Belum disiapkan |

Rencana fitur V2 ada di [`PRD.md`](PRD.md) requirement R11-R25 dan [`plan.md`](plan.md). Fase 1-7 sudah jalan: login opsional pembeli via magic link (outbox dev), pendaftaran promotor + approval admin, event milik promotor (draft, upload poster ke disk lokal, ajukan publish, approval/reject admin), penugasan petugas per event, pencarian/filter event, detail lengkap (deskripsi, lineup, jadwal, venue/peta, FAQ, share), hitung mundur berbasis waktu server, jadwal penjualan per kategori dengan harga per tahap, kode promo (percent/fixed, kuota, masa berlaku; kuota kembali saat order kedaluwarsa), e-tiket email ber-QR (outbox dev + retry; gagal kirim tidak membatalkan tiket), halaman "Tiket Saya" dengan klaim order guest lewat email terverifikasi, dashboard penjualan promotor (tiket terjual, pendapatan, grafik harian WIB, check-in) dengan export CSV peserta yang aman dari formula injection, tindak lanjut order `needs_review` oleh admin (`mark_paid`/`cancel` dengan alasan tercatat), dan audit log lengkap dengan filter aktor/aksi/tanggal. Halaman: `/buyer/login`, `/buyer/tickets`, `/promotor`, `/promotor/register`, `/admin`, dan scanner hanya menampilkan event yang ditugaskan ke petugas. Poster tersimpan di `apps/api/uploads/` (bisa diubah lewat `UPLOAD_DIR`).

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

- **`apps/web`**: React + Vite + TypeScript. Halaman publik (`/`, `/events/:id`, `/orders/:token`,
  `/mock-pay/:orderId`), login pembeli (`/buyer/login`), tiket pembeli (`/buyer/tickets`), dashboard promotor (`/promotor`), dan
  dashboard admin (`/admin`).
- **`apps/api`**: Express + Zod + Prisma + PostgreSQL + Better Auth (session cookie httpOnly di web, bearer token untuk scanner). Harga dan total dihitung di server. Stok dan
  status tiket hanya diubah lewat `UPDATE ... WHERE` bersyarat.
- **`apps/scanner`**: Flutter Android. Login petugas, pilih event, isi gate, scan QR, layar hasil
  penuh warna (hijau "Masuk", merah "Sudah dipakai" dengan jam & gate, merah "Tidak valid", merah
  "Tidak ada koneksi").
- **`load-test/order.js`**: skrip k6 untuk 500 pembeli serentak memperebutkan kuota 100.

Detail kontrak API: [`docs/api-contract.md`](docs/api-contract.md). Keputusan arsitektur:
[`docs/architecture.md`](docs/architecture.md).

## Struktur folder

```text
apps/api/        REST API, Prisma schema + migrasi, seed, test
apps/web/        halaman pembeli dan dashboard admin
apps/scanner/    aplikasi Flutter petugas (Android)
load-test/       skrip k6
docs/            arsitektur, kontrak API, spec fitur, screenshot
```

## Menjalankan lokal

Prasyarat: Node.js 22+, PostgreSQL 18 lokal, JDK + Android SDK untuk build scanner.

```bash
npm install
cp .env.example .env    # isi DATABASE_URL, JWT_SECRET (secret Better Auth), TICKET_SIGNING_PRIVATE_KEY, dll
npm run db:migrate && npm run seed
npm run seed:demo       # opsional: 4 event dummy + poster SVG (ditandai [DUMMY])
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
- `HOST` default `0.0.0.0`; `PORT` default `3000`.
- `UPLOAD_DIR` (opsional): folder poster upload; default `uploads` relatif terhadap proses API (`apps/api/uploads`).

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

Hasil terakhir (27 Desember 2026):

| Pemeriksaan | Hasil |
|---|---|
| `npm run lint` | lulus |
| `npm run typecheck` | lulus (api + web) |
| `npm test` | 38/38 subtest API lulus, termasuk resolve `needs_review` (sukses/gagal stok-promo rollback/resolve paralel) & audit log admin/promotor, dashboard penjualan & CSV peserta (agregasi paid, harian WIB, IDOR, escaping formula), e-tiket email idempoten/gagal kirim/pembayaran terlambat, klaim & otorisasi "Tiket Saya", jadwal penjualan & promo (harga tahap, diskon, promo habis/kedaluwarsa, checkout bersamaan, kuota kembali saat expired, bayar terlambat ? `needs_review`, webhook total diskon), filter/pencarian & detail event + `server_time`, auth/approval promotor, magic link, IDOR & approval event, upload poster, penugasan petugas & otorisasi scan, scan paralel, tiket QR diubah, batas kuota, kedaluwarsa order, dan regresi timezone `expires_at` |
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
`apps/api` di port 3000, serta `APP_BASE_URL` diisi URL publik HTTPS.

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
- **Job kedaluwarsa** berjalan di proses API tiap 30 detik. Untuk skala ini satu instance cukup.

## Belum selesai / risiko yang perlu diketahui

- Deploy HTTPS ke VPS belum dijalankan (tidak ada VPS/domain di mesin ini); file deploy belum
  disiapkan.
- Pembayaran Midtrans sandbox nyata dan scan APK di HP sudah diuji manual (tiket tidak bisa dipakai
  dua kali). Uji dua HP fisik bersamaan dengan satu tiket masih belum dilakukan; yang teruji adalah
  scan paralel di test API (tepat satu `accepted`) dan scan ulang di perangkat.
- Video demo dua HP belum dibuat karena tidak ada perangkat Android/kamera yang terdeteksi.
- p95 load test lokal masih di atas 1 detik dan perlu diukur ulang di VPS.
