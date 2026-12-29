# Spec Fitur: Object Storage Poster (Cloudflare R2)

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R17 di `PRD.md` |
| Tanggal | 2026-12-29 |

## Tujuan
Poster event disimpan di Cloudflare R2 (S3-compatible) saat `STORAGE_DRIVER=r2`, sehingga tidak bergantung pada disk lokal server.

## Scope
- Termasuk: adapter penyimpanan di `apps/api/src/uploads.ts` (`local` default untuk dev/test, `r2` untuk Cloudflare R2), validasi env R2 saat start, upload poster promotor/admin dan seed demo ke R2, penyajian poster dari R2 lewat API (`GET /media/posters/:file`).
- Tidak termasuk (non-goals fitur ini): migrasi poster lama dari disk, upload langsung dari browser (presigned URL), CDN/cache custom, hapus file otomatis dari R2.

## Perilaku yang harus benar
1. `STORAGE_DRIVER=local` (default) tetap menulis ke `UPLOAD_DIR` dan mengembalikan `/uploads/<file>` seperti sebelumnya.
2. `STORAGE_DRIVER=r2` mengunggah ke `posters/<uuid>.<ext>` dengan `Content-Type` hasil magic bytes; URL poster `/media/posters/<uuid>.<ext>` di-stream API dari R2 (bucket tidak perlu Public Access; `r2.dev` tidak dipakai).
3. Kredensial hanya di env server (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`); API gagal start bila driver `r2` dan salah satu kosong.
4. Validasi ukuran (2 MB), magic bytes, dan kecocokan Content-Type tetap berjalan sebelum upload ke R2.
5. Kegagalan R2 menjadi `502 STORAGE_UNAVAILABLE` tanpa membocorkan detail kredensial.

## Acceptance criteria (bisa dites)
- [x] Test lokal (`STORAGE_DRIVER` default) tetap lulus: upload mengembalikan `/uploads/...` dan file bisa diambil.
- [x] Test adapter R2 (client di-mock): request `PutObject` berisi bucket, key `posters/...`, `ContentType`, dan URL hasil `/media/posters/<uuid>.<ext>`.
- [x] `GET /media/posters/:file` mengembalikan isi objek R2 dengan `Content-Type`/cache, dan `404` bila objek tidak ada.
- [x] Test adapter R2: error jaringan menjadi `502 STORAGE_UNAVAILABLE`.
- [x] Env `r2` tanpa field wajib ditolak saat start.

## Edge case
- Upload gagal tidak membuat record `media_assets` (record dibuat setelah upload sukses).
- Poster lama ber-URL `/uploads/...` dan URL `/media/posters/...` sama-sama valid di `posterUrlSchema`; URL `r2.dev` lama tetap valid sebagai URL http.

## Izin & data
- Data yang dibaca/diubah: `media_assets`, objek di bucket R2 (prefix `posters/`), env server.
- Siapa yang boleh: promotor approved & admin (endpoint upload yang sudah ada).
- Menyentuh data asli/migrasi? Tidak.

## Rencana verifikasi
- Test otomatis: `apps/api/test/r2-storage.test.ts` + seluruh suite API.
- Cek manual: isi env R2 di `.env`, set `STORAGE_DRIVER=r2`, upload poster dari `/promotor` atau `/admin`, pastikan URL `/media/posters/<uuid>.<ext>` bisa dibuka.

## Task
- [x] Task 1: env + adapter R2 di `uploads.ts` + mapping error + test adapter
- [x] Task 2: seed demo memakai adapter + update `.env.example` dan dokumen
