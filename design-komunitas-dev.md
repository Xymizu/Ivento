# DESIGN.md — Web komunitas & event developer

Gabungan 8 referensi. Nama, logo, dan maskot di dokumen ini placeholder: jangan pakai aset Google, GitHub, atau brand lain.

## 0. Yang diambil dari referensi

| Referensi | Diambil |
|---|---|
| Poster komunitas (1–5) | warna pastel, garis luar gelap, bentuk bertakik, pill, label monospace |
| Landing event (6) | grid bergaris, mozaik blok, wordmark raksasa, footer bersekat |
| Landing avatar (7) | hero rata tengah, kartu kipas, label kursor |
| Kartu aplikasi (8) | kartu bertakik, tumpukan avatar, versi foto penuh |

## 1. Prinsip
1. Datar dan bergaris: outline 1.5px, tanpa gradasi dan bayangan tebal.
2. Seperti balok kode: kotak membulat yang saling menyambung.
3. Ramah: satu maskot dan bentuk geometris sebagai hiasan, tidak berlebihan.

## 2. Token

```css
:root {
  --bg: #F0F0F0;      --surface: #FFFFFF;   --ink: #1D1D1D;   --muted: #5F6368;
  --green: #34A555;   --green-2: #5CDC6F;   --green-3: #CCF6C6;
  --blue: #4186FB;    --cyan: #57CBFE;      --sky: #C1ECF5;
  --red: #EA4335;     --pink: #F4D4D5;      --yellow: #FFD427;
  --line: 1.5px solid var(--ink);
  --r-sm: 12px; --r-md: 20px; --r-lg: 32px; --r-pill: 999px;
  --s1: 8px; --s2: 16px; --s3: 24px; --s4: 40px; --s5: 64px; --s6: 112px;
}
```

Aturan warna: satu section memakai satu keluarga warna. Teks di atas semua warna terang memakai `--ink`. `--red` hanya untuk status live atau penting.

## 3. Tipografi
- **Figtree** (400, 600, 700): judul dan body.
- **JetBrains Mono** (400): tag, handle, nomor seri, tanggal.

| Peran | Desktop | Mobile | Bobot | Line-height |
|---|---|---|---|---|
| Display | 96px | 48px | 700 | 1.0 |
| H1 | 64px | 36px | 700 | 1.05 |
| H2 | 40px | 28px | 700 | 1.15 |
| H3 | 24px | 20px | 600 | 1.3 |
| Body | 18px | 16px | 400 | 1.55 |
| Tag (mono) | 14px | 13px | 400 | 1.3 |

Gaya judul khas: campur bobot, misalnya "Halo **devs!**".

## 4. Grid
Kontainer 1200px, 12 kolom, gap 24px. Padding samping 32px (mobile 16px). Section boleh dibatasi garis penuh selebar layar.

## 5. Navbar
Tinggi 64px, latar `--bg`, garis bawah, sticky. Tiap item berada di sel sendiri yang dipisah garis vertikal.

```
| LOGO | Event | Belajar | Sponsor |        | Masuk | [Daftar ↗] |
```

Sel "Daftar" blok penuh `--green`, teks `--ink`. Mobile: logo, tombol Daftar, hamburger.

## 6. Hero

```
              ( @komunitas )                 <- pill gelap, mono
        Belajar, Bikin, Bareng.              <- Display
     Satu kalimat penjelasan, maks 2 baris
        [ Gabung ]   [ Lihat event → ]
   ◄label                          label►    <- label kursor
      /▢\   /▢\   |▢▢|   /▢\   /▢\          <- kartu kipas
```

- Tinggi `min(100svh, 860px)`, isi rata tengah, padding atas 80px.
- 5 kartu 240×320px, rotasi -12°, -6°, 0°, 6°, 12°. Kartu tengah naik 32px. Bagian bawah terpotong tepi section.
- Warna kartu: blue, pink, cyan, green-2, yellow.
- Dua label kursor (pill kecil + panah) berisi nama anggota.
- Mobile: 3 kartu saja, tanpa label kursor, tombol selebar layar.

## 7. Tombol

