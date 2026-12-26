# PRD: Sistem Tiket Konser (nama produk TBD)

| Field | Isi |
|---|---|
| Owner | Ri (Arif Muhamad Fahri) |
| Status | Draft |
| Target release | TBD |
| Last updated | 2026-12-26 |
| Links | Desain, repo, issue: TBD |

## 1. Problem Alignment

### Description
Web penjualan tiket konser untuk satu promotor dengan beberapa event, ditambah aplikasi Android (Flutter) untuk memeriksa tiket di pintu masuk. Proyek portofolio dengan event fiktif dan pembayaran sandbox.

### Problem
Saat banyak orang membeli bersamaan, promotor berisiko menjual tiket melebihi kuota. Di pintu masuk, petugas tidak bisa memastikan tiket itu asli dan belum dipakai hanya dengan melihatnya (screenshot terlihat sama).

### Why / Evidence
Asumsi, belum divalidasi ke promotor. Alasan mengerjakan: melatih dan menunjukkan penanganan konkurensi, pembayaran, dan keamanan tiket di portofolio.

### Audience
- Pembeli tiket yang memakai HP.
- Admin promotor yang mengatur event.
- Petugas pintu masuk.

Bukan target: marketplace multi-penyelenggara, event dengan kursi bernomor.

### Goals & Success Metrics
| Goal | Metric | Baseline | Target | Diukur dengan |
|---|---|---|---|---|
| Tidak ada tiket terjual berlebih (utama) | Tiket terbit di atas kuota | Belum ada | 0 pada 500 pembeli serentak, kuota 100 | k6 + query database |
| Satu tiket hanya masuk sekali | Scan ganda yang diterima | Belum ada | 0 | Tes scan paralel |
| Web tetap responsif | p95 waktu respons; error 5xx | Belum ada | < 1 detik; < 1% pada 500 virtual user | k6 |
| Antrean pintu lancar (guardrail) | Waktu scan sampai hasil muncul | Belum ada | < 2 detik | Uji di HP |

### Non-Goals
- Multi-penyelenggara dan pencairan dana, karena memperlebar scope tanpa menambah nilai teknis utama.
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

### Design
- Web: daftar event, detail event, checkout, halaman tiket, dashboard admin. Poster dan nama artis buatan sendiri, dengan label "Demo".
- App: login, pilih event, kamera scan, layar hasil penuh berwarna disertai teks.

### Assumptions, Risks & Dependencies
- Asumsi: gate selalu punya koneksi internet di V1.
- Risiko value: rendah dipakai nyata; nilainya sebagai bukti kemampuan.
- Risiko usability: petugas salah membaca hasil, diatasi dengan warna dan teks besar.
- Risiko feasibility: integrasi webhook dan konkurensi butuh waktu lebih.
- Risiko viability: simpan data pembeli seminimal mungkin (nama, email).
- Dependensi: payment gateway sandbox (usulan: Midtrans), layanan email.

**Stack (usulan, belum final):** React, Node.js (Express/NestJS), PostgreSQL, Flutter.

### Open Questions
| Pertanyaan | Owner | Perlu dijawab sebelum | Jawaban |
|---|---|---|---|
| Nama produk? | Ri | Desain | |
| Stack backend final? | Ri | Mulai coding | |
| Pembeli perlu akun atau cukup email? | Ri | Mulai coding | Usulan: cukup email |
| Hosting di mana? | Ri | Load test | |

## 3. Launch Plan

### Scope Rilis
- V1 (MVP): R1-R9, scan online, 2-3 event dummy.
- Berikutnya: dashboard real-time (R10), email e-tiket, mode offline per gate, waiting room, denah kursi.

### Rollout
Deploy demo publik setelah semua requirement Must lulus. Coba dulu dengan beberapa teman. Berhenti dan perbaiki jika ada oversold atau scan ganda.

### Pengukuran Setelah Rilis
Jalankan k6 dan tes scan paralel setiap rilis. Simpan hasilnya di README. Jika p95 di atas 1 detik, profil query sebelum menambah server.

## Appendix
- Change log: 2026-12-26, draft awal.
- FAQ: Apakah pembayarannya asli? Tidak, hanya sandbox.
- Referensi: TBD.
