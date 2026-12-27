# Spec Fitur: Dashboard Penjualan Promotor & Export CSV

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R20, R21 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Promotor bisa memantau tiket terjual, pendapatan, grafik pendapatan harian, dan jumlah check-in untuk event miliknya, serta mengunduh daftar peserta (per tiket) ke CSV untuk dipakai di pintu. Data promotor lain tidak pernah ikut.

## Keputusan aturan
- Hanya order berstatus `paid` yang dihitung untuk tiket terjual, pendapatan, grafik harian, dan CSV. Order `pending`, `expired`, `needs_review` diabaikan.
- `tickets_sold` = jumlah `qty` order paid; `revenue` = jumlah `total` order paid (sudah setelah diskon); `check_ins` = jumlah tiket order paid yang `used_at`-nya terisi.
- Grafik harian dikelompokkan per tanggal kalender WIB (`Asia/Jakarta`) dari `paid_at`, hanya berisi hari yang punya penjualan, urut tanggal naik. Tiap item: `date` (`YYYY-MM-DD`), `tickets_sold`, `revenue`.
- Filter `event_id` opsional: tanpa filter agregasi semua event milik promotor; dengan event milik promotor lain/tidak ada → `404`. Auth wajib role `promotor`.
- CSV berisi satu baris per tiket dari order paid pada event tersebut, dengan kolom: `nama, email, kategori, tiket_ke, order_id, total_bayar, lunas_pada, status_checkin, waktu_checkin, gate`. Waktu dalam ISO 8601 UTC (kosong bila belum check-in); `status_checkin` = `sudah`/`belum`.
- Semua sel CSV yang diawali `=`, `+`, `-`, `@` (setelah trim spasi awal) diberi awalan `'` untuk mencegah formula injection, lalu di-escape sesuai CSV (kutip ganda jika mengandung koma/kutip/baris baru).
- Endpoint CSV merespons `text/csv; charset=utf-8` dengan `Content-Disposition: attachment`.

## Scope
- Termasuk: kolom index pendukung agregasi (`orders(category_id, status, paid_at)`, `orders(status, paid_at)`, `tickets(used_at)`); `GET /promotor/dashboard?event_id=`; `GET /promotor/events/:id/participants.csv`; UI ringkasan + grafik batang harian sederhana + filter event + tombol unduh CSV di dashboard promotor.
- Tidak termasuk (non-goals): grafik real-time push/websocket (cukup fetch saat buka/filter), export Excel/PDF, laporan lintas promotor/admin, filter rentang tanggal, agregasi pendapatan per promo/kategori (bisa menyusul), perubahan data order.

## Perilaku yang harus benar
1. `GET /promotor/dashboard` tanpa token → `401`; role selain promotor → `403`. Promotor hanya melihat angka event miliknya sendiri.
2. Tanpa `event_id`: total gabungan semua event promotor. Dengan `event_id` milik promotor lain atau UUID tidak ada → `404 NOT_FOUND`. Dengan `event_id` bukan UUID valid → `400 VALIDATION_ERROR`.
3. Order paid dihitung tepat sekali sesuai `qty` dan `total`; order belum lunas/kedaluwarsa/needs_review tidak dihitung. Check-in dihitung per tiket yang sudah dipindai.
4. `GET /promotor/events/:id/participants.csv`: event promotor lain/tidak ada → `404`; sukses mengembalikan CSV hanya peserta event tersebut (order paid), satu baris per tiket.
5. Nilai pembeli berbahaya (mis. `=1+1`, `+cmd`, `-x`, `@SUM`) tidak dieksekusi sebagai formula saat CSV dibuka; teks aslinya tetap terbaca setelah awalan `'`.
6. UI dashboard promotor menampilkan ringkasan (tiket terjual, pendapatan, check-in), grafik batang harian, pilihan filter event, dan tombol unduh CSV untuk event terpilih.

## Acceptance criteria (bisa dites)
- [x] Dashboard menghitung tiket terjual, pendapatan (setelah diskon), dan check-in dengan benar; order non-paid tidak ikut.
- [x] Agregasi harian memakai tanggal WIB dan terurut naik.
- [x] Filter event milik sendiri bekerja; event promotor lain → `404`; tanpa `event_id` menggabungkan seluruh event sendiri.
- [x] Promotor B tidak melihat angka/CSV promotor A; tanpa token `401`, role lain `403`.
- [x] CSV berisi header + baris per tiket order paid event itu saja, dengan status check-in dan gate.
- [x] Nama/email berawalan formula dinetralkan dengan awalan `'` dan escaping CSV tetap valid.

## Edge case
- Event tanpa penjualan paid: totals nol, `daily` array kosong, CSV hanya header.
- Tiket sudah check-in lebih dari sekali: `used_at`/gate terakhir dari baris tiket, tetap satu baris CSV.
- Banyak tiket dalam satu order: CSV satu baris per tiket, total_bayar order dicantumkan di tiap baris (dokumentasikan di header/README).
- `paid_at` null pada order paid (data lama): gunakan `created_at`? Tidak ada fallback; order paid hasil alur normal selalu punya `paid_at`; agregasi harian mengabaikan baris dengan `paid_at` null agar tidak error.
- Nama/email mengandung koma, kutip ganda, baris baru: di-escape sesuai RFC 4180.
- `event_id` query berupa string kosong dianggap tidak ada filter.

## Izin & data
- Data yang dibaca: `orders`, `tickets`, `categories`, `events` (read-only).
- Siapa yang boleh: promotor approved untuk event miliknya sendiri.
- Menyentuh data asli/migrasi? ya — migrasi aditif berupa index baru (tanpa ubah data), minta persetujuan dulu.

## Rencana verifikasi
- Test otomatis: dashboard totals/harian/filter/otorisasi/IDOR; CSV isi, escaping formula, otorisasi/IDOR; agregasi hanya paid.
- Cek manual: login promotor, pilih event, lihat ringkasan + grafik, unduh CSV dan buka di spreadsheet.

## Task
- [x] Task 1: index + migrasi aditif
- [x] Task 2: endpoint dashboard + agregasi SQL
- [x] Task 3: endpoint export CSV + escaping aman
- [x] Task 4: UI ringkasan, grafik harian, filter, unduh CSV
- [x] Task 5: test otomatis + verifikasi
