# Spec Fitur: Jadwal Penjualan per Kategori & Kode Promo

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R18, R19 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Promotor bisa mengatur tahap penjualan (mis. presale/reguler) dengan rentang waktu dan harga per tahap untuk tiap kategori tiket, serta membuat kode promo yang memotong total pesanan sesuai aturan kuota dan masa berlaku. Pembeli hanya bisa checkout saat tahap penjualan aktif dan bisa memasukkan kode promo di checkout.

## Keputusan aturan
- Promo milik promotor; kode unik per promotor (case-insensitive, disimpan uppercase). Promo bisa dibatasi ke satu event (`event_id`) atau berlaku untuk semua event milik promotor (`event_id = null`).
- Satu order hanya bisa memakai satu kode promo (tidak digabung).
- Diskon `percent` (1–100) dihitung `floor(harga × qty × value / 100)`; `fixed` = `min(value, harga × qty)`; total minimal 0. Harga satuan, diskon, tahap, dan promo disimpan di order saat checkout agar total tidak berubah.
- `max_uses` dicek dan kuota dipesan lewat UPDATE bersyarat di transaksi yang sama dengan tahan stok. Kuota promo **dikembalikan** saat order pending kedaluwarsa. Jika pembayaran terlambat datang setelah order expired, server mencoba menahan ulang stok dan kuota promo; bila salah satu tidak tersedia, order menjadi `needs_review` (tidak pernah melebihi `max_uses`).
- Kategori tanpa jadwal penjualan tetap memakai harga kategori dan selalu bisa dibeli (kompatibel dengan data lama). Jika kategori punya jadwal, checkout hanya boleh saat ada tahap aktif (`starts_at <= now < ends_at`) dan memakai harga tahap tersebut.
- Waktu aktif dihitung dari `now()` database (server), bukan jam klien.

## Scope
- Termasuk: tabel `sale_windows` dan `promo_codes`; kolom order `unit_price`, `discount`, `promo_code_id`, `sale_window_id`; CRUD jadwal penjualan per kategori milik promotor; CRUD promo milik promotor; validasi & penerapan di checkout; pengembalian kuota promo saat kedaluwarsa; tampilan jadwal di halaman publik dan form di dashboard promotor; input kode promo di checkout; tampilan diskon di halaman order.
- Tidak termasuk (non-goals): promo khusus admin, promo bertingkat/stacking, promo per kategori tiket, flash sale otomatis, refund pembatalan order paid, laporan pendapatan/pemakaian promo (fase 6).

## Perilaku yang harus benar
1. Promotor hanya bisa mengelola jadwal untuk kategori pada event miliknya dan promo miliknya; resource milik promotor lain → `404`.
2. Jadwal kategori: `starts_at < ends_at`, harga integer >= 0, tidak boleh tumpang tindih dengan jadwal lain pada kategori yang sama → `400`.
3. Checkout (`POST /orders`) menerima `promo_code` opsional:
   - kategori beralas jadwal tanpa tahap aktif → `409 SALE_WINDOW_CLOSED`;
   - kode tidak ada/tidak aktif/untuk event lain/untuk promotor lain/di luar masa berlaku → `400 PROMO_INVALID`;
   - kuota promo habis → `409 PROMO_EXHAUSTED`;
   - promo valid → total = harga tahap/kategori × qty − diskon, `used_count` naik bersyarat.
4. `GET /orders/:access_token` menampilkan `unit_price`, `discount`, `promo_code`.
5. `GET /events` dan `GET /events/:id` menyertakan `sale_windows` di tiap kategori.
6. Job kedaluwarsa dan `expirePendingOrder` mengembalikan stok dan kuota promo satu kali per order (bersyarat pada status `pending`).

## Acceptance criteria (bisa dites)
- [x] Checkout memakai harga tahap aktif dan menyimpan `sale_window_id`/`unit_price`; di luar tahap → `409 SALE_WINDOW_CLOSED`.
- [x] Kategori tanpa jadwal tetap bisa dibeli dengan harga kategori (regresi V1).
- [x] Jadwal tumpang tindih ditolak; edit/hapus jadwal milik promotor lain → `404`.
- [x] Promo percent dan fixed memotong total dengan benar; total tidak negatif; kode salah/kedaluwarsa/nonaktif/event lain ditolak.
- [x] Dua checkout bersamaan untuk promo `max_uses = 1` menghasilkan tepat satu berhasil dan satu `409 PROMO_EXHAUSTED`.
- [x] Order pending yang kedaluwarsa mengembalikan kuota promo (dan stok), sehingga order berikutnya bisa memakai promo yang sama.
- [x] Pembayaran terlambat setelah kuota promo diambil order lain membuat order `needs_review` tanpa melebihi `max_uses`.
- [x] Webhook tetap mencocokkan `gross_amount` dengan total setelah diskon.

## Edge case
- `max_uses` null = tanpa batas; `starts_at`/`expires_at` null = tanpa batas waktu.
- Batas waktu: mulai inklusif, akhir eksklusif.
- Diskon `percent` pembulatan ke bawah; `fixed` melebihi total dipotong sampai total 0.
- Promo dinonaktifkan setelah dipakai di order lama: order lama tetap valid.
- Order expiring bersamaan dengan job kedaluwarsa: update bersyarat memastikan stok dan kuota promo dikembalikan tepat sekali.

## Izin & data
- Data yang dibaca/diubah: `sale_windows`, `promo_codes`, `orders` (kolom baru), `categories`, `events`.
- Siapa yang boleh: publik membaca jadwal lewat event; promotor approved mengelola jadwal kategori event miliknya dan promo miliknya; admin tetap mengelola kategori/event.
- Menyentuh data asli/migrasi? ya — migrasi aditif (tabel baru + kolom nullable/default pada `orders`), sudah disetujui pengguna.

## Rencana verifikasi
- Test otomatis: jadwal aktif/tidak aktif/tumpang tindih/IDOR; promo percent/fixed/invalid/expired/exhausted; checkout bersamaan promo terbatas; pelepasan kuota promo saat kedaluwarsa; pembayaran terlambat → `needs_review`; regresi checkout kategori tanpa jadwal.
- Cek manual: promotor membuat jadwal dan promo, pembeli checkout dengan kode promo, order page menampilkan diskon, order kedaluwarsa mengembalikan kuota.

## Task
- [x] Task 1: skema + migrasi aditif
- [x] Task 2: CRUD jadwal & promo promotor + validasi
- [x] Task 3: integrasi checkout, pengembalian kuota saat kedaluwarsa, tampilan order/publik
- [x] Task 4: UI dashboard promotor + input promo checkout
- [x] Task 5: test otomatis + verifikasi
