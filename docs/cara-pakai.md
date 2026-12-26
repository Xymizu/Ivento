# Starter Kit Workflow AI — Satu Aplikasi Utuh (Solo Dev)

Paket ini melengkapi template PRD format PM yang sudah kamu punya.
PRD sengaja tidak berisi tech stack, skema, dan task — file-file di sini tempatnya.

## Isi paket

| File | Fungsi | Kapan diisi |
|---|---|---|
| `PRD.md` | Masalah, pengguna, tujuan, non-goals, requirement produk | Sekali di awal, sebelum coding |
| `AGENTS.md` | Aturan main untuk coding agent (OpenCode dll) | Sekali di awal, update seperlunya |
| `docs/architecture.md` | Stack, struktur folder, skema data, keputusan teknis | Setelah PRD lolos Problem Review |
| `docs/specs/_template.md` | Spec 1 halaman per fitur | Setiap fitur, sebelum implementasi |

Jangan isi semuanya di hari pertama. Urutan yang benar di bawah ini.

## Urutan pakai

### Tahap 1 — Problem dulu (PRD bagian 1 saja)
Isi Problem Alignment di `PRD.md`. Belum boleh mikir solusi/stack.
Lalu tempel prompt ini ke agent:

```text
Baca PRD.md bagian Problem Alignment. Kritik dengan jujur:
1. Masalahnya nyata, atau solusi yang menyamar jadi masalah?
2. Audience-nya cukup sempit?
3. Non-goals-nya cukup tegas untuk menjaga scope V1?
4. Metric suksesnya bisa diukur?
Jangan usulkan solusi atau tech stack dulu. Tanya aku kalau ada yang kabur.
```

### Tahap 2 — Solusi (PRD bagian 2–3)
Isi Solution Alignment + Launch Plan. Prompt:

```text
Baca PRD.md lengkap. Cari: requirement tanpa acceptance criteria yang bisa
dites, edge case yang belum tercakup (empty/error/loading state, data dobel,
hari/waktu berganti), dan kontradiksi antara requirements dan non-goals.
Usulkan perbaikan sebagai daftar, jangan ubah file sebelum aku setuju.
```

### Tahap 3 — Architecture + AGENTS (sekali)
Isi `docs/architecture.md` dan sesuaikan perintah di `AGENTS.md`
(install/dev/test/build). Prompt:

```text
Baca PRD.md. Usulkan architecture paling sederhana yang memenuhi scope V1
saja: stack, struktur folder, skema data, dan cara verifikasi.
Tulis hasilnya ke docs/architecture.md. Jangan tambah fitur di luar PRD.
Keputusan yang sulit dibalik harus kamu tandai dan tanyakan dulu.
```

### Tahap 4 — Per fitur: spec → plan → task kecil → implementasi
Copy `docs/specs/_template.md` jadi `docs/specs/YYYY-MM-DD-nama-fitur.md`,
isi spec-nya (1 halaman), lalu:

```text
Baca docs/specs/<file-spec>.md dan AGENTS.md. Pakai mode plan dulu:
sebutkan file yang akan diubah, kontrak API/skema, pola yang dipakai ulang,
dan risiko. Pecah jadi task kecil (target maks ~200 baris berubah per task).
Jangan coding sebelum aku setujui plan-nya.
```

Setelah plan disetujui, implementasi per task, satu task satu sesi bersih.
Selesai = acceptance criteria di spec terpenuhi + perintah verifikasi di
AGENTS.md hijau + kamu sudah review diff-nya sendiri.

## Aturan ringkasnya

- Vibe coding hanya untuk prototype/demo terpisah, bukan langsung production.
- Fitur kecil/bugfix: lewati PRD, cukup spec pendek atau prompt langsung.
- Dokumen yang tidak pernah dirujuk saat keputusan dibuat = hapus/rampingkan.
- Agent yang menulis kode jangan jadi satu-satunya penilai kodenya:
  review diff sendiri, atau minta sesi agent terpisah mereview.
