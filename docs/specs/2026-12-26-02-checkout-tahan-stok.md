# Spec Fitur: Checkout dan Tahan Stok

| Field | Isi |
|---|---|
| Status | Draft |
| PRD terkait | R1, R2 di `PRD.md` |
| Tanggal | 2026-12-26 |

## Tujuan
Pembeli bisa memesan tiket tanpa mungkin terjadi oversold.

## Scope
- Termasuk: buat pesanan, tahan 10 menit, kedaluwarsa otomatis
- Tidak termasuk: pembayaran (spec 03), waiting room

## Perilaku yang harus benar
1. Stok ditahan dan pesanan dibuat dalam satu transaksi.
2. Maksimal 4 tiket per pesanan.
3. Job tiap 30 detik mengubah pending yang lewat waktu menjadi expired dan mengembalikan stok dalam transaksi yang sama.
4. URL bayar dibuat setelah transaksi selesai.

## Acceptance criteria (bisa dites)
- [ ] 500 request serentak pada kuota 100 menghasilkan maksimal 100 tiket ditahan
- [ ] Pesanan kedaluwarsa mengembalikan stok dalam 1 menit, tepat satu kali
- [ ] Stok kurang: 409 "Tiket habis"
- [ ] Loading: tombol nonaktif selama diproses

## Edge case
- Klik beli dua kali
- qty 0, 5, atau negatif
- Gagal membuat URL bayar: pesanan dibatalkan (expired) dan stok kembali
- Job jalan bersamaan dengan pembayaran

## Izin & data
- Data yang dibaca/diubah: categories.taken, orders
- Siapa yang boleh: publik, dengan rate limit (bisa diatur untuk load test)
- Menyentuh data asli/migrasi? ya, migrasi skema: berhenti dan minta persetujuan dulu

## Rencana verifikasi
- Test otomatis: konkurensi pada PostgreSQL asli, job kedaluwarsa dijalankan dua kali
- Cek manual: jalankan skrip k6 dengan pembayaran mock

## Task (usulan, final setelah plan disetujui)
- [ ] Task 1: skema orders
- [ ] Task 2: endpoint pesanan
- [ ] Task 3: job kedaluwarsa
- [ ] Task 4: halaman checkout
- [ ] Task 5: skrip k6
