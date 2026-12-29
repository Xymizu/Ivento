# Testing Plan & Unit Test Cases — Ivento

Dokumen ini memetakan seluruh fitur yang dijelaskan di `PRD.md`, `README.md`, `docs/specs/` (01–18), `docs/architecture.md`, dan `docs/api-contract.md` menjadi kasus uji yang bisa dijalankan.

Status: 2026-12-28.

## 1. Cara menjalankan

### API + web

```bash
npm install
# Pastikan PostgreSQL lokal berjalan dan DATABASE_URL di .env mengarah ke database test/lokal.
npm run db:migrate
npm run lint && npm run typecheck && npm test && npm run build
```

`npm test` menjalankan `tsx --test test/*.test.ts` di `apps/api`. Test API memakai PostgreSQL asli (bukan mock), `PAYMENT_MODE=mock`, dan test env yang di-set di tiap file.

### Scanner Flutter

```bash
cd apps/scanner
flutter pub get
flutter analyze
flutter test
```

### CI

`.github/workflows/ci.yml` menjalankan job `api-web` (PostgreSQL 18, generate, migrate, lint, typecheck, test, build) dan `scanner` (`flutter pub get`, `flutter analyze`, `flutter test`).

## 2. Level & konvensi pengujian

| Level | Cakupan | Lokasi saat ini |
|---|---|---|
| Unit murni | Fungsi tanpa DB/HTTP: format pesan ID/EN, signature webhook, sign/verify QR, mapping hasil scan Flutter | Sebagian lewat test API/Flutter; kandidat pemisahan unit file `*.test.ts` / `*_test.dart` |
| Integration API | Endpoint Express + Prisma + PostgreSQL asli, termasuk konkurensi/transaksi | `apps/api/test/*.test.ts` (`node:test`) |
| Widget/Flutter | Layar hasil scanner & klien API | `apps/scanner/test/*_test.dart` |
| Manual/E2E | Kamera HP fisik, Midtrans sandbox nyata, browser/UI, graceful shutdown, CI | Dicatat di `README.md` |

Aturan penamaan kasus uji: `TC-<spec>-<nomor>`. Setiap kasus harus deterministik, membersihkan data uji yang dibuat, dan tidak memakai layanan eksternal (kecuali test signature lokal).

## 3. Matriks cakupan fitur

| Spec | Fitur | File test utama |
|---|---|---|
| 01 | Fondasi, auth admin/petugas, event & kategori | `api.test.ts`, `schema.test.ts` |
| 02 | Checkout, tahan stok atomik, order kedaluwarsa | `api.test.ts`, `schema.test.ts` |
| 03 | Pembayaran mock/Midtrans, webhook, transisi order | `api.test.ts`, `sale-promo.test.ts` |
| 04 | Tiket QR bertanda tangan Ed25519 | `api.test.ts`, `schema.test.ts` |
| 05 | Scan pintu + scanner Flutter | `api.test.ts`, `promotor.test.ts`, `result_screen_test.dart`, `api_test.dart` |
| 06 | Akun, peran, approval promotor, magic link, audit dasar | `accounts.test.ts`, `admin-ops.test.ts` |
| 07 | Event promotor, poster, submit/approval, staff per event | `promotor.test.ts`, `api.test.ts` |
| 08 | Discovery publik, filter, detail, featured, paginasi | `discovery.test.ts` |
| 09 | Jadwal penjualan & kode promo | `sale-promo.test.ts` |
| 10 | E-tiket email & "Tiket Saya" | `eticket.test.ts` |
| 11 | Dashboard promotor & export CSV peserta | `dashboard.test.ts` |
| 12 | Admin `needs_review`, resolve, audit log lengkap | `admin-ops.test.ts` |
| 13 | Notifikasi penjualan + email pengingat | `notifications.test.ts` |
| 14 | Kontak CS WhatsApp promotor | `notifications.test.ts`, `accounts.test.ts` |
| 15 | Komisi platform, pencairan manual, dashboard penghasilan | `earnings.test.ts`, `dashboard.test.ts` |
| 16 | Better Auth (session DB, cookie, logout, bearer) | `accounts.test.ts`, test API lain |
| 17 | Kelola akun admin/petugas/promotor | `admin-users.test.ts` |
| 18 | Hardening API, i18n ID/EN, UI states, CI | `api.test.ts`, `messages.test.ts`, CI/manual |

