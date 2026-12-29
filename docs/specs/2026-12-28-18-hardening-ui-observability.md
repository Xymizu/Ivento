# Spec Fitur: Hardening API, Status UI, dan Bahasa

| Field | Isi |
|---|---|
| Status | Selesai |
| PRD terkait | R33, R34 di `PRD.md` |
| Tanggal | 2026-12-28 |

## Tujuan
API lebih siap produksi (header keamanan, request ID, log JSON, health check, graceful shutdown, batas pool DB), web lebih nyaman dipakai (ID/EN, skeleton, halaman 404/500), dan CI menjaga verifikasi tetap hijau.

## Scope
- Termasuk:
  - Header keamanan, `X-Request-Id`, request/error log JSON, batas body JSON 256 KB, static upload aman.
  - `GET /healthz`, `GET /readyz`, graceful shutdown `SIGTERM`/`SIGINT`, env batas pool & timeout DB.
  - Pilihan bahasa web ID/EN (tersimpan di `localStorage`) dan lokalisasi pesan error API lewat `Accept-Language`.
  - Skeleton loading, halaman error 404/500 (error boundary), dan CI GitHub Actions untuk API/web/scanner.
- Tidak termasuk: tracing/metrics eksternal, Sentry, i18n berbasis routing/URL, bahasa selain ID/EN.

## Perilaku yang harus benar
1. Semua respons API membawa header keamanan dan `X-Request-Id`; ID dari klien dipakai bila formatnya aman (`[A-Za-z0-9_.-]{1,64}`).
2. `/healthz` selalu `200 { status: "ok" }`; `/readyz` `200 { status: "ready" }` bila query DB berhasil, `503 { status: "unavailable" }` bila gagal.
3. Server berhenti rapi saat `SIGTERM`/`SIGINT`: berhenti menerima koneksi, tutup DB, keluar paksa setelah 10 detik bila macet.
4. Web bisa berganti bahasa ID/EN dari header dan dashboard; pilihan berlaku setelah reload; pesan error API berbahasa Inggris bila `Accept-Language` diawali `en` tanpa mengubah kode error.
5. Halaman memuat menampilkan skeleton yang diberi label aksesibel; route tidak dikenal menampilkan halaman 404; error render ditangkap ErrorBoundary dan menampilkan halaman 500 dengan tombol muat ulang.
6. CI menjalankan migrasi PostgreSQL, lint, typecheck, test API, build web, `flutter analyze`, dan `flutter test`.

## Acceptance criteria (bisa dites)
- [x] Test API memeriksa `/healthz`, `/readyz`, header keamanan, dan `X-Request-Id`.
- [x] Test API memeriksa pesan error Indonesia default dan terjemahan Inggris lewat `Accept-Language: en`.
- [x] Env `DB_POOL_MAX`, `DB_POOL_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS` terbaca dan diteruskan ke adapter pg.
- [x] Web memiliki sakelar ID/EN yang tersimpan di `localStorage` dan halaman 404/500.
- [x] Skeleton tersedia untuk kartu event, detail event, daftar, dan statistik dashboard.
- [x] `.github/workflows/ci.yml` berisi job `api-web` dan `scanner`.

## Edge case
- `X-Request-Id` dari klien dengan karakter aneh/terlalu panjang diganti UUID baru.
- Header `Accept-Language` berupa array atau tidak diawali `en` dianggap Indonesia.
- `/readyz` tidak boleh membocorkan detail error DB ke klien.
- Respons 204 tidak boleh dipaksa berisi body JSON.
- ErrorBoundary tidak menampilkan stack trace ke pengguna.

## Izin & data
- Data yang dibaca/diubah: tidak ada perubahan skema/data; hanya perilaku HTTP dan UI.
- Siapa yang boleh: health check publik; endpoint lain mengikuti aturan auth masing-masing.
- Menyentuh data asli/migrasi? Tidak ada migrasi (migrasi `featured_event` berasal dari fitur event unggulan).

## Rencana verifikasi
- Test otomatis: `api.test.ts` (health, header keamanan, request id), `messages.test.ts` (lokalisasi).
- Manual: buka `/` lalu ganti bahasa EN dan reload; buka URL acak untuk 404; hentikan API dengan Ctrl+C dan pastikan shutdown log rapi; cek job CI.

## Task
- [x] Task 1: security headers, request logger, health endpoints, graceful shutdown, env pool DB.
- [x] Task 2: i18n web ID/EN + lokalisasi pesan error API.
- [x] Task 3: skeleton loading, halaman 404/500, error boundary.
- [x] Task 4: workflow CI API/web/scanner + test pendukung.
