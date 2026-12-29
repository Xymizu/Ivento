# PRD: Sistem Tiket Konser (nama produk TBD)

| Field | Isi |
|---|---|
| Owner | Ri (Arif Muhamad Fahri) |
| Status | Draft (V2 selesai, deploy belum) |
| Target release | TBD |
| Last updated | 2026-12-28 |
| Links | Desain, repo, issue: TBD |

## 1. Problem Alignment

### Description
Web penjualan tiket konser dengan beberapa event, ditambah aplikasi Android (Flutter) untuk memeriksa tiket di pintu masuk. V1 berjalan untuk satu promotor; V2 menambahkan akun promotor terkurasi yang didaftarkan dan disetujui admin, lengkap dengan dashboard penjualan, komisi platform, dan pencairan manual. Fitur pendukung yang sudah berjalan: event unggulan, katalog event berpaginasi, notifikasi saat penjualan dibuka, kontak CS promotor, dan auth berbasis session Better Auth. Proyek portofolio dengan event fiktif dan pembayaran sandbox.

### Problem
Saat banyak orang membeli bersamaan, promotor berisiko menjual tiket melebihi kuota. Di pintu masuk, petugas tidak bisa memastikan tiket itu asli dan belum dipakai hanya dengan melihatnya (screenshot terlihat sama).

### Why / Evidence
Asumsi, belum divalidasi ke promotor. Alasan mengerjakan: melatih dan menunjukkan penanganan konkurensi, pembayaran, dan keamanan tiket di portofolio.

### Audience
- Pembeli tiket yang memakai HP.
- Admin promotor yang mengatur event.
- Promotor (V2): pengelola event yang mendaftar akun dan disetujui admin.
- Petugas pintu masuk.

Bukan target: marketplace terbuka tanpa kurasi, event dengan kursi bernomor.

### Goals & Success Metrics
| Goal | Metric | Baseline | Target | Diukur dengan |
|---|---|---|---|---|
| Tidak ada tiket terjual berlebih (utama) | Tiket terbit di atas kuota | Belum ada | 0 pada 500 pembeli serentak, kuota 100 | k6 + query database |
| Satu tiket hanya masuk sekali | Scan ganda yang diterima | Belum ada | 0 | Tes scan paralel |
| Web tetap responsif | p95 waktu respons; error 5xx | Belum ada | < 1 detik; < 1% pada 500 virtual user | k6 |
| Antrean pintu lancar (guardrail) | Waktu scan sampai hasil muncul | Belum ada | < 2 detik | Uji di HP |

### Non-Goals
- Marketplace terbuka tanpa kurasi dan pencairan dana otomatis ke promotor; V2 hanya menambah akun promotor yang disetujui admin, dengan pencairan dicatat manual oleh admin.
- Promotor membuat atau menerbitkan event tanpa persetujuan admin.
- Pilih kursi di denah, karena kompleks dan bisa menyusul.
- Scan offline di V1, karena butuh aturan sinkronisasi tersendiri.
- Uang sungguhan, refund, dan transfer tiket, karena ini demo.
- App untuk pembeli, karena web sudah cukup.

## 2. Solution Alignment

### Solution Overview
Pembeli memilih event dan kategori, stok ditahan 10 menit, lalu membayar lewat gateway sandbox. Setelah pembayaran terverifikasi, sistem menerbitkan tiket QR bertanda tangan digital. Petugas memindainya lewat app, dan server memutuskan boleh masuk atau ditolak.

