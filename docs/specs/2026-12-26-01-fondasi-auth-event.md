# Spec Fitur: Fondasi, Login, dan Kelola Event

| Field | Isi |
|---|---|
| Status | Draft |
| PRD terkait | R8, R9 di `PRD.md` |
| Tanggal | 2026-12-26 |

## Tujuan
Admin bisa login dan mengelola event serta kategori tiket.

## Scope
- Termasuk: scaffold, login, CRUD event dan kategori, daftar event publik
- Tidak termasuk: registrasi publik, reset password

## Perilaku yang harus benar
1. Akun admin dan petugas dibuat lewat seed.
2. Hanya event published yang tampil ke pembeli.
3. Kuota tidak bisa diturunkan di bawah `taken`.
4. Event yang sudah punya pesanan tidak bisa dihapus, hanya disembunyikan.

## Acceptance criteria (bisa dites)
- [ ] Tanpa token: 401; token petugas ke endpoint admin: 403
- [ ] Kuota di bawah `taken` ditolak 409
- [ ] Empty state: tampil "Belum ada event"
- [ ] Error state: gagal memuat menampilkan tombol coba lagi

## Edge case
- Harga atau kuota negatif
- Admin mengubah kuota saat ada pembelian
- Login salah berulang (dibatasi)

## Izin & data
- Data yang dibaca/diubah: users, events, categories
- Siapa yang boleh: admin (kelola), publik (baca event published)
- Menyentuh data asli/migrasi? ya, migrasi skema: berhenti dan minta persetujuan dulu

## Rencana verifikasi
- Test otomatis: auth per peran, batas kuota
- Cek manual: buat event, publish, cek di halaman publik

## Task (usulan, final setelah plan disetujui)
- [ ] Task 1: scaffold monorepo dan docker compose
- [ ] Task 2: skema dan seed
- [ ] Task 3: login dan middleware peran
- [ ] Task 4: API event dan kategori
- [ ] Task 5: halaman admin
- [ ] Task 6: daftar dan detail publik
