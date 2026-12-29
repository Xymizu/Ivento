# Spec Fitur: Kelola Akun Admin, Petugas, dan Promotor

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R32 di `PRD.md` |
| Tanggal | 2026-12-28 |

## Tujuan
Admin bisa menambah akun operasional (admin/petugas/promotor) dan mengubah status approve/reject akun langsung dari dashboard, dengan jejak audit.

## Scope
- Termasuk:
  - `GET /admin/users` daftar semua akun non-pembeli.
  - `POST /admin/users` membuat akun `admin`/`petugas`/`promotor` langsung `approved`.
  - `POST /admin/users/:id/approve` dan `POST /admin/users/:id/reject` (alasan wajib).
  - Tab "Users" di dashboard admin + audit log `user_create`, `user_approve`, `user_reject`.
- Tidak termasuk: hapus akun, reset password, ubah role, kelola akun pembeli, impersonasi.

## Perilaku yang harus benar
1. Hanya admin yang bisa mengakses endpoint kelola akun; tanpa token `401`, role lain `403`.
2. Akun baru langsung bisa login dan tercatat `approved`; email unik (case-insensitive, trim).
3. Reject menyimpan alasan dan memblokir login (`403 ACCOUNT_REJECTED`); approve mengosongkan alasan dan memulihkan login.
4. Admin tidak bisa menolak akunnya sendiri (`409 CANNOT_MODIFY_SELF`).
5. Setiap aksi sukses tercatat di `audit_logs` dengan aktor, objek user, dan metadata yang relevan.

## Acceptance criteria (bisa dites)
- [x] `GET /admin/users` mengembalikan akun non-pembeli; non-admin ditolak `401`/`403`.
- [x] `POST /admin/users` membuat akun approved yang bisa dipakai login; email duplikat `409 EMAIL_TAKEN`.
- [x] Reject dengan alasan mengubah status dan memblokir login; alasan kosong `400`; approve memulihkan akses.
- [x] Reject akun sendiri `409 CANNOT_MODIFY_SELF`; user tidak ada `404 NOT_FOUND`.
- [x] Audit `user_create`, `user_approve`, `user_reject` tersimpan dengan aktor yang benar.
- [x] Tab Users di dashboard admin bisa membuat, menyetujui, dan menolak akun.

## Edge case
- Email beda kapital/spasi dinormalisasi lowercase + trim.
- Role yang diterima hanya `admin`, `petugas`, `promotor`.
- Reject akun yang sudah rejected tetap mengubah alasan; approve akun yang sudah approved idempoten.
- ID bukan UUID atau tidak ada diperlakukan `404 NOT_FOUND`.

## Izin & data
- Data yang dibaca/diubah: `users`, `accounts`, `audit_logs`.
- Siapa yang boleh: hanya role `admin`.
- Menyentuh data asli/migrasi? Tidak ada migrasi skema.

## Rencana verifikasi
- Test otomatis `admin-users.test.ts`: list, create, duplikat, reject + blokir login, approve, self-reject, akses non-admin, audit.
- Cek manual: buka `/admin` → tab Users, buat petugas, reject dengan alasan, coba login, approve lagi, lihat audit log.

## Task
- [x] Endpoint `/admin/users` (list, create, approve, reject) + validasi + audit.
- [x] Test otomatis `admin-users.test.ts`.
- [x] UI tab Users di dashboard admin.