### User Stories / Job Stories
| # | Story | Priority |
|---|---|---|
| 1 | As a pembeli, I want membeli tiket dari HP, so that saya tidak perlu antre. | Must |
| 2 | As a pembeli, I want menerima QR di web dan email, so that mudah ditunjukkan di pintu. | Must (email: Should) |
| 3 | As an admin, I want mengatur event, kategori, harga, dan kuota, so that penjualan terkendali. | Must |
| 4 | When memeriksa antrean, I want hasil scan yang langsung jelas, so I can memutuskan tanpa ragu. | Must |
| 5 | As an admin, I want melihat penjualan dan jumlah yang sudah masuk, so that bisa memantau acara. | Should |
| 6 | As a pembeli, I want login opsional dengan magic link dan membuka halaman "Tiket Saya", so that tiket tetap bisa diakses walau tab ditutup. Checkout sebagai guest tetap bisa. | V2 Should |
| 7 | As a pembeli, I want menerima e-tiket lewat email, so that tiket bisa ditunjukkan dari mana saja. | V2 Should |
| 8 | As a pembeli, I want mencari dan memfilter event berdasarkan kota, tanggal, dan kategori, so that menemukan event yang cocok. | V2 Should |
| 9 | As a pembeli, I want halaman detail lengkap (banner, deskripsi, lineup, jadwal, peta venue, FAQ, tombol share), so that yakin sebelum membeli. | V2 Should |
| 10 | As a pembeli, I want melihat hitung mundur penjualan dan batas bayar, so that tidak melewatkan waktu. | V2 Should |
| 11 | As a promotor, I want mendaftar akun lalu disetujui admin, so that bisa mengelola event sendiri. | V2 Must |
| 12 | As a promotor, I want membuat event dengan upload poster, draft, dan publish, so that event siap dijual setelah disetujui. | V2 Must |
| 13 | As a promotor, I want mengatur jadwal penjualan per kategori (presale, reguler), so that harga/tahap penjualan terkendali. | V2 Should |
| 14 | As a promotor, I want membuat kode promo, so that bisa memberi potongan harga. | V2 Should |
| 15 | As a promotor, I want dashboard penjualan (tiket terjual, pendapatan, grafik harian, check-in), so that memantau performa event. | V2 Should |
| 16 | As a promotor, I want export daftar peserta ke CSV, so that data peserta bisa dipakai di pintu. | V2 Should |
| 17 | As a promotor, I want mengatur petugas per event, so that hanya petugas terkait yang memindai event tersebut. | V2 Must |
| 18 | As an admin, I want menyetujui promotor dan event, so that hanya pihak terkurasi yang tayang. | V2 Must |
| 19 | As an admin, I want menangani order needs_review, so that pembayaran bermasalah bisa diselesaikan. | V2 Must |
| 20 | As an admin, I want catatan aktivitas (audit log), so that perubahan penting bisa dilacak. | V2 Should |
| 21 | As a pembeli, I want minta diberi tahu lewat email saat penjualan event dibuka, so that tidak melewatkan jadwal. | V2 Should |
| 22 | As a pembeli, I want menghubungi CS promotor lewat WhatsApp dari halaman event, so that bisa bertanya sebelum membeli. | V2 Should |
| 23 | As an admin, I want menandai event sebagai unggulan, so that event terpenting tampil lebih dulu di beranda dan katalog. | V2 Should |
| 24 | As an admin, I want mengatur komisi promotor dan mencatat pencairan, so that pembagian pendapatan tercatat. | V2 Should |
| 25 | As a promotor, I want melihat pendapatan kotor, komisi, pendapatan bersih, dan saldo yang sudah dicairkan, so that tahu penghasilan event saya. | V2 Should |
| 26 | As a pengguna, I want sesi login yang tetap aktif saat refresh dan bisa logout dengan aman, so that akun tidak mudah hilang atau disalahgunakan. | V2 Must |
| 27 | As an admin, I want membuat serta menyetujui/menolak akun admin, petugas, dan promotor, so that akses operasional bisa dikelola dari dashboard. | V2 Should |
| 28 | As a pengguna, I want memilih bahasa Indonesia atau Inggris di web, and pesan error API mengikuti header bahasa, so that aplikasi nyaman dipakai lintas bahasa. | V2 Should |

### Key Flows
**Beli tiket**
1. Pembeli membuka daftar event. Kalau kosong, tampil "Belum ada event".
2. Memilih event, kategori, jumlah (maks. 4), lalu mengisi nama dan email.
3. Sistem menahan stok 10 menit. Kalau stok kurang, tampil "Tiket habis".
4. Pembeli membayar. Selama menunggu, tampil status "Memverifikasi pembayaran".
5. Webhook valid: tiket terbit. Gagal atau kedaluwarsa: stok dikembalikan.

**Scan di pintu**
1. Petugas login dan memilih event.
2. Memindai QR, app menampilkan loading.
3. Hasil: **Masuk** (hijau), **Sudah dipakai** (merah, dengan jam dan gate), atau **Tidak valid** (merah).
4. Tanpa koneksi, app menampilkan "Tidak ada koneksi" dan tidak meloloskan tiket.