## 4. Kasus uji per fitur

### 01 — Fondasi, auth admin/petugas, event & kategori

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-01-01 | Integration | Login admin/petugas dengan password benar | `200`, `{ token, role }`, `Set-Cookie` session httpOnly |
| TC-01-02 | Integration | Login dengan email tidak ada vs password salah | Keduanya `401 INVALID_CREDENTIALS` dengan pesan sama |
| TC-01-03 | Integration | Request tanpa token / token diubah | `401 UNAUTHORIZED` |
| TC-01-04 | Integration | Petugas mengakses endpoint `/admin/*` | `403 FORBIDDEN` |
| TC-01-05 | Integration | CRUD event + kategori oleh admin | Create `201`, update `200`, delete `204`, data sesuai |
| TC-01-06 | Integration | Event `published=false` / status draft diakses publik | Tidak muncul di `GET /events`; `GET /events/:id` → `404` |
| TC-01-07 | Integration | Ubah kuota kategori di bawah `taken` | `409 QUOTA_BELOW_TAKEN`, data tidak berubah |
| TC-01-08 | Integration | Hapus event/kategori yang sudah punya order | `409 EVENT_HAS_ORDERS` / `409 CATEGORY_HAS_ORDERS` |
| TC-01-09 | Unit/Integration | Validasi input Zod (harga/kuota negatif, field wajib kosong) | `400 VALIDATION_ERROR` tanpa efek samping |

### 02 — Checkout, tahan stok, kedaluwarsa

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-02-01 | Integration | `POST /orders` qty 1–4 valid | `201`, `access_token`, `payment_url`, `expires_at` ≈ +10 menit |
| TC-02-02 | Integration | qty `0`, `5`, pecahan, field minim | `400 VALIDATION_ERROR` |
| TC-02-03 | Integration | Client mengirim harga/total palsu | Diabaikan; total dihitung server dari DB |
| TC-02-04 | Integration | Kategori tidak ada | `404 CATEGORY_NOT_FOUND` |
| TC-02-05 | Integration | Stok tidak cukup | `409 TICKET_SOLD_OUT` ("Tiket habis"), `taken` tidak berubah |
| TC-02-06 | Konkurensi (PostgreSQL asli) | 500 request serentak qty 1, kuota 100 | Tepat 100 sukses, `taken = 100`, tidak oversold |
| TC-02-07 | Integration | Job kedaluwarsa setelah `expires_at` lewat | Status `pending → expired`, stok kembali tepat sekali |
| TC-02-08 | Integration | Job kedaluwarsa dijalankan dua kali | Stok tidak dikembalikan ganda |
| TC-02-09 | Integration | Gagal membuat URL bayar | Order `expired`, stok dikembalikan, `502 PAYMENT_PROVIDER_ERROR` |
| TC-02-10 | Unit | Regresi timezone UTC: `expires_at` dibaca dari DB | Order baru tidak langsung kedaluwarsa di zona +07 |
| TC-02-11 | Integration | `GET /orders/:access_token` token salah | `404 NOT_FOUND` |

### 03 — Pembayaran & webhook

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-03-01 | Unit/Integration | Signature SHA512 valid `order_id+status_code+gross_amount+key` | Diterima |
| TC-03-02 | Integration | Signature salah | `403 INVALID_SIGNATURE`, status tidak berubah |
| TC-03-03 | Integration | `gross_amount` tidak sama dengan `orders.total` | `400 AMOUNT_MISMATCH`, status tidak berubah |
| TC-03-04 | Integration | Webhook lunas (`settlement`, atau `capture` + `fraud_status=accept`) | Order `paid`, tiket terbit dalam transaksi sama |
| TC-03-05 | Integration | Webhook sama dikirim 3× | Idempoten; tiket/email tetap satu set |
| TC-03-06 | Integration | Webhook `deny`/`cancel`/`expire` saat `pending` | `expired`, stok kembali sekali |
| TC-03-07 | Integration | Webhook lunas datang setelah expired, stok masih ada | `expired → paid`, tiket terbit |
| TC-03-08 | Integration | Webhook lunas datang setelah expired, stok habis | `expired → needs_review`, tanpa tiket |
| TC-03-09 | Integration | `POST /mock-pay/:orderId` saat `PAYMENT_MODE=mock` | Order menjadi `paid`, response `access_token` |
| TC-03-10 | Integration | `POST /mock-pay/:orderId` saat mode `midtrans` atau ID tidak ada | `404 NOT_FOUND` |
| TC-03-11 | Integration | Redirect browser tanpa webhook | Status tidak berubah; hanya webhook/mock yang mengubah status |
| TC-03-12 | Integration | Webhook dengan `order_id` tidak dikenal tapi signature valid | `200 { received: true }` |

