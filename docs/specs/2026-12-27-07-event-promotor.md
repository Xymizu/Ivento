# Spec Fitur: Event Milik Promotor, Approval, Upload Poster, Petugas per Event

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R17, R22, R23 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Promotor bisa membuat event miliknya sebagai draft, mengunggah poster, mengajukan publish, dan menugaskan petugas; admin menyetujui event sebelum tayang dan petugas hanya bisa scan event yang ditugaskan.

## Scope
- Termasuk: kepemilikan event oleh promotor, status draft/pending_review/approved/rejected, upload poster ke disk lokal, approval/reject event oleh admin, penugasan petugas per event, daftar event scanner sesuai penugasan.
- Tidak termasuk (non-goals fase ini): jadwal penjualan/promo (fase 4), dashboard penjualan (fase 6), kategori tiket oleh promotor, object storage, edit event yang sudah disetujui (harus lewat admin dulu bila perlu).

## Perilaku yang harus benar
1. Promotor hanya melihat dan mengubah event miliknya sendiri; event promotor lain diperlakukan seperti tidak ada (`404`).
2. Event baru dari promotor berstatus `draft` dan tidak tayang ke publik.
3. Promotor bisa mengunggah poster (PNG/JPEG/WebP, maks 2 MB); file disimpan di disk lokal dan URL-nya bisa dipakai event.
4. `POST /promotor/events/:id/submit` mengubah draft/rejected menjadi `pending_review`; event `pending_review`/`approved` tidak bisa diedit promotor.
5. Admin melihat antrean `pending_review`, bisa approve (status `approved`, `published=true`, `published_at` terisi) atau reject dengan alasan (status `rejected`, tidak tayang).
6. Hanya event `published=true` dan berstatus `approved` yang tampil di endpoint publik.
7. Promotor dan admin bisa menetapkan daftar petugas per event; user yang ditugaskan harus role `petugas` dan approved.
8. Petugas hanya bisa melihat event yang ditugaskan padanya di scanner dan ditolak `403` saat scan event yang bukan tugasnya; admin tetap boleh scan semua event approved.
9. Approval/reject event dan perubahan petugas tercatat di audit log.

## Acceptance criteria (bisa dites)
- [ ] Event draft promotor tidak muncul di `GET /events` dan `GET /events/:id`.
- [ ] Promotor lain mendapat `404` saat GET/PATCH/submit/staff event bukan miliknya.
- [ ] Submit mengubah status ke `pending_review`; approve admin membuat event tampil publik; reject menyimpan alasan dan tetap tidak tampil.
- [ ] Upload file gambar valid mengembalikan URL `/uploads/...` yang bisa diakses; tipe tidak didukung `400`, terlalu besar `413`.
- [ ] Petugas yang tidak ditugaskan mendapat `403` saat `POST /scan`; setelah ditugaskan berhasil; daftar `/scan/events` hanya berisi event tugasnya.
- [ ] Approve/reject event dan update staff tercatat di `audit_logs`.

## Edge case
- Daftar staff kosong menghapus semua penugasan.
- ID staff duplikat dalam satu request diabaikan.
- User non-petugas atau pending ditolak saat dijadikan staff.
- Event rejected diedit lalu submit ulang.
- File upload dengan ekstensi/Content-Type palsu ditolak lewat pemeriksaan magic bytes.

## Izin & data
- Data yang dibaca/diubah: `events`, `event_staff`, `media_assets`, `users`, `audit_logs`, file di folder upload lokal.
- Siapa yang boleh: promotor approved untuk event miliknya; admin untuk approval dan semua event; petugas hanya scan event yang ditugaskan.
- Menyentuh data asli/migrasi? ya — migrasi aditif, status event lama di-backfill dari `published`.

## Rencana verifikasi
- Test otomatis: test API baru untuk kepemilikan/IDOR, submit/approval, upload, staff, scan otorisasi, audit log; test scanner diperbarui.
- Cek manual: login promotor `/promotor`, buat event, upload poster, submit; admin setujui di `/admin`; petugas melihat event di scanner.

## Task
- [x] Task 1: skema + migrasi aditif
- [x] Task 2: endpoint promotor, upload, approval admin, staff, dan otorisasi scan
- [x] Task 3: UI dashboard promotor, antrean approval admin, scanner memakai event sesuai penugasan
- [x] Task 4: test otomatis + verifikasi