**Tiket saya (V2)**
1. Pembeli bisa checkout tanpa akun; setelah lunas, e-tiket dikirim ke email.
2. Pembeli bisa login opsional dengan magic link (sekali pakai, berlaku 15 menit).
3. Halaman "Tiket Saya" menampilkan semua tiket milik akun/email tersebut, termasuk QR.

**Kelola event oleh promotor (V2)**
1. Promotor mendaftar akun dengan nomor WhatsApp CS dan menunggu persetujuan admin.
2. Promotor membuat event (upload poster, deskripsi, lineup, jadwal, peta, FAQ), simpan sebagai draft.
3. Promotor mengajukan publish; admin menyetujui event sebelum tayang.
4. Promotor mengatur kategori + jadwal penjualan (presale/reguler), kode promo, dan petugas per event.
5. Promotor memantau penjualan/check-in di dashboard, melihat komisi & saldo, dan mengekspor daftar peserta ke CSV.
6. Admin mengatur komisi promotor dan mencatat pencairan manual; saldo promotor berkurang sesuai pencairan.

**Dapatkan notifikasi penjualan (V2)**
1. Pada event tayang yang belum on sale tetapi punya jadwal penjualan mendatang, pembeli mengisi email.
2. Email disimpan unik per event.
3. Saat jadwal penjualan mulai, job mengirim satu email pengingat ke tiap pendaftar.