### 04 — Tiket QR

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-04-01 | Unit/Integration | Order `paid` qty N | Tepat N baris tiket `seq` 1..N, unik `(order_id, seq)` |
| TC-04-02 | Integration | `GET /orders/:token` saat `pending`/`expired`/`needs_review` | `tickets: []`, QR tidak pernah dikirim |
| TC-04-03 | Unit | Decode & verifikasi QR valid | `ticket_id` dan `event_id` cocok |
| TC-04-04 | Unit/Integration | QR diubah 1 karakter / signature salah | Ditolak (`invalid`) |
| TC-04-05 | Unit | Encoding base64url non-kanonik | Ditolak |
| TC-04-06 | Integration | QR tiket event A dipindai untuk event B | `invalid` |
| TC-04-07 | Unit | `verify()` menerima payload asing/acak | `invalid`, tanpa error 500 |
| TC-04-08 | Startup | Env `TICKET_SIGNING_PRIVATE_KEY` kosong/invalid | API gagal start dengan pesan jelas |

### 05 — Scan pintu & aplikasi scanner

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-05-01 | Integration | `GET /scan/events` petugas | Hanya event yang ditugaskan lewat `event_staff` |
| TC-05-02 | Integration | `GET /scan/events` admin | Event approved + published |
| TC-05-03 | Integration | `POST /scan` QR valid oleh petugas yang ditugaskan | `200 { result: "accepted" }`, `used_at/gate/by` terisi |
| TC-05-04 | Integration | Scan tiket yang sama kedua kali | `200 { result: "used", used_at, used_gate }` |
| TC-05-05 | Konkurensi | Dua scan paralel tiket sama | Tepat satu `accepted`, sisanya `used` |
| TC-05-06 | Integration | Petugas tidak ditugaskan ke event | `403 FORBIDDEN` |
| TC-05-07 | Integration | Role promotor/buyer memanggil `/scan` | `403 FORBIDDEN`; tanpa token `401` |
| TC-05-08 | Integration | Input scan tidak valid | `400 VALIDATION_ERROR` |
| TC-05-09 | Unit | `used_by` user dihapus | `used_by` menjadi `NULL` |
| TC-05-10 | Widget Flutter | `ScanAccepted` | Layar hijau "Masuk" |
| TC-05-11 | Widget Flutter | `ScanUsed` | Layar merah "Sudah dipakai" + jam & gate |
| TC-05-12 | Widget Flutter | `ScanInvalid` / `ScanOffline` | Layar merah/pink "Tidak valid" / "Tidak ada koneksi" |
| TC-05-13 | Widget Flutter | Tekan "Scan berikutnya" | Layar hasil tertutup/kamera aktif kembali |
| TC-05-14 | Unit Flutter | Mapping respons API `accepted`/`used`/`invalid`/network error/401 | Tipe hasil sesuai; 401 menjadi auth error |
| TC-05-15 | Unit Flutter | Login & daftar event memakai token/endpoint benar | Token tersimpan di klien; request memakai Authorization |

