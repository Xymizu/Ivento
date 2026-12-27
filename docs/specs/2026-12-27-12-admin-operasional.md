# Spec Fitur: Admin Operasional (`needs_review`) & Audit Log Lengkap

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R22, R23, R24, R25 di `PRD.md` |
| Tanggal | 2026-12-27 |

## Tujuan
Admin bisa menindaklanjuti order `needs_review` (pembayaran masuk saat stok/kuota promo tidak bisa ditahan ulang) dengan keputusan yang tercatat, dan semua aksi penting admin/promotor tercatat di audit log yang bisa difilter.

## Keputusan aturan
- Order `needs_review` tidak pernah memegang stok atau kuota promo: saat transisi `expired -> paid` gagal menahan stok/kuota, seluruh perubahan stok/kuota dibatalkan dalam transaksi yang sama.
- `POST /admin/orders/:id/resolve` hanya untuk role `admin`, body `{ "action": "mark_paid" | "cancel", "reason": "..." }`; `reason` wajib (trim, minimal 1 karakter), maks 500 karakter.
- `mark_paid` (dalam satu transaksi):
  - Ubah bersyarat `status = 'needs_review' -> 'paid'` dan isi `paid_at = COALESCE(paid_at, now())`; bila order tidak ada → `404`, bila status bukan `needs_review` → `409 INVALID_ORDER_STATE`.
  - Tahan ulang stok dengan `taken + qty <= quota`; bila gagal → `409 STOCK_UNAVAILABLE` dan seluruh transaksi dibatalkan (order tetap `needs_review`, tanpa tiket/email).
  - Bila order memakai promo, tahan ulang kuota promo dengan syarat promo `active`, dalam masa berlaku, dan `max_uses IS NULL OR used_count < max_uses`; bila gagal → `409 PROMO_UNAVAILABLE` dan transaksi dibatalkan.
  - Terbitkan tiket (`qty` tiket) dan buat satu email e-tiket di transaksi yang sama; pengiriman email dilakukan di luar transaksi dan gagal kirim tidak membatalkan tiket.
