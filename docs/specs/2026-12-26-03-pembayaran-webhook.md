# Spec Fitur: Pembayaran dan Webhook

| Field | Isi |
|---|---|
| Status | Draft |
| PRD terkait | R3, R4 di `PRD.md` |
| Tanggal | 2026-12-26 |

## Tujuan
Pesanan menjadi lunas hanya dari notifikasi pembayaran yang sah.

## Scope
- Termasuk: Snap sandbox, webhook, penanganan bayar terlambat
- Tidak termasuk: refund, pembayaran asli

## Perilaku yang harus benar
1. Signature diverifikasi: SHA512(order_id + status_code + gross_amount + server key).
2. Nominal harus sama dengan total pesanan.
3. Hanya `settlement`, atau `capture` dengan fraud_status `accept`, yang dianggap lunas.
4. Lunas saat pending: status paid dan tiket terbit dalam satu transaksi.
5. Lunas saat expired: tahan ulang stok; berhasil maka paid, gagal maka needs_review.
6. Masa bayar di Midtrans diset 10 menit.

## Acceptance criteria (bisa dites)
- [ ] Webhook sama 3 kali menghasilkan tepat satu set tiket
- [ ] Signature atau nominal salah: ditolak, status tidak berubah
- [ ] Bayar terlambat: tiket terbit jika stok ada, jika habis needs_review
- [ ] Halaman pesanan menampilkan "Memverifikasi pembayaran" sampai status berubah

## Edge case
- Dua webhook tiba bersamaan
- order_id tidak dikenal
- Status deny/cancel/expire: stok kembali sekali
- Redirect browser bukan bukti lunas

## Izin & data
- Data yang dibaca/diubah: orders, categories.taken, tickets
- Siapa yang boleh: Midtrans (diverifikasi signature)
- Menyentuh data asli/migrasi? ya, memakai tabel tickets (spec 04 Task 1 dikerjakan lebih dulu): minta persetujuan migrasi

## Rencana verifikasi
- Test otomatis: signature, idempotensi, bayar terlambat
- Cek manual: bayar di sandbox lewat URL tunnel publik

## Task (usulan, final setelah plan disetujui)
- [ ] Task 1: adapter pembayaran (mock dan Midtrans)
- [ ] Task 2: webhook
- [ ] Task 3: bayar terlambat
- [ ] Task 4: halaman status