### 06 — Akun, peran, approval promotor, magic link

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-06-01 | Integration | Registrasi promotor valid + `contact_wa` `08xx` | `201 { status: "pending" }`, `contact_wa` tersimpan `62...` |
| TC-06-02 | Integration | Registrasi email duplikat | `409 EMAIL_TAKEN` |
| TC-06-03 | Integration | Nomor WA kosong/tidak valid | `400 VALIDATION_ERROR` |
| TC-06-04 | Integration | Login promotor `pending` / `rejected` | `403 ACCOUNT_PENDING` / `403 ACCOUNT_REJECTED` |
| TC-06-05 | Integration | Admin approve promotor, lalu login | Login `200`, akses `/promotor/*` berhasil |
| TC-06-06 | Integration | Admin reject promotor dengan alasan | Status `rejected`, alasan tersimpan, audit `promotor_reject` |
| TC-06-07 | Integration | Promotor mengakses event promotor lain | `404 NOT_FOUND` (IDOR) |
| TC-06-08 | Integration | Magic link request email valid | `202`, email tercatat di `email_outbox`, respons netral |
| TC-06-09 | Integration | Magic link request email akun non-pembeli | Respons netral, tidak mengirim link |
| TC-06-10 | Integration | Magic link verify sekali pakai | `200` + session pembeli; verify ulang ditolak `400 INVALID_MAGIC_LINK` |
| TC-06-11 | Integration | Magic link kedaluwarsa > 15 menit | `400 INVALID_MAGIC_LINK` |
| TC-06-12 | Integration | Verifikasi magic link mengklaim order guest dengan email sama | `buyer_id` order terisi; order pembeli lain tidak bocor |
| TC-06-13 | Integration | Buyer A mengakses tiket buyer B | Data B tidak pernah muncul |

### 07 — Event promotor, poster, approval, staff

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-07-01 | Integration | Promotor membuat event | `201 status: draft`, `published: false`, tidak tayang publik |
| TC-07-02 | Integration | Promotor mengedit event saat approved/pending_review | `409 EVENT_LOCKED` |
| TC-07-03 | Integration | Upload poster PNG/JPEG/WebP valid ≤ 2 MB | `201 { url, mime, size }`, file tersaji di `/uploads/...` |
| TC-07-04 | Integration | Upload file > 2 MB | `413 PAYLOAD_TOO_LARGE` |
| TC-07-05 | Integration | Upload file dengan magic bytes bukan gambar / MIME tidak cocok | `400 INVALID_IMAGE` |
| TC-07-06 | Integration | Promotor submit event | Status `pending_review`; submit ulang dari state salah `409 INVALID_EVENT_STATE` |
| TC-07-07 | Integration | Admin approve event | `approved`, `published: true`, `published_at` terisi, tampil publik |
| TC-07-08 | Integration | Admin reject event dengan alasan | `rejected`, `published: false`, alasan tersimpan, audit `event_reject` |
| TC-07-09 | Integration | `PUT /promotor/events/:id/staff` dengan user bukan petugas approved | `400 INVALID_STAFF` |
| TC-07-10 | Integration | Ganti daftar staff (duplikat diabaikan) | Daftar tersimpan unik, audit `event_staff_update` |
| TC-07-11 | Integration | Event promotor A diakses/diubah promotor B | `404 NOT_FOUND` di semua endpoint termasuk staff |
| TC-07-12 | Integration | Simpan field detail event (deskripsi, lineup, jadwal, peta, FAQ) | Tersimpan & terbaca di respons promotor/admin/publik |

### 08 — Discovery event publik

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-08-01 | Integration | `GET /events` filter `q` case-insensitive (nama/venue/kota/deskripsi/lineup) | Hanya event cocok; draft/pending/rejected tidak ikut |
| TC-08-02 | Integration | Filter `city`, `category`, `date_from`, `date_to` | Hasil sesuai; batas tanggal inklusif |
| TC-08-03 | Integration | `date_from > date_to` atau format tanggal salah | `400 VALIDATION_ERROR` |
| TC-08-04 | Integration | Filter kota/kategori menghasilkan nol event | `events: []`, `total: 0` (UI empty state) |
| TC-08-05 | Integration | `filters.cities` dan `filters.categories` | Berisi semua opsi event tayang dan tidak ikut terfilter |
| TC-08-06 | Integration | Paginasi `page`/`limit` (maks 24) | `page_size`, `total`, `total_pages` benar; page di luar jangkauan → `events: []`, `total` tetap |
| TC-08-07 | Integration | Tanpa `page`/`limit` | Semua hasil dikembalikan kompatibel (`page_size = total`, `total_pages = 1`) |
| TC-08-08 | Integration | Urutan event `featured` | `featured=true` lebih dulu, lalu `starts_at` terdekat |
| TC-08-09 | Integration | Non-admin mengubah `featured` | `403 FORBIDDEN` (hanya admin) |
| TC-08-10 | Integration | `GET /events/:id` event tayang | Field detail lengkap + `faq` array + `categories.sale_windows` + `server_time` |
| TC-08-11 | Integration | `GET /events/:id` draft/tidak ada | `404 NOT_FOUND` |
| TC-08-12 | Integration | Semua event publik menyertakan `contact_whatsapp` | Nomor promotor `62...` atau `null` |
| TC-08-13 | Manual/UI | Beranda | Event unggulan/terdekat + preview maks 6 event mendatang + tombol daftar event |
| TC-08-14 | Manual/UI | Detail event | Banner, deskripsi, lineup, jadwal, peta, FAQ, tombol share, hitung mundur waktu server |

