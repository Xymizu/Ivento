# Spec Fitur: Halaman Publik Lengkap, Pencarian/Filter, Hitung Mundur, Share

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R13, R14, R15 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Pembeli bisa mencari dan memfilter event berdasarkan kata kunci, kota, tanggal, dan kategori, membuka halaman detail lengkap (banner, deskripsi, lineup, jadwal, venue/peta, FAQ, share), serta melihat hitung mundur penjualan dan batas bayar berdasarkan waktu server.

## Scope
- Termasuk: field detail event (deskripsi, kota, kategori, alamat venue, URL peta, lineup, jadwal, FAQ), filter `GET /events` (`q`, `city`, `date_from`, `date_to`, `category`), metadata opsi filter, `server_time` di detail event dan order, hitung mundur di web, tombol share, form edit detail event untuk promotor (draft/rejected) dan admin.
- Tidak termasuk (non-goals fase ini): jadwal penjualan per tahap/presale (fase 4), kode promo (fase 4), peta interaktif berbayar/embed khusus, full-text search tingkat lanjut, upload banner terpisah (banner memakai poster event).

## Perilaku yang harus benar
1. `GET /events` hanya mengembalikan event `approved` + `published`; filter:
   - `q` mencari (case-insensitive) di nama, venue, kota, deskripsi, lineup.
   - `city` dan `category` cocok case-insensitive dengan `city` dan `category_label`.
   - `date_from`/`date_to` berupa ISO datetime dengan offset, memfilter `starts_at` inklusif; format salah → `400`.
   - Response menyertakan `filters: { cities, categories }` dari seluruh event tayang (bukan hanya hasil filter) untuk opsi UI.
2. `GET /events/:id` mengembalikan field detail lengkap (field kosong bernilai `null`; `faq` array kosong bila belum ada) dan `server_time` ISO.
3. `GET /orders/:access_token` mengembalikan `server_time` ISO.
4. Detail event di web menampilkan banner (poster), deskripsi, lineup, jadwal, alamat/tautan peta venue, FAQ, dan tombol share (Web Share API; fallback salin tautan).
5. Beranda web punya input pencarian, pilih kota, pilih kategori, tanggal dari/sampai, tombol terapkan/reset, dan empty state saat kombinasi tidak menghasilkan event.
6. Hitung mundur penjualan (menuju `starts_at`) di detail event dan batas bayar (`expires_at`) di halaman order dihitung dari selisih waktu server, bukan jam klien. Kategori berstatus `upcoming` juga menampilkan hitung mundur menuju `starts_at` jadwal penjualan terdekat (berbasis `server_time`).
7. Promotor bisa mengisi field detail pada event draft/rejected; admin bisa mengisi field detail pada event mana pun.

## Acceptance criteria (bisa dites)
- [x] Filter `city=jakarta` case-insensitive mengembalikan event Jakarta saja; kategori dan tanggal memfilter dengan benar; kombinasi kosong mengembalikan `events: []`.
- [x] Event draft/published=false tidak muncul walau cocok dengan filter.
- [x] `q` menemukan event berdasarkan nama/kota/venue/deskripsi/lineup.
- [x] `GET /events/:id` berisi field detail + `faq` + `server_time`; `GET /orders/:token` berisi `server_time`.
- [x] Input tanggal tidak valid → `400 VALIDATION_ERROR`.
- [x] Meta `filters.cities` dan `filters.categories` tetap berisi semua opsi event tayang meski filter aktif.
- [x] Form edit promotor/admin menyimpan field detail dan FAQ (`Pertanyaan | Jawaban` per baris) lalu tampil di halaman publik.

## Edge case
- Filter tanggal hanya salah satu (`date_from` saja atau `date_to` saja).
- `date_from` > `date_to` → hasil kosong atau `400`; dipilih `400 VALIDATION_ERROR`.
- FAQ kosong disimpan `null` dan dikembalikan `[]`.
- Event yang sudah lewat waktu mulai menampilkan "Event sudah dimulai" pada hitung mundur.
- `navigator.share` tidak tersedia atau dibatalkan pengguna: fallback salin tautan; pembatalan tidak dianggap error.

## Izin & data
- Data yang dibaca/diubah: `events` (kolom detail baru), `orders` (hanya baca untuk `server_time`), `categories`.
- Siapa yang boleh: publik untuk baca; promotor untuk event miliknya (draft/rejected); admin untuk semua event.
- Menyentuh data asli/migrasi? ya — migrasi aditif berupa kolom nullable baru + index.

## Rencana verifikasi
- Test otomatis: test API baru untuk filter/pencarian, isolasi event belum tayang, detail + `server_time`, validasi tanggal, `server_time` order, dan field detail lewat API promotor/admin.
- Cek manual: buka beranda, cari/filter, buka detail event, tekan share, buat order lalu lihat hitung mundur batas bayar.

## Task
- [x] Task 1: skema + migrasi aditif
- [x] Task 2: API filter/pencarian, field detail, `server_time`
- [x] Task 3: UI beranda (filter), detail lengkap, hitung mundur, share, form detail promotor/admin
- [x] Task 4: test otomatis + verifikasi
