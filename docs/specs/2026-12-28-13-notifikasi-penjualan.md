# Spec Fitur: Set Notification (Pengingat Penjualan)

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | Perluasan di luar PRD (R15 hitung mundur) |
| Tanggal | 2026-12-28 |

## Tujuan
Pembeli bisa menitipkan email pada event yang belum dijual ("Set notification") dan menerima email saat jadwal penjualan event itu mulai.

## Scope
- Termasuk: tabel `event_notifications`, endpoint publik `POST /events/:id/notification`, tombol "Set notification" di detail event untuk event yang belum on sale, job pengingat yang mengirim email saat jadwal penjualan mulai.
- Tidak termasuk (non-goals): double opt-in, unsubscribe link, notifikasi per kategori/tahap, hitungan jumlah pendaftar, pengiriman ke provider email production.

## Perilaku yang harus benar
1. `POST /events/:id/notification` dengan `{ email }` menerima email valid (di-trim, lowercase) dan menyimpannya per event; email sama untuk event sama tidak membuat baris baru (idempotent).
2. Pendaftaran hanya untuk event tayang (`approved` + `published`) yang memiliki jadwal penjualan mendatang dan tidak sedang on sale; selain itu `409 NOT_ON_SALE` (event tidak ada/draft → `404`, email tidak valid → `400`).
3. Detail event menampilkan tombol "Set notification" saat tidak ada kategori yang bisa dibeli dan ada jadwal penjualan mendatang; klik membuka form email, sukses menampilkan pesan konfirmasi.
4. Job pengingat mengirim satu email ke tiap pendaftar saat ada jadwal penjualan event yang `starts_at`-nya sudah lewat, lalu menandai `notified_at`; job berikutnya tidak mengirim ulang.
5. Event yang belum/tidak lagi tayang tidak dikirimi pengingat.

## Acceptance criteria (bisa dites)
- [x] Email valid tersimpan lowercase; kirim dua kali tetap satu baris; email tidak valid → `400`; event tidak ada → `404`.
- [x] Event yang sudah on sale atau tanpa jadwal mendatang → `409`.
- [x] Sebelum `starts_at` jadwal, job tidak mengirim email; setelah lewat, satu email terkirim dan `notified_at` terisi.
- [x] Menjalankan job dua kali tidak menggandakan email.

## Edge case
- Email dengan spasi/huruf besar dinormalisasi.
- Dua request bersamaan dengan email sama: unique constraint + upsert tidak menggandakan.
- Gagal kirim (provider error) mengembalikan `notified_at` ke null agar dicoba lagi.

## Izin & data
- Data yang dibaca/diubah: tabel baru `event_notifications` (migrasi aditif), `events`, `categories`, `sale_windows`, `email_outbox`.
- Siapa yang boleh: publik untuk mendaftar; job internal untuk mengirim.
- Menyentuh data asli/migrasi? ya — migrasi aditif `event_notifications`.

## Rencana verifikasi
- Test otomatis: `apps/api/test/notifications.test.ts` (pendaftaran, validasi, idempotensi, penolakan saat on sale, job kirim sekali).
- Cek manual: buka detail event upcoming, klik "Set notification", isi email, cek baris di DB; ubah jadwal ke masa lalu dan jalankan job, cek log email dev.

## Task
- [x] Task 1 — skema + migrasi `event_notifications`
- [x] Task 2 — endpoint publik + job pengingat
- [x] Task 3 — tombol "Set notification" di detail event
- [x] Task 4 — test otomatis + docs