### 09 — Jadwal penjualan & kode promo

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-09-01 | Integration | CRUD sale window oleh promotor pemilik | Create `201`, list urut waktu, patch `200`, delete `204` |
| TC-09-02 | Integration | Sale window tumpang tindih dalam kategori sama | `400 VALIDATION_ERROR` |
| TC-09-03 | Integration | `starts_at >= ends_at` | `400 VALIDATION_ERROR` |
| TC-09-04 | Integration | Promotor lain mengakses jadwal/promo | `404 NOT_FOUND` |
| TC-09-05 | Integration | Checkout saat ada tahap aktif | Harga memakai harga tahap aktif |
| TC-09-06 | Integration | Checkout di luar semua tahap | `409 SALE_WINDOW_CLOSED` |
| TC-09-07 | Integration | CRUD promo (`percent`/`fixed`), kode di-uppercase | Tersimpan; duplikat kode promotor sama `409 PROMO_CODE_EXISTS` |
| TC-09-08 | Integration | Validasi promo: percent > 100, `starts_at >= expires_at`, value < 1 | `400 VALIDATION_ERROR` |
| TC-09-09 | Unit/Integration | Diskon percent & fixed | `percent = floor(harga × qty × value/100)`, `fixed = min(value, harga×qty)`, total minimal 0 |
| TC-09-10 | Integration | Promo tidak ada/nonaktif/kedaluwarsa/salah event | `400 PROMO_INVALID` |
| TC-09-11 | Integration | Promo kuota habis | `409 PROMO_EXHAUSTED` |
| TC-09-12 | Konkurensi | Dua checkout bersamaan promo `max_uses=1` | Tepat satu sukses, `used_count=1` |
| TC-09-13 | Integration | Order pending expired memakai promo | `used_count` kembali |
| TC-09-14 | Integration | Bayar terlambat setelah promo/kuota diambil order lain | Berhasil ditahan ulang → `paid`; gagal → `needs_review` |
| TC-09-15 | Integration | Hapus promo yang sudah dipakai order | `409 PROMO_HAS_ORDERS`; nonaktifkan lalu hapus berhasil |
| TC-09-16 | Integration | Webhook memakai total setelah diskon | Nominal sesuai `total`; mismatch tetap `400 AMOUNT_MISMATCH` |

### 10 — E-tiket email & "Tiket Saya"

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-10-01 | Integration | Order menjadi `paid` | Tepat satu baris `email_outbox` (`template=eticket`, `order_id` unik) berisi QR |
| TC-10-02 | Integration | Webhook ulang order sama | Tidak menggandakan email |
| TC-10-03 | Integration | Worker kirim email gagal | Retry dibatasi maks 3, status `failed`; order tetap `paid`, tiket utuh |
| TC-10-04 | Integration | Pembayaran terlambat berhasil | Email e-tiket tetap dibuat |
| TC-10-05 | Integration | `GET /orders/:token` | `email_status` benar; alamat/isi email tidak dikembalikan |
| TC-10-06 | Integration | `GET /buyer/orders` buyer login | Hanya order `paid` miliknya, dengan QR valid |
| TC-10-07 | Integration | `GET /buyer/orders` tanpa token / role lain | `401` / `403` |
| TC-10-08 | Integration | Guest checkout tanpa akun | Tetap berhasil; `buyer_id` null |

