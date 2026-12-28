# Spec Fitur: Kontak CS Promotor

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | Perluasan di luar PRD (dukungan pembeli) |
| Tanggal | 2026-12-28 |

## Tujuan
Promotor wajib memberikan nomor WhatsApp customer service saat mendaftar, dan pembeli bisa menghubungi CS promotor dari halaman detail event.

## Scope
- Termasuk: kolom `contact_wa` di akun promotor, validasi + normalisasi nomor saat registrasi, tampilan tombol ikon WA "CS promotor" di detail event.
- Tidak termasuk (non-goals): form laporan ke platform, inbox tiket keluhan, ubah kontak dari dashboard promotor (menyusul bila perlu).

## Perilaku yang harus benar
1. `POST /auth/register/promotor` wajib menyertakan `contact_wa`; nomor `08xx`, `628xx`, atau `+628xx` (boleh spasi/strip) dinormalisasi ke `62...`.
2. Nomor tidak valid atau kosong → `400 VALIDATION_ERROR`.
3. `GET /events` dan `GET /events/:id` menyertakan `contact_whatsapp` dari promotor event (atau `null`).
4. Detail event menampilkan tombol dengan ikon WhatsApp "CS promotor" yang membuka `https://wa.me/<nomor>` di tab baru, hanya jika nomor tersedia.

## Acceptance criteria (bisa dites)
- [x] Registrasi promotor tanpa `contact_wa` → `400`; dengan `081234567890` tersimpan `6281234567890`.
- [x] Event milik promotor dengan kontak mengembalikan `contact_whatsapp` di API publik.

## Edge case
- Input dengan spasi/strip/`+62` tetap diterima dan disimpan konsisten `62...`.
- Event milik promotor lama tanpa nomor → `contact_whatsapp: null`, tombol tidak tampil.

## Izin & data
- Data yang dibaca/diubah: kolom baru `users.contact_wa` (nullable, migrasi aditif), respons event publik.
- Siapa yang boleh: publik mendaftar promotor; publik melihat kontak pada event tayang.

## Rencana verifikasi
- Test otomatis: registrasi promotor dengan/tanpa `contact_wa`.
- Cek manual: daftar promotor dengan nomor WA, setujui, buat event, buka detail → tombol CS promotor muncul.

## Task
- [x] Task 1 — kolom `contact_wa` + validasi registrasi
- [x] Task 2 — tampilkan kontak di API publik & detail event
- [x] Task 3 — test + docs