### Requirements & Acceptance Criteria
| # | Requirement | Acceptance criteria (bisa dites) | Priority |
|---|---|---|---|
| R1 | Stok aman saat pembelian serentak | 500 request untuk kuota 100 menghasilkan maksimal 100 tiket | Must |
| R2 | Penahanan stok | Pesanan belum dibayar setelah 10 menit kedaluwarsa dan stok kembali dalam 1 menit | Must |
| R3 | Webhook pembayaran idempoten | Webhook sama dikirim 3 kali tetap menghasilkan satu set tiket; signature salah ditolak | Must |
| R4 | Pembayaran terlambat | Bayar setelah kedaluwarsa menerbitkan tiket jika stok masih ada; jika habis, pesanan ditandai "perlu ditinjau" tanpa tiket | Must |
| R5 | QR bertanda tangan (Ed25519) | QR yang diubah 1 karakter atau buatan sendiri ditolak | Must |
| R6 | Tiket sekali pakai | Dua HP memindai tiket sama bersamaan: tepat satu diterima | Must |
| R7 | Tiket sesuai event | Tiket event A ditolak saat petugas memilih event B | Must |
| R8 | Akses berbasis peran | Endpoint admin dan scan menolak pengguna tanpa peran yang sesuai | Must |
| R9 | CRUD event dan kategori | Kuota tidak bisa diturunkan di bawah jumlah terjual dan ditahan | Must |
| R10 | Dashboard | Angka terjual dan masuk diperbarui dalam 10 detik | Should |
| R11 | Login opsional pembeli | Login magic link memperlihatkan halaman "Tiket Saya"; checkout guest tetap berjalan tanpa login | V2 Should |
| R12 | E-tiket email | Setelah order paid, e-tiket berisi QR dikirim ke email pembeli; gagal kirim tidak membatalkan tiket | V2 Should |
| R13 | Cari & filter event | Filter kota, tanggal, dan kategori menghasilkan daftar yang sesuai; kombinasi kosong tampil empty state | V2 Should |
| R14 | Detail event lengkap | Halaman detail menampilkan banner, deskripsi, lineup, jadwal, peta venue, FAQ, dan tombol share | V2 Should |
| R15 | Hitung mundur | Hitung mundur penjualan dan batas bayar tampil dan berubah sesuai waktu server | V2 Should |
| R16 | Registrasi promotor | Promotor mendaftar akun; akun belum aktif sampai disetujui admin | V2 Must |
| R17 | Event promotor | Promotor bisa membuat event dengan upload poster, simpan draft, dan publish; event hanya tayang setelah disetujui admin | V2 Must |
| R18 | Jadwal penjualan per kategori | Kategori bisa punya tahap presale/reguler dengan rentang waktu; di luar jadwal tidak bisa dibeli | V2 Should |
| R19 | Kode promo | Kode promo memotong total sesuai aturan dan kuota; kode salah/kedaluwarsa ditolak | V2 Should |
| R20 | Dashboard promotor | Menampilkan tiket terjual, pendapatan, grafik harian, dan jumlah check-in untuk event milik promotor | V2 Should |
| R21 | Export peserta CSV | Promotor bisa mengunduh CSV daftar peserta event miliknya; data promotor lain tidak ikut | V2 Should |
| R22 | Petugas per event | Admin/promotor menugaskan petugas ke event; petugas hanya bisa scan event yang ditugaskan | V2 Must |
| R23 | Approval admin | Admin bisa menyetujui/menolak promotor dan event; yang ditolak/tidak disetujui tidak tayang | V2 Must |
| R24 | Tindak lanjut needs_review | Admin bisa melihat daftar needs_review dan memilih selesaikan/refund manual dengan alasan tercatat | V2 Must |
| R25 | Audit log | Aksi penting (login admin, approval, ubah event, promo, needs_review) tercatat dengan aktor, waktu, dan objek | V2 Should |
| R26 | Notifikasi penjualan | `POST /events/:id/notification` menyimpan email (idempotent per event) hanya untuk event tayang yang belum on sale dengan jadwal mendatang; job mengirim satu email saat jadwal mulai | V2 Should |
| R27 | Kontak CS promotor | Registrasi promotor wajib nomor WA (dinormalisasi `62...`); detail event menampilkan tombol "CS promotor" ke `wa.me` bila nomor ada | V2 Should |
| R28 | Event unggulan & katalog | Admin bisa menandai event `featured`; daftar publik mengurutkan `featured` lebih dulu lalu `starts_at` terdekat; katalog `/events` berpaginasi dengan `page`/`limit`, jumlah total, dan navigasi halaman | V2 Should |
| R29 | Komisi platform | Saat order `paid`, `platform_fee = floor(total * commission_bps / 10000)` dan `promoter_net = total - platform_fee` disimpan di order; perubahan komisi tidak mengubah order lama | V2 Should |
| R30 | Pencairan manual | Admin mencatat payout promotor (nominal > 0 dan ≤ saldo); dua payout bersamaan tidak boleh overdraw; dashboard promotor menampilkan `platform_fee`, `promoter_net`, `paid_out`, dan `balance` | V2 Should |
| R31 | Session Better Auth | Login membuat session DB + cookie httpOnly; `GET /auth/me` mengembalikan akun sesuai peran; logout mencabut session; bearer token tetap didukung untuk scanner | V2 Must |
| R32 | Kelola akun admin | Admin bisa membuat akun admin/petugas/promotor langsung aktif, approve/reject akun dengan alasan (reject akun sendiri ditolak), dan semua aksi tercatat di audit log | V2 Should |
| R33 | Bahasa web & API | Web punya pilihan bahasa ID/EN yang tersimpan di browser; pesan error API berbahasa Inggris bila `Accept-Language: en` | V2 Should |
| R34 | Hardening & status UI | API mengirim header keamanan + `X-Request-Id`, log JSON, `/healthz`/`/readyz`, graceful shutdown, batas pool/query DB; web menampilkan skeleton, halaman 404/500, dan CI menjalankan verifikasi | V2 Should |

### Design
- Web: beranda dengan event unggulan + preview 6 event mendatang, katalog `/events` (pencarian + filter kota/tanggal/kategori + paginasi 9 per halaman), detail event (banner, deskripsi, lineup, jadwal, peta venue, FAQ, share, tombol CS promotor, tombol "Set notification"), checkout, halaman tiket + "Tiket Saya", dashboard admin (termasuk earnings promotor, komisi, payout, kelola akun), dan dashboard promotor (ringkasan penjualan, grafik harian, penghasilan). UI dwibahasa ID/EN (tersimpan di `localStorage`), skeleton loading, serta halaman error 404/500. Poster dan nama artis buatan sendiri, dengan label "Demo".
- App: login, pilih event, kamera scan, layar hasil penuh berwarna disertai teks.