### 11 — Dashboard promotor & CSV

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-11-01 | Integration | `GET /promotor/dashboard` | `tickets_sold`, `revenue`, `platform_fee`, `promoter_net`, `check_ins` sesuai order `paid` |
| TC-11-02 | Integration | Agregasi harian | Tanggal memakai WIB, hanya order `paid`, nominal benar |
| TC-11-03 | Integration | Filter `event_id` milik sendiri | totals/daily ikut terfilter; payouts tetap total akun |
| TC-11-04 | Integration | Filter `event_id` promotor lain | `404 NOT_FOUND`; `event_id` tidak valid `400` |
| TC-11-05 | Integration | Promotor melihat dashboard promotor lain | Ditolak/`404` (tidak ada kebocoran data) |
| TC-11-06 | Integration | `GET /promotor/events/:id/participants.csv` | Satu baris per tiket, status check-in benar, hanya event sendiri |
| TC-11-07 | Unit/Integration | Nama pembeli diawali `=`, `+`, `-`, `@` | Di-escape agar tidak menjadi formula di spreadsheet |
| TC-11-08 | Integration | Promotor lain mengunduh CSV event | `404 NOT_FOUND` |

### 12 — Admin `needs_review` & audit log

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-12-01 | Integration | `GET /admin/needs-review` | Hanya order `needs_review`, field sesuai, urut `expires_at` turun |
| TC-12-02 | Integration | Resolve `mark_paid` stok cukup | `paid`, `paid_at` terisi, `taken + qty`, promo `used_count +1`, tiket terbit, email dibuat, audit `order_resolve` |
| TC-12-03 | Integration | `mark_paid` stok tidak cukup | `409 STOCK_UNAVAILABLE`, rollback total (status/tiket/email/stok/promo tetap) |
| TC-12-04 | Integration | `mark_paid` promo tidak tersedia | `409 PROMO_UNAVAILABLE`, rollback total |
| TC-12-05 | Integration | Resolve `cancel` | Status `expired`, stok/promo/tiket tidak berubah, alasan tercatat |
| TC-12-06 | Konkurensi | Dua resolve `mark_paid` paralel | Tepat satu sukses, tanpa tiket/stok/email/audit ganda |
| TC-12-07 | Integration | Resolve order tidak ada / status bukan needs_review / alasan kosong | `404` / `409 INVALID_ORDER_STATE` / `400 VALIDATION_ERROR` |
| TC-12-08 | Integration | `GET /admin/audit-logs` filter aktor (UUID & email), aksi, `from`/`to`, `limit`/`offset` | Hasil & `total` benar, urut terbaru, `actor_email` sesuai |
| TC-12-09 | Integration | Query audit tidak valid atau `from > to` | `400 VALIDATION_ERROR` |
| TC-12-10 | Integration | Aktor tidak dikenal | `{ logs: [], total: 0 }` |
| TC-12-11 | Integration | Aksi penting tercatat | `admin_login`, event/kategori/sale window/promo/staff/approval/resolve/user/commission/payout tercatat dengan aktor & objek |
| TC-12-12 | Integration | Non-admin mengakses endpoint admin | `401`/`403` |

### 13 — Notifikasi penjualan

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-13-01 | Integration | Daftar notifikasi untuk event tayang yang belum on sale dan punya jadwal mendatang | `201 { ok: true }` |
| TC-13-02 | Integration | Email sama mendaftar dua kali untuk event sama | Idempoten, tetap satu baris |
| TC-13-03 | Integration | Event sudah on sale atau tidak punya jadwal mendatang | `409 NOT_ON_SALE` |
| TC-13-04 | Integration | Email tidak valid / event tidak ada | `400 VALIDATION_ERROR` / `404 NOT_FOUND` |
| TC-13-05 | Integration | Rate limit 30/menit | Lewat batas → `429 RATE_LIMITED` |
| TC-13-06 | Integration | Job pengingat saat jadwal mulai | Satu email terkirim per pendaftar, `notified_at` terisi |
| TC-13-07 | Integration | Job dijalankan ulang | Tidak mengirim email ganda |
| TC-13-08 | Integration | Pengiriman gagal | `notified_at` kembali `null` agar dicoba lagi |

