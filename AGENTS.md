# AGENTS.md

Aturan untuk coding agent di repo ini.

## Proyek
- Nama: Sistem Tiket Konser (nama produk TBD)
- PRD: `PRD.md`, sumber kebenaran soal scope. Fitur di luar PRD/non-goals jangan dikerjakan tanpa persetujuan.
- Architecture: `docs/architecture.md`
- Kontrak API: `docs/api-contract.md`
- Cara pakai alur kerja (PRD → architecture → spec): `docs/cara-pakai.md`
- Spec fitur: `docs/specs/` (urutan 01 sampai 05; Task 1 dan 2 spec 04 dikerjakan sebelum spec 03)
- Struktur: `apps/api`, `apps/web`, `apps/scanner` (Flutter)

## Perintah
Berlaku setelah scaffold dibuat (task pertama spec 01). Script npm harus disediakan dengan nama ini.
- Install: `npm install` dan `cd apps/scanner && flutter pub get`
- Database: pastikan PostgreSQL lokal berjalan, lalu `npm run db:migrate`
- Dev: `npm run dev` (api + web), `cd apps/scanner && flutter run`
- Verifikasi api/web: `npm run lint && npm run typecheck && npm test && npm run build`
- Verifikasi scanner: `cd apps/scanner && flutter analyze && flutter test`

## Cara kerja
1. Baca spec fitur terkait sebelum mengubah kode. Belum ada spec untuk perubahan non-trivial: buat dari `_template.md`, minta persetujuan.
2. Plan dulu (file yang diubah, kontrak API/skema, risiko). Tunggu persetujuan.
3. Task kecil, maks ~200 baris berubah per task/commit.
4. Ikuti pola yang sudah ada; library/abstraksi baru harus beralasan di spec.
5. Test-first untuk stok, payment, tiket, auth, dan migrasi. Tes konkurensi memakai PostgreSQL asli, bukan mock.

## Aturan domain
- Stok dan status tiket hanya diubah lewat UPDATE bersyarat di database, bukan baca lalu tulis.
- Jangan panggil layanan luar di dalam transaksi database.
- Harga dan total selalu dihitung di server.
- Private key tanda tangan hanya ada di server.

## Batas keras
- Jangan cetak, commit, atau pindahkan nilai secret/.env. `.env.example` hanya nama variabel + placeholder.
- Migrasi, hapus data, reset, atau perubahan pada data asli: berhenti, minta persetujuan.
- Jangan ubah file di luar folder proyek.
- Jangan commit `node_modules/`, build output, atau file lokal.
- Pembayaran hanya sandbox.

## Definisi selesai
- Semua acceptance criteria spec terpenuhi, perintah verifikasi hijau, diff bisa direview, cara verifikasi dijelaskan.
- Spec/AGENTS.md diperbarui hanya jika perilaku atau keputusan berubah.
