# Spec Fitur: Akun, Peran, Approval, Audit Log Dasar

| Field | Isi |
|---|---|
| Status | Disetujui |
| PRD terkait | R11, R16, R23, R25 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Pembeli bisa login opsional lewat magic link, promotor bisa mendaftar dan menunggu persetujuan admin, dan aksi approval tercatat di audit log.

## Scope
- Termasuk: magic link pembeli (outbox dev), registrasi promotor, approval/reject promotor oleh admin, audit log approval, halaman login pembeli dan daftar promotor di admin.
- Tidak termasuk (non-goals fase ini): Google OAuth, halaman "Tiket Saya" (fase 5), dashboard promotor (fase 2), e-tiket email (fase 5), audit log untuk semua aksi admin (fase 7), reset password.

## Perilaku yang harus benar
1. Checkout guest tetap bisa tanpa login.
2. `POST /auth/magic-link/request` selalu membalas pesan netral; di luar production menyertakan `dev_link` untuk kemudahan dev.
3. Magic link hanya bisa dipakai sekali dan kedaluwarsa 15 menit.
4. Promotor yang mendaftar berstatus `pending`; belum bisa login sampai admin menyetujui.
5. Admin bisa melihat daftar promotor dan menyetujui/menolak dengan alasan.
6. Approval/reject promotor tercatat di `audit_logs` dengan aktor admin.

## Acceptance criteria (bisa dites)
- [ ] Verifikasi magic link menghasilkan token pembeli; verifikasi kedua kalinya ditolak.
- [ ] Email tidak terdaftar tetap mendapat respons netral dan tidak membocorkan apakah email ada.
- [ ] Promotor pending gagal login; setelah disetujui bisa login dan `GET /auth/me` mengembalikan role `promotor`.
- [ ] Promotor yang ditolak tidak bisa login dan alasan penolakan tersimpan.
- [ ] Endpoint approval hanya bisa diakses admin (petugas/pembeli ditolak 403).
- [ ] Audit log berisi aksi dan aktor admin saat approve/reject.

## Edge case
- Permintaan magic link berulang untuk email sama.
- Token magic link salah, kedaluwarsa, atau sudah dipakai.
- Email promotor sudah dipakai akun lain.
- Promotor reject lalu diapprove lagi.

## Izin & data
- Data yang dibaca/diubah: `users`, `buyers`, `magic_link_tokens`, `email_outbox`, `audit_logs`.
- Siapa yang boleh: publik untuk request magic link/registrasi promotor; admin untuk approval; pemilik token untuk verifikasi.
- Menyentuh data asli/migrasi? ya — migrasi aditif sudah disetujui.

## Rencana verifikasi
- Test otomatis: test API baru untuk magic link, registrasi/approval promotor, role, audit log.
- Cek manual: daftar promotor di `/promotor/register`, setujui di `/admin`, login magic link di `/buyer/login`.

## Task
- [x] Task 1: skema + migrasi
- [x] Task 2: endpoint auth & approval + audit helper
- [x] Task 3: UI login pembeli, registrasi promotor, approval admin
- [x] Task 4: test otomatis + verifikasi