### 14 — Kontak CS promotor

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-14-01 | Unit/Integration | Nomor `08xx`/`+62xx`/spasi-strip dinormalisasi | Tersimpan format `62...` |
| TC-14-02 | Integration | Nomor WA tidak valid/kosong saat registrasi | `400 VALIDATION_ERROR` |
| TC-14-03 | Integration | `GET /events/:id` dengan promotor punya `contact_wa` | `contact_whatsapp` berisi `62...` |
| TC-14-04 | Integration | Event tanpa promotor/contact | `contact_whatsapp: null` |
| TC-14-05 | Manual/UI | Tombol "CS promotor" di detail event | Tautan `https://wa.me/62...` muncul hanya bila nomor ada |

### 15 — Komisi platform & pencairan

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-15-01 | Unit/Integration | Order menjadi `paid` | `platform_fee = floor(total × commission_bps / 10000)`, `promoter_net = total − fee` tersimpan |
| TC-15-02 | Integration | Admin ubah tarif komisi | Order lama tidak berubah; order `paid` berikutnya memakai tarif baru |
| TC-15-03 | Integration | Order lama sebelum fitur | `platform_fee = 0`, `promoter_net = total` |
| TC-15-04 | Integration | `POST /admin/promoters/:id/payouts` amount valid | `201`, saldo promotor berkurang, audit `promotor_payout_create` |
| TC-15-05 | Integration | Payout amount `0`/negatif/pecahan | `400 VALIDATION_ERROR` |
| TC-15-06 | Integration | Payout melebihi saldo | `409 INSUFFICIENT_BALANCE` |
| TC-15-07 | Konkurensi | Dua payout bersamaan mendekati total saldo | Tidak overdraw; total payout ≤ `promoter_net` |
| TC-15-08 | Integration | `GET /admin/promoters/:id/payouts` | Riwayat terbaru dulu dengan `created_by_email` |
| TC-15-09 | Integration | Promotor non-approver/promotor lain akses data keuangan | Ditolak |
| TC-15-10 | Integration | Dashboard promotor | Menampilkan `gross_revenue`, `platform_fee`, `net_revenue`, `paid_out`, `balance` benar |

### 16 — Better Auth

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-16-01 | Integration | Login email/password | Session DB + cookie httpOnly + `{ token, role }` |
| TC-16-02 | Integration | Request terproteksi dengan cookie session | Diterima tanpa Bearer |
| TC-16-03 | Integration | Request terproteksi dengan Bearer token login | Diterima (kompatibel scanner) |
| TC-16-04 | Integration | `POST /auth/logout` | Session DB terhapus, cookie dibersihkan, request berikutnya `401` |
| TC-16-05 | Integration | Logout lalu pakai token lama | `401 UNAUTHORIZED` |
| TC-16-06 | Integration | `GET /auth/me` tiap role | Mengembalikan data akun sesuai role |
| TC-16-07 | Integration | User lama hanya punya `users.password_hash` login pertama | Password dimigrasikan ke `accounts`, login berhasil |
| TC-16-08 | Integration | Promotor ditolak admin saat punya session aktif | Request berikutnya ditolak (`401`/`403`) |
| TC-16-09 | Integration | Verifikasi magic link paralel dengan token sama | Tepat satu berhasil |
| TC-16-10 | Manual/UI | Refresh halaman setelah login | Tetap login (cookie httpOnly); tidak ada token auth di `localStorage` |

### 17 — Kelola akun admin/petugas/promotor

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-17-01 | Integration | `GET /admin/users` | Semua akun non-pembeli; non-admin `401`/`403` |
| TC-17-02 | Integration | `POST /admin/users` role `petugas` valid | `201`, status `approved`, bisa login; audit `user_create` |
| TC-17-03 | Integration | Email duplikat | `409 EMAIL_TAKEN` |
| TC-17-04 | Integration | Role tidak dikenal / password < 8 | `400 VALIDATION_ERROR` |
| TC-17-05 | Integration | Reject akun dengan alasan | Status `rejected`, alasan tersimpan, login diblokir `403 ACCOUNT_REJECTED`, audit `user_reject` |
| TC-17-06 | Integration | Reject alasan kosong/spasi | `400 VALIDATION_ERROR` |
| TC-17-07 | Integration | Approve akun rejected | `approved`, alasan `null`, login pulih; audit `user_approve` |
| TC-17-08 | Integration | Admin reject akunnya sendiri | `409 CANNOT_MODIFY_SELF` |
| TC-17-09 | Integration | Approve/reject ID tidak ada/bukan UUID | `404 NOT_FOUND` |
| TC-17-10 | Manual/UI | Tab Users di `/admin` | Daftar akun, form buat, tombol approve/reject dengan alasan berfungsi |