| Jenis | Tampilan |
|---|---|
| Utama | pill `--ink`, teks putih, 14×28px |
| Aksen | pill `--green`, teks `--ink`, outline |
| Sekunder | pill transparan, outline |
| Blok | persegi radius 8px, teks kiri, ↗ kanan, lebar penuh |

Hover: naik 2px dengan bayangan padat `2px 2px 0 var(--ink)`. Focus: ring 3px `--blue`, offset 2px. Tinggi minimal 44px.

## 8. Kartu

Semua kartu: outline `--line`, radius `--r-md`, padding 24px.

**A. Kartu event (bertakik)**
```
+---------------------------+
|        gambar 4:3         |
|                 ____( ⋮ ) |
|________________/          |
| 12 Jan · Buka             |  <- meta mono
| Judul event, maks 2 baris |
| ------------------------- |
| (o)(o)(o)+3      [ic][ic] |  <- peserta, topik
+---------------------------+
```
Radius 32px. Avatar 40px, saling menimpa 10px, ring putih 2px. Takik dibuat dengan SVG atau `mask`; outline mengikuti bentuknya.

**B. Kartu foto penuh:** foto memenuhi kartu, blur dan overlay gelap di 45% bawah, teks putih. Untuk event unggulan.

**C. Kartu tips:** tag pill gelap "Tips #01", blok judul `--blue` dengan lidah bertakik di bawah, lalu blok isi outline yang menempel.

**D. Kartu ajakan:** blok `--green-3` bertingkat dua (judul tebal di atas, baris tipis di bawah, geser 64px).

**E. Kartu statistik:** angka Display, keterangan satu baris, latar pastel.

Grid: 3 kolom, tablet 2, mobile 1.

## 9. Elemen lain
- **Chip:** pill outline, 6×14px, mono.
- **Badge live:** pill putih, titik `--red` berdenyut, teks "LIVE".
- **Hiasan:** kurung kurawal besar, `//`, `< >`, globe garis, spiral. Maksimal 3 per layar, `aria-hidden`.
- **Mozaik:** grid 3×2 kotak rapat berisi maskot, pola piksel, titik, dan simbol terminal.
- **Input:** tinggi 48px, outline, radius 12px, label di atas.

## 10. Urutan halaman
1. Navbar
2. Hero
3. Event terdekat (kartu B besar + 2 kartu A)
4. Tentang: mozaik kiri, teks `bergaya-slug/` dan tombol blok kanan
5. Tips terbaru (kartu C)
6. Anggota dan statistik (kartu E)
7. Sponsor: grid sel bergaris, logo monokrom
8. CTA (kartu D)
9. Footer

## 11. Footer

```
+--------------------------------------------------------+
| Jelajahi      | Komunitas     | Info event via email   |
| Event         | Instagram     | [ email        ] [→]   |
| Belajar       | Discord       |                        |
| Sponsor       | GitHub        |                        |
+--------------------------------------------------------+
|  ◆ NAMAKOMUNITAS’27                                    |  <- wordmark
+--------------------------------------------------------+
| © 2027 Nama | Kode etik | Privasi |  ikon sosmed | >_  |
+--------------------------------------------------------+
```

- Latar `--bg`, semua sel dipisah garis 1px.
- Wordmark: selebar kontainer (`clamp(48px, 13vw, 180px)`), bobot 700, `--ink`, apostrof `--green`.
- Bar bawah tinggi 48px, teks 13px.
- Sel `>_` berisi perintah iseng, misalnya `echo "halo" >> komunitas.txt`, sebagai easter egg.
- Mobile: kolom ditumpuk, bar bawah jadi 2 baris.

## 12. Motion
- Kartu kipas menyebar saat halaman dimuat, 600ms, jeda 60ms per kartu.
- Hover kartu: naik 4px, kartu kipas diluruskan.
- Label kursor melayang pelan.
- Matikan semua saat `prefers-reduced-motion`.

## 13. Aksesibilitas
- Jangan pakai teks putih kecil di atas hijau atau cyan.
- Status selalu ada teksnya, bukan warna saja.
- Semua kartu dan menu bisa diakses lewat keyboard.

## 14. Breakpoint
`≥1024px` desktop · `640–1023px` tablet · `<640px` mobile