- `cancel` (refund manual): ubah bersyarat `status = 'needs_review' -> 'expired'`. Tidak menyentuh stok/kuota karena sudah dilepas saat masuk `needs_review` (mencegah pengembalian ganda). Alasan tercatat di audit log.
- Saat order masuk `needs_review` karena pembayaran terlambat, `paid_at` diisi `now()` (waktu pembayaran diterima) agar tercatat.
- Resolusi bersifat idempoten aman: dua permintaan resolve bersamaan pada order yang sama hanya menghasilkan satu perubahan; yang kalah mendapat `409 INVALID_ORDER_STATE` dan tidak menggandakan tiket/stok/email.
- `GET /admin/needs-review` (admin) mengembalikan order `status = 'needs_review'` terbaru dulu: `id, qty, total, discount, buyer_name, buyer_email, paid_at, expires_at, event { id, name }, category { id, name }, promo_code` (nullable), terbaru dulu berdasarkan `expires_at`.
- Audit log (`audit_logs`, tanpa perubahan skema) mencatat minimal aksi berikut dengan `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `metadata` (bila relevan):
  - Login admin sukses: `admin_login` (actor = user admin).
  - Approval: `promotor_register`, `promotor_approve`, `promotor_reject`, `event_approve`, `event_reject`.
  - Event & kategori: `event_create`, `event_update`, `event_delete`, `event_submit`, `category_create`, `category_update`, `category_delete`.
  - Staff: `event_staff_update`.
  - Jadwal & promo: `sale_window_create`, `sale_window_update`, `sale_window_delete`, `promo_create`, `promo_update`, `promo_delete`.
  - Resolusi `needs_review`: `order_resolve` dengan metadata `{ "resolution": "mark_paid" | "cancel", "reason": "..." }`.
- `GET /admin/audit-logs` (admin):
  - Query opsional: `actor` (UUID user atau email user; keduanya dicocokkan ke `actor_user_id`), `action` (nama aksi persis), `from` dan `to` (ISO 8601 dengan offset, inklusif batas `created_at >= from` dan `created_at <= to`; `from > to` → `400`), `limit` (default 50, 1..200), `offset` (default 0, >= 0).
  - `actor` bukan UUID dan bukan user yang ada → hasil kosong (bukan error). `action`/`from`/`to`/`limit`/`offset` tidak valid → `400 VALIDATION_ERROR`.
  - Response `200`: `{ "logs": [{ id, actor_user_id, actor_role, actor_email, action, entity_type, entity_id, metadata, created_at }], "total": n }`, urut `created_at` turun. `actor_email` diambil dari tabel `users` bila ada, selain itu `null`.

## Scope
- Termasuk: endpoint `GET /admin/needs-review`, `POST /admin/orders/:id/resolve`, `GET /admin/audit-logs`; penambahan pencatatan audit pada aksi-aksi di atas; transisi `needs_review` mengisi `paid_at`; UI admin untuk daftar `needs_review` + form alasan/aksi, dan halaman/filter audit log; test otomatis termasuk konkurensi.
- Tidak termasuk (non-goals): refund otomatis ke payment gateway, perubahan status order di luar enum yang ada, hapus/ubah audit log, export audit log, real-time push, UI approval yang sudah ada diubah total, migrasi skema.
- Tidak ada perubahan skema/migrasi pada fase ini; `audit_logs` yang ada sudah punya index `created_at`.

## Perilaku yang harus benar
1. Hanya admin yang bisa mengakses daftar `needs_review`, resolve, dan audit log; tanpa token `401`, role lain `403`.
2. `mark_paid` pada order `needs_review` dengan stok cukup menerbitkan tepat `qty` tiket, memegang stok `+qty`, mengembalikan promo (bila ada) ke `used_count`, mengirim email e-tiket, dan mengubah status ke `paid`. Order hilang dari daftar `needs_review`.
3. `mark_paid` saat stok tidak cukup atau promo tidak bisa ditahan ulang ditolak `409` tanpa efek samping: status tetap `needs_review`, tidak ada tiket/email, stok/kuota promo tidak berubah.
4. `cancel` mengubah order `needs_review` menjadi `expired` tanpa mengubah stok/kuota/tiket, dengan alasan tersimpan di audit log; order tidak bisa di-resolve dua kali (`409`).
5. Resolve bersamaan (dua request `mark_paid` paralel) hanya satu yang berhasil; tiket, stok, email, dan audit resolusi tidak ganda.
6. Aksi penting admin dan promotor (login admin, approval/reject, create/update/delete/submit event, kategori, jadwal, promo, staff, resolve) tercatat di audit log dengan aktor dan waktu yang benar.
7. Filter audit log berdasarkan aktor (UUID atau email), aksi, dan rentang tanggal bekerja, terurut terbaru dulu, dengan `limit`/`offset` dan `total` benar.
8. UI admin menampilkan antrean `needs_review` (info order + alasan wajib) dan daftar audit log yang bisa difilter aktor/aksi/tanggal.

## Acceptance criteria (bisa dites)
- [x] `GET /admin/needs-review` mengembalikan hanya order `needs_review` dengan field yang disepakati; otorisasi `401`/`403` benar.
- [x] `mark_paid` sukses: status `paid`, `paid_at` terisi, stok bertambah `qty`, promo `used_count` bertambah 1, tiket `qty` terbit, satu email e-tiket dibuat, audit `order_resolve` berisi alasan.
- [x] `mark_paid` gagal stok → `409 STOCK_UNAVAILABLE`, rollback total (status tetap `needs_review`, stok/promo/tiket/email tidak berubah).
- [x] `mark_paid` gagal promo → `409 PROMO_UNAVAILABLE`, rollback total.
- [x] `cancel` → status `expired`, stok/kuota tidak berubah, alasan tercatat di audit log; resolve ulang → `409`.
- [x] Dua resolve `mark_paid` paralel dengan PostgreSQL asli: tepat satu sukses, tidak ada tiket/stok/email ganda.
- [x] `GET /admin/audit-logs` memfilter aktor (UUID/email), aksi, `from`/`to`, `limit`/`offset`; `total` sesuai; validasi input buruk → `400`.
- [x] Aksi admin/promotor penting (termasuk login admin, CRUD event/kategori/jadwal/promo, approval, staff) menghasilkan baris audit dengan aktor, aksi, dan objek yang benar.
- [x] UI admin menampilkan daftar `needs_review` dengan tombol resolve berpanduan alasan, dan daftar audit log dengan filter.

## Edge case
- Order `needs_review` tanpa promo vs dengan promo; promo sudah nonaktif/kedaluwarsa/habis → `PROMO_UNAVAILABLE`.
- Resolve order yang tidak ada / UUID tidak valid → `404`.
- `action`/`reason` kosong atau spasi → `400 VALIDATION_ERROR`.
- Audit log kosong cocok filter → `logs: []`, `total: 0`.
- `from`/`to` dengan offset berbeda (mis. `+07:00`) dibandingkan sebagai waktu absolut.
- `actor_email` null bila `actor_user_id` null atau user sudah dihapus.
- Aksi promotor gagal validasi/tidak mengubah data tidak wajib dicatat; hanya aksi yang berhasil diubah yang dicatat (kecuali `admin_login` yang dicatat saat login sukses).

## Izin & data
- Data dibaca/diubah: `orders` (status, paid_at, promo_code_id, qty, total), `categories` (taken), `promo_codes` (used_count), `tickets`, `email_outbox`, `audit_logs`, `users` (email aktor). Tidak ada migrasi.
- Siapa yang boleh: hanya `admin` untuk endpoint baru; aksi promotor tetap hanya untuk event miliknya.
- Menyentuh data asli/migrasi? tidak ada migrasi; perubahan hanya pada data order saat admin menjalankan resolve dan baris audit baru.

## Rencana verifikasi
- Test otomatis `admin-ops.test.ts`: daftar & otorisasi `needs_review`, `mark_paid` sukses + efek stok/promo/tiket/email/audit, gagal stok/promo rollback, `cancel`, resolve ganda, resolve paralel PostgreSQL asli, audit log filter/validasi, pencatatan aksi admin & promotor.
- Cek manual: buat order lalu biarkan kedaluwarsa dan bayar lewat mock/webhook saat stok penuh sehingga `needs_review`, buka `/admin`, resolve dengan alasan, cek tiket/stok dan audit log filter.

## Task
- [x] Task 1: endpoint `GET /admin/needs-review`, `POST /admin/orders/:id/resolve` + logika transaksi di `orders.ts`
- [x] Task 2: `GET /admin/audit-logs` + filter/validasi
- [x] Task 3: lengkapi pencatatan audit pada aksi admin/promotor + `admin_login` + `paid_at` saat `needs_review`
- [x] Task 4: UI admin `needs_review` dan audit log
- [x] Task 5: test otomatis termasuk konkurensi + verifikasi penuh