### Assumptions, Risks & Dependencies
- Asumsi: gate selalu punya koneksi internet di V1.
- Risiko value: rendah dipakai nyata; nilainya sebagai bukti kemampuan.
- Risiko usability: petugas salah membaca hasil, diatasi dengan warna dan teks besar.
- Risiko feasibility: integrasi webhook dan konkurensi butuh waktu lebih.
- Risiko viability: simpan data pembeli seminimal mungkin (nama, email).
- Dependensi: payment gateway sandbox (usulan: Midtrans), layanan email.

**Stack:** React + Vite + TypeScript (web), Node.js + Express + TypeScript + Zod + Prisma (API), PostgreSQL, Flutter (scanner), Better Auth (session), Midtrans sandbox di balik adapter (ada mode mock), upload poster ke disk lokal atau Cloudflare R2.

### Open Questions
| Pertanyaan | Owner | Perlu dijawab sebelum | Jawaban |
|---|---|---|---|
| Nama produk? | Ri | Desain | Ivento (nama kerja) |
| Stack backend final? | Ri | Mulai coding | Express + TypeScript + Prisma + PostgreSQL + Better Auth |
| Pembeli perlu akun atau cukup email? | Ri | Mulai coding | V1: cukup email (guest checkout). V2: login opsional magic link untuk "Tiket Saya" |
| Hosting di mana? | Ri | Load test | TBD (rencana 1 VPS + Caddy, belum deploy) |
| Layanan email untuk e-tiket? | Ri | V2 (R12) | Outbox dev (`email_outbox`) + retry; provider production belum dipilih |
| Penyimpanan upload poster? | Ri | V2 (R17) | Disk lokal (`UPLOAD_DIR`, default `apps/api/uploads`) untuk dev/test, atau Cloudflare R2 (`STORAGE_DRIVER=r2` + env `R2_*`) |
| Penyedia peta venue? | Ri | V2 (R14) | Link peta (`map_url`) + alamat venue; embed peta belum dipakai |
| Aturan kode promo (batas pemakaian, kedaluwarsa, per promotor)? | Ri | V2 (R19) | Per promotor, kode uppercase unik, `percent`/`fixed`, `max_uses`, rentang `starts_at`–`expires_at`, opsional per event; kuota kembali saat order kedaluwarsa |
| Provider pembayaran? | Ri | V2 | Midtrans Snap sandbox atau mode mock |
| Pencairan dana promotor? | Ri | V2 | Dicatat manual oleh admin (tanpa disbursement otomatis) |

## 3. Launch Plan

### Scope Rilis
- V1 (MVP, selesai): R1-R9, scan online, 2-3 event dummy.
- V2 (selesai, kecuali deploy): fitur pembeli (R11-R15), fitur promotor (R16-R21), fitur admin (R22-R25), plus notifikasi penjualan (R26), kontak CS promotor (R27), event unggulan & katalog berpaginasi (R28), komisi platform (R29), pencairan manual (R30), session Better Auth (R31), kelola akun admin (R32), bahasa web & API (R33), hardening & status UI (R34). Dashboard real-time (R10) masih berupa agregasi yang di-refresh saat halaman dimuat.
- Berikutnya (belum dijadwalkan): deploy publik HTTPS, mode offline per gate, waiting room, denah kursi, pembayaran/refund sungguhan, disbursement otomatis.

### Rollout
Deploy demo publik setelah semua requirement Must lulus. Coba dulu dengan beberapa teman. Berhenti dan perbaiki jika ada oversold atau scan ganda.

### Pengukuran Setelah Rilis
Jalankan k6 dan tes scan paralel setiap rilis. Simpan hasilnya di README. Jika p95 di atas 1 detik, profil query sebelum menambah server.

## Appendix
- Change log: 2026-12-26, draft awal. 2026-12-27, menambahkan rencana fitur V2 (pembeli, promotor, admin) dan menyesuaikan non-goals promotor terkurasi. 2026-12-28, menandai V2 selesai dan menambahkan R26-R31 (notifikasi penjualan, kontak CS promotor, event unggulan & katalog, komisi platform, pencairan manual, Better Auth) serta jawaban open questions. 2026-12-28, menambahkan R32-R34 (kelola akun admin, bahasa web/API, hardening & status UI).
- FAQ: Apakah pembayarannya asli? Tidak, hanya sandbox.
- Referensi: TBD.
