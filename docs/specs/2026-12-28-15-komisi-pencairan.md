# Spec Fitur: Komisi Platform, Pencairan, dan Dashboard Penghasilan

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | Perluasan di luar PRD (finansial promotor) |
| Tanggal | 2026-12-28 |

## Tujuan
Platform memegang pembayaran (midtrans/mock), memotong komisi per order lunas, mencatat pencairan manual ke promotor, dan menampilkan pendapatan bersih serta saldo di dashboard promotor.

## Scope
- Termasuk: `users.commission_bps` (default 10%), snapshot `platform_fee` dan `promoter_net` di order saat lunas, tabel `promoter_payouts`, admin ubah komisi + catat payout, kartu penghasilan di dashboard promotor.
- Tidak termasuk (non-goals): split/disbursement otomatis Midtrans, pengajuan payout oleh promotor, refund otomatis, pajak/faktur.

## Perilaku yang harus benar
1. Saat order menjadi `paid` (dari `pending`, `expired`, atau `needs_review`), `platform_fee = floor(total * commission_bps / 10000)` dan `promoter_net = total - platform_fee` disimpan di order. Perubahan komisi setelahnya tidak mengubah order lama.
2. Order `paid` yang sudah ada sebelum migrasi tidak dipotong: `platform_fee = 0`, `promoter_net = total`.
3. Admin bisa mengubah `commission_percent` per promotor (0–100) lewat `PATCH /admin/promoters/:id/commission`.
4. Admin mencatat payout lewat `POST /admin/promoters/:id/payouts`; nominal wajib > 0 dan tidak boleh melebihi saldo (total `promoter_net` − total payout). Dua payout bersamaan tidak boleh overdraw.
5. `GET /admin/promoters` menyertakan `commission_percent`, `net_revenue`, `paid_out`, `balance`; `GET /admin/promoters/:id/payouts` mengembalikan riwayat payout.
6. `GET /promotor/dashboard` menyertakan `totals.platform_fee`, `totals.promoter_net`, dan `payouts.paid_out`, `payouts.balance`. Filter event berlaku untuk omzet/komisi/net; `payouts` selalu total akun promotor.

## Acceptance criteria (bisa dites)
- [x] Order lunas 200.000 dengan komisi 10% → `platform_fee = 20000`, `promoter_net = 180000`; setelah komisi diubah ke 5%, order lama tetap dan order baru memakai 5%.
- [x] Payout melebihi saldo → `409 INSUFFICIENT_BALANCE`.
- [x] Dua payout bersamaan sebesar saldo penuh → hanya satu berhasil.
- [x] Dashboard promotor menampilkan gross, fee, net, paid_out, balance yang cocok.

## Edge case
- Event tanpa promotor: `commission_bps` dianggap 0, `promoter_net = total` (tidak masuk dashboard promotor).
- Promotor `rejected`/`pending` tetap bisa dicatat payout bila punya saldo.
- Order `paid` lama di-backfill net = total.

## Izin & data
- Data yang diubah: kolom baru `users.commission_bps`, `orders.platform_fee`, `orders.promoter_net`, tabel `promoter_payouts` (migrasi aditif).
- Hanya admin yang boleh ubah komisi dan mencatat payout; promotor hanya melihat dashboard miliknya.

## Rencana verifikasi
- Test otomatis: snapshot fee saat paid, perubahan tarif, payout overdraw & konkurensi, dashboard, otorisasi.
- Cek manual: admin ubah komisi & catat payout di tab Promotor; promotor lihat kartu penghasilan.

## Task
- [x] Task 1 — skema + migrasi + snapshot fee di order
- [x] Task 2 — API admin komisi/payout + dashboard promotor
- [x] Task 3 — UI dashboard promotor + tab promotor admin
- [x] Task 4 — test, docs, README