### 18 — Hardening API, i18n, UI states, CI

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-18-01 | Integration | Semua respons API | Header `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, `X-Request-Id` ada |
| TC-18-02 | Integration | Klien mengirim `X-Request-Id` valid | Nilai sama dikembalikan; karakter aneh/terlalu panjang diganti UUID |
| TC-18-03 | Integration | `GET /healthz` | `200 { status: "ok" }` |
| TC-18-04 | Integration | `GET /readyz` saat DB up | `200 { status: "ready" }` |
| TC-18-05 | Integration/Manual | `GET /readyz` saat DB down | `503 { status: "unavailable" }` tanpa detail error |
| TC-18-06 | Manual | Kirim `SIGTERM`/`SIGINT` | Server berhenti menerima koneksi, tutup HTTP + Prisma, exit 0 (paksa 10 dtk bila macet) |
| TC-18-07 | Integration | Body JSON > 256 KB | `413`, tidak diproses |
| TC-18-08 | Unit | `localizeMessage` tanpa `Accept-Language` | Pesan Indonesia |
| TC-18-09 | Unit | `localizeMessage` dengan `Accept-Language: en-US` | Pesan Inggris; kode error tetap sama |
| TC-18-10 | Integration | Error API dengan `Accept-Language: en` | `message` Inggris, `code` tidak berubah |
| TC-18-11 | Manual/UI | Sakelar bahasa ID/EN | Teks berubah, tersimpan di `localStorage` (`ivento-lang`), tetap setelah reload |
| TC-18-12 | Manual/UI | Loading daftar/detail/dashboard | Skeleton tampil dengan label aksesibel `role=status` |
| TC-18-13 | Manual/UI | URL tidak dikenal / event tidak ada | Halaman 404 tampil |
| TC-18-14 | Manual/UI | Error render komponen | ErrorBoundary menampilkan halaman 500 + tombol muat ulang, tanpa stack trace |
| TC-18-15 | Manual/UI | `/uploads/...` direktori/dotfile | Tidak bisa didaftar/diakses |
| TC-18-16 | CI | Push/PR ke `main`/`master` | Job `api-web` dan `scanner` berjalan dan lulus |
| TC-18-17 | Unit/Integration | Env `DB_POOL_MAX`, idle/connection/statement timeout | Terbaca dan diteruskan ke adapter pg |

## 5. Kasus uji tambahan lintas fitur

| ID | Level | Skenario | Ekspektasi |
|---|---|---|---|
| TC-X-01 | Integration | Urutan penuh: event → checkout → mock pay → tiket QR → scan | Tiket terbit, scan pertama `accepted`, scan kedua `used` |
| TC-X-02 | Integration | Pembelian 500 pembeli serentak (k6/load-test) | `taken = 100` dari kuota 100, tidak oversold |
| TC-X-03 | Integration | Data test dibersihkan setelah test | Tidak meninggalkan user/event/order yatim |
| TC-X-04 | Manual | `npm run seed && npm run seed:demo` | Akun seed + event dummy + poster lokal + promotor dummy tersedia |
| TC-X-05 | Manual | Scanner login → pilih event → scan QR → hasil | Alur penuh berjalan di perangkat/emulator |
| TC-X-06 | Manual | Midtrans sandbox nyata + webhook | Pembayaran mengubah order menjadi `paid` dan tiket terbit |

## 6. Yang belum tercakup otomatis

- Kamera nyata dan izin kamera ditolak di HP fisik.
- Pembayaran Midtrans sandbox nyata (yang dites hanya adapter, signature webhook, dan alur mock).
- UI web di browser (skeleton, halaman 404/500, sakelar bahasa, empty state) — saat ini belum ada test komponen/E2E di `apps/web`.
- Graceful shutdown dan `/readyz` saat DB mati — diverifikasi manual.
- Uji dua HP fisik bersamaan dengan satu tiket (yang ada: scan paralel di test API dan scan ulang di perangkat).
