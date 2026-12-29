import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setCredentialPassword } from './accounts.js';
import { prisma } from './db.js';
import { env } from './env.js';
import { detectImageMime, savePoster, uploadDir } from './uploads.js';
import './env.js';

type DemoWindow = { name: string; startsAt: string; endsAt: string; price: number };

type DemoEvent = {
  slug: string;
  name: string;
  venue: string;
  city: string;
  address: string;
  startsAt: string;
  description: string;
  lineup: string;
  schedule: string;
  categories: { name: string; price: number; quota: number; saleWindows?: DemoWindow[] }[];
};

const demoEvents: DemoEvent[] = [
  {
    slug: 'coldplay',
    name: '[DUMMY] Coldplay Tribute: Music of the Spheres Night',
    venue: 'Stadion Utama Gelora Bung Karno (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Pintu Satu Senayan, Gelora, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-03-14T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Coldplay. Malam penuh lagu-lagu populer bergaya Coldplay dengan panggung bercahaya dan 60.000 penonton.',
    lineup: 'Coldplay Tribute Band (dummy)\nSpecial Guest: Neon Choir (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1500000, quota: 500 },
      { name: 'Tribune', price: 750000, quota: 800 },
      { name: 'VIP Package', price: 3500000, quota: 80 },
    ],
  },
  {
    slug: 'taylor',
    name: '[DUMMY] Taylor Tribute: The Eras Night',
    venue: 'Jakarta International Stadium (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Danau Sunter Barat, Tanjung Priok, Jakarta Utara (alamat dummy)',
    startsAt: '2027-05-22T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Taylor Swift. Perjalanan lintas era dengan kostum, kraftangan friendship bracelet, dan panggung berbentuk hati.',
    lineup: 'Taylor Tribute Show (dummy)\nOpening: Acoustic Corner (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka akustik\n20.15 Penampilan utama\n23.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1800000, quota: 600 },
      { name: 'Tribune', price: 950000, quota: 900 },
      { name: 'VIP Package', price: 4200000, quota: 60 },
    ],
  },
  {
    slug: 'blackpink',
    name: '[DUMMY] BLACKPINK Tribute: Born Pink Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2026-12-30T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi BLACKPINK. Panggung neon pink-hitam dengan koreografi energik dan zona lightstick untuk penggemar.',
    lineup: 'BLACKPINK Tribute Dancers (dummy)\nDJ Set: Pink Room (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 DJ Set\n20.00 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1650000, quota: 450 },
      { name: 'Tribune', price: 850000, quota: 700 },
      { name: 'VIP Package', price: 3900000, quota: 70 },
    ],
  },
  {
    slug: 'dewa',
    name: '[DUMMY] Dewa 19 Tribute: Anniversary Rock Night',
    venue: 'Gelora Bung Tomo (DUMMY)',
    city: 'Surabaya',
    address: 'Jl. Tambak Osowilangun, Benowo, Surabaya (alamat dummy)',
    startsAt: '2027-10-02T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Dewa 19. Konser rock nostalgia dengan lagu-lagu legendaris Indonesia dan panggung api-aspirasi.',
    lineup: 'Dewa 19 Tribute Band (dummy)\nOpening: Rock School Surabaya (dummy)',
    schedule: '16.30 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 750000, quota: 1000 },
      { name: 'Tribune', price: 450000, quota: 1200 },
      { name: 'VIP Package', price: 2000000, quota: 100 },
    ],
  },
  {
    slug: 'weeknd',
    name: '[DUMMY] The Weeknd Tribute: After Hours Arena',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-07-10T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi The Weeknd. Pertunjukan pop elektronik dengan panggung cahaya neon dan hits era After Hours.',
    lineup: 'The Weeknd Tribute Band (dummy)\nOpening: Midnight Static (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      {
        name: 'Festival (Berdiri)',
        price: 1900000,
        quota: 600,
        saleWindows: [
          {
            name: 'Presale',
            startsAt: '2027-01-15T10:00:00+07:00',
            endsAt: '2027-02-15T23:59:00+07:00',
            price: 1600000,
          },
          {
            name: 'Reguler',
            startsAt: '2027-02-16T10:00:00+07:00',
            endsAt: '2027-07-09T23:59:00+07:00',
            price: 1900000,
          },
        ],
      },
      {
        name: 'Tribune',
        price: 1100000,
        quota: 800,
        saleWindows: [
          {
            name: 'Presale',
            startsAt: '2027-01-15T10:00:00+07:00',
            endsAt: '2027-02-15T23:59:00+07:00',
            price: 900000,
          },
          {
            name: 'Reguler',
            startsAt: '2027-02-16T10:00:00+07:00',
            endsAt: '2027-07-09T23:59:00+07:00',
            price: 1100000,
          },
        ],
      },
      {
        name: 'VIP Package',
        price: 4500000,
        quota: 70,
        saleWindows: [
          {
            name: 'Presale',
            startsAt: '2027-01-15T10:00:00+07:00',
            endsAt: '2027-02-15T23:59:00+07:00',
            price: 4000000,
          },
          {
            name: 'Reguler',
            startsAt: '2027-02-16T10:00:00+07:00',
            endsAt: '2027-07-09T23:59:00+07:00',
            price: 4500000,
          },
        ],
      },
    ],
  },
  {
    slug: 'bts',
    name: '[DUMMY] BTS Tribute: Purple Light Night',
    venue: 'Jakarta International Stadium (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Danau Sunter Barat, Tanjung Priok, Jakarta Utara (alamat dummy)',
    startsAt: '2027-04-24T18:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi BTS. Malam penuh koreografi grup dan lautan lightstick ungu dengan panggung utama lebar.',
    lineup: 'BTS Tribute Crew (dummy)\nOpening: Seoul Dance Unit (dummy)',
    schedule: '16.30 Gerbang dibuka\n18.30 Pembuka\n19.30 Penampilan utama\n22.00 Selesai',
    categories: [
      {
        name: 'Festival (Berdiri)',
        price: 1750000,
        quota: 500,
        saleWindows: [
          {
            name: 'Presale',
            startsAt: '2027-01-05T12:00:00+07:00',
            endsAt: '2027-02-05T23:59:00+07:00',
            price: 1500000,
          },
          {
            name: 'Reguler',
            startsAt: '2027-02-06T10:00:00+07:00',
            endsAt: '2027-04-23T23:59:00+07:00',
            price: 1750000,
          },
        ],
      },
      {
        name: 'Tribune',
        price: 950000,
        quota: 700,
        saleWindows: [
          {
            name: 'Presale',
            startsAt: '2027-01-05T12:00:00+07:00',
            endsAt: '2027-02-05T23:59:00+07:00',
            price: 800000,
          },
          {
            name: 'Reguler',
            startsAt: '2027-02-06T10:00:00+07:00',
            endsAt: '2027-04-23T23:59:00+07:00',
            price: 950000,
          },
        ],
      },
    ],
  },
  {
    slug: 'linkinpark',
    name: '[DUMMY] Linkin Park Tribute: Hybrid Theory Live',
    venue: 'Stadion Gelora Bandung Lautan Api (DUMMY)',
    city: 'Bandung',
    address: 'Jl. Gerbang Tol Moh. Toha, Bandung, Jawa Barat (alamat dummy)',
    startsAt: '2027-06-12T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Linkin Park. Konser rock nu-metal dengan riff gitar berat dan vokal rap-metal.',
    lineup: 'Linkin Park Tribute Band (dummy)\nOpening: Papercut Heroes (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 850000, quota: 900 },
      { name: 'Tribune', price: 500000, quota: 1200 },
      { name: 'VIP Package', price: 2200000, quota: 90 },
    ],
  },
  {
    slug: 'adele',
    name: '[DUMMY] Adele Tribute: An Evening with Adele',
    venue: 'Grand City Convention Hall (DUMMY)',
    city: 'Surabaya',
    address: 'Jl. Walikota Mustajab No. 1, Ketabang, Surabaya (alamat dummy)',
    startsAt: '2027-09-18T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Adele. Konser akustik intim dengan orkestra gesek dan lagu-lagu balada pop.',
    lineup: 'Adele Tribute Singer (dummy)\nSpecial Guest: London String Quartet (dummy)',
    schedule: '18.00 Gerbang dibuka\n19.30 Pembuka orkestra\n20.15 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1400000, quota: 400 },
      { name: 'Tribune', price: 900000, quota: 600 },
      { name: 'VIP Package', price: 3400000, quota: 60 },
    ],
  },
  {
    slug: 'bruno-mars',
    name: '[DUMMY] Bruno Mars Tribute: 24K Magic Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-02-20T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Bruno Mars. Pesta funk-pop dengan panggung brass dan hits era 24K Magic.',
    lineup: 'Bruno Mars Tribute Band (dummy)\nOpening: Funk Nation (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1800000, quota: 600 },
      { name: 'Tribune', price: 1000000, quota: 800 },
      { name: 'VIP Package', price: 4200000, quota: 70 },
    ],
  },
  {
    slug: 'billie-eilish',
    name: '[DUMMY] Billie Eilish Tribute: Hit Me Hard and Soft Night',
    venue: 'Bali Nusa Dua Theater (DUMMY)',
    city: 'Denpasar',
    address: 'Kawasan ITDC Nusa Dua, Badung, Bali (alamat dummy)',
    startsAt: '2027-03-06T19:30:00+08:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Billie Eilish. Pop alternatif bernuansa gelap dengan vokal bisikan dan tata cahaya minim.',
    lineup: 'Billie Eilish Tribute Act (dummy)\nOpening: Bedroom Pop Collective (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1500000, quota: 500 },
      { name: 'Tribune', price: 850000, quota: 700 },
      { name: 'VIP Package', price: 3600000, quota: 50 },
    ],
  },
  {
    slug: 'ed-sheeran',
    name: '[DUMMY] Ed Sheeran Tribute: Loop Pedal Acoustic Night',
    venue: 'Gelora Bung Tomo (DUMMY)',
    city: 'Surabaya',
    address: 'Jl. Tambak Osowilangun, Benowo, Surabaya (alamat dummy)',
    startsAt: '2027-04-10T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Ed Sheeran. Malam akustik dengan loop pedal, gitar folk, dan paduan suara penonton.',
    lineup: 'Ed Sheeran Tribute (dummy)\nOpening: Acoustic Corner (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1300000, quota: 700 },
      { name: 'Tribune', price: 750000, quota: 900 },
      { name: 'VIP Package', price: 3200000, quota: 60 },
    ],
  },
  {
    slug: 'ariana-grande',
    name: '[DUMMY] Ariana Grande Tribute: Sweetener World Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-05-08T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Ariana Grande. Pop R&B dengan vokal tinggi, koreografi ringan, dan panggung serba pastel.',
    lineup: 'Ariana Grande Tribute (dummy)\nOpening: Sweet Choir (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.15 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1600000, quota: 550 },
      { name: 'Tribune', price: 900000, quota: 750 },
      { name: 'VIP Package', price: 3800000, quota: 60 },
    ],
  },
  {
    slug: 'lady-gaga',
    name: '[DUMMY] Lady Gaga Tribute: Chromatica Ball Night',
    venue: 'Jakarta International Stadium (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Danau Sunter Barat, Tanjung Priok, Jakarta Utara (alamat dummy)',
    startsAt: '2027-06-05T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Lady Gaga. Electropop teatrikal dengan kostum ekstravaganza dan lantai dansa raksasa.',
    lineup: 'Lady Gaga Tribute Show (dummy)\nOpening: Haus of Neon (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.45 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1900000, quota: 500 },
      { name: 'Tribune', price: 1100000, quota: 700 },
      { name: 'VIP Package', price: 4500000, quota: 50 },
    ],
  },
  {
    slug: 'dua-lipa',
    name: '[DUMMY] Dua Lipa Tribute: Future Nostalgia Night',
    venue: 'Istora Senayan (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-07-03T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Dua Lipa. Nu-disco dengan bassline dansa, cermin panggung, dan klub retro modern.',
    lineup: 'Dua Lipa Tribute (dummy)\nOpening: Disco Hour (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.15 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1700000, quota: 500 },
      { name: 'Tribune', price: 950000, quota: 650 },
      { name: 'VIP Package', price: 4000000, quota: 50 },
    ],
  },
  {
    slug: 'harry-styles',
    name: '[DUMMY] Harry Styles Tribute: Love on Tour Night',
    venue: 'Stadion Utama Gelora Bung Karno (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Pintu Satu Senayan, Gelora, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-08-14T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Harry Styles. Pop-rock retro dengan nuansa glam, boas bulu, dan panggung melingkar.',
    lineup: 'Harry Styles Tribute (dummy)\nOpening: Golden Hour Band (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.45 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1850000, quota: 700 },
      { name: 'Tribune', price: 1050000, quota: 1000 },
      { name: 'VIP Package', price: 4400000, quota: 70 },
    ],
  },
  {
    slug: 'olivia-rodrigo',
    name: '[DUMMY] Olivia Rodrigo Tribute: GUTS World Night',
    venue: 'Grand City Convention Hall (DUMMY)',
    city: 'Surabaya',
    address: 'Jl. Walikota Mustajab No. 1, Ketabang, Surabaya (alamat dummy)',
    startsAt: '2027-09-04T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Olivia Rodrigo. Pop-punk energik dengan gitar distorsi dan lirik remaja yang relatable.',
    lineup: 'Olivia Rodrigo Tribute (dummy)\nOpening: So What Squad (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1400000, quota: 450 },
      { name: 'Tribune', price: 800000, quota: 650 },
      { name: 'VIP Package', price: 3300000, quota: 50 },
    ],
  },
  {
    slug: 'sabrina-carpenter',
    name: '[DUMMY] Sabrina Carpenter Tribute: Short n Sweet Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-10-09T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Sabrina Carpenter. Pop ceria dengan koreografi playful, brass section, dan panggung penuh warna.',
    lineup: 'Sabrina Carpenter Tribute (dummy)\nOpening: Espresso Trio (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.00 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1500000, quota: 500 },
      { name: 'Tribune', price: 850000, quota: 700 },
      { name: 'VIP Package', price: 3500000, quota: 50 },
    ],
  },
  {
    slug: 'sza',
    name: '[DUMMY] SZA Tribute: SOS R&B Night',
    venue: 'Istora Senayan (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-11-06T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi SZA. R&B alternatif dengan vokal lembut, beat mengambang, dan panggung bernuansa laut.',
    lineup: 'SZA Tribute (dummy)\nOpening: Neo Soul Room (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.15 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1600000, quota: 450 },
      { name: 'Tribune', price: 900000, quota: 600 },
      { name: 'VIP Package', price: 3700000, quota: 50 },
    ],
  },
  {
    slug: 'kendrick-lamar',
    name: '[DUMMY] Kendrick Lamar Tribute: The Big Steppers Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2027-12-04T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Kendrick Lamar. Hip-hop dengan lirik tajam, live band, dan narasi panggung sinematik.',
    lineup: 'Kendrick Lamar Tribute (dummy)\nOpening: West Coast Cypher (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1750000, quota: 500 },
      { name: 'Tribune', price: 1000000, quota: 700 },
      { name: 'VIP Package', price: 4100000, quota: 60 },
    ],
  },
  {
    slug: 'travis-scott',
    name: '[DUMMY] Travis Scott Tribute: Astroworld Night',
    venue: 'Jakarta International Stadium (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Danau Sunter Barat, Tanjung Priok, Jakarta Utara (alamat dummy)',
    startsAt: '2028-01-15T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Travis Scott. Hip-hop trap dengan visual imersif, lampu stadion, dan beat bass besar.',
    lineup: 'Travis Scott Tribute (dummy)\nOpening: Rage Mode DJ (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1900000, quota: 600 },
      { name: 'Tribune', price: 1100000, quota: 800 },
      { name: 'VIP Package', price: 4600000, quota: 60 },
    ],
  },
  {
    slug: 'post-malone',
    name: '[DUMMY] Post Malone Tribute: Twelve Carat Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2028-02-05T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Post Malone. Perpaduan hip-hop, pop, dan rock dengan gitar akustik serta panggung neon.',
    lineup: 'Post Malone Tribute (dummy)\nOpening: Sunflower Duo (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.15 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1650000, quota: 500 },
      { name: 'Tribune', price: 950000, quota: 700 },
      { name: 'VIP Package', price: 3900000, quota: 50 },
    ],
  },
  {
    slug: 'imagine-dragons',
    name: '[DUMMY] Imagine Dragons Tribute: Evolve Arena Night',
    venue: 'Stadion Gelora Bandung Lautan Api (DUMMY)',
    city: 'Bandung',
    address: 'Jl. Gerbang Tol Moh. Toha, Bandung, Jawa Barat (alamat dummy)',
    startsAt: '2028-03-04T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Imagine Dragons. Arena rock elektrik dengan drum besar, synth megah, dan paduan suara penonton.',
    lineup: 'Imagine Dragons Tribute Band (dummy)\nOpening: Radioactive Drumline (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1450000, quota: 800 },
      { name: 'Tribune', price: 850000, quota: 1000 },
      { name: 'VIP Package', price: 3400000, quota: 70 },
    ],
  },
  {
    slug: 'maroon-5',
    name: '[DUMMY] Maroon 5 Tribute: Songs About Jane Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2028-04-08T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Maroon 5. Pop-rock bernuansa funk dengan vokal falsetto dan horn section yang groovy.',
    lineup: 'Maroon 5 Tribute Band (dummy)\nOpening: Sugar Horns (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.15 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1600000, quota: 600 },
      { name: 'Tribune', price: 900000, quota: 800 },
      { name: 'VIP Package', price: 3800000, quota: 60 },
    ],
  },
  {
    slug: 'metallica',
    name: '[DUMMY] Metallica Tribute: Master of Puppets Night',
    venue: 'Stadion Utama Gelora Bung Karno (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Pintu Satu Senayan, Gelora, Jakarta Pusat (alamat dummy)',
    startsAt: '2028-05-13T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Metallica. Thrash metal dengan riff cepat, double pedal, dan panggung penuh efek piroteknik.',
    lineup: 'Metallica Tribute Band (dummy)\nOpening: Heavy Riff School (dummy)',
    schedule: '16.30 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.45 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1500000, quota: 900 },
      { name: 'Tribune', price: 850000, quota: 1200 },
      { name: 'VIP Package', price: 3600000, quota: 80 },
    ],
  },
  {
    slug: 'radiohead',
    name: '[DUMMY] Radiohead Tribute: In Rainbows Night',
    venue: 'Gelora Bung Tomo (DUMMY)',
    city: 'Surabaya',
    address: 'Jl. Tambak Osowilangun, Benowo, Surabaya (alamat dummy)',
    startsAt: '2028-06-10T19:00:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Radiohead. Art rock dengan tekstur gitar berlapis, synth atmosferik, dan tata cahaya eksperimental.',
    lineup: 'Radiohead Tribute Band (dummy)\nOpening: Paranoid Android Ensemble (dummy)',
    schedule: '17.00 Gerbang dibuka\n19.00 Pembuka\n20.00 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1350000, quota: 700 },
      { name: 'Tribune', price: 800000, quota: 900 },
      { name: 'VIP Package', price: 3200000, quota: 60 },
    ],
  },
  {
    slug: 'beyonce',
    name: '[DUMMY] Beyoncé Tribute: Renaissance World Night',
    venue: 'Jakarta International Stadium (DUMMY)',
    city: 'Jakarta',
    address: 'Jl. Danau Sunter Barat, Tanjung Priok, Jakarta Utara (alamat dummy)',
    startsAt: '2028-07-08T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Beyoncé. R&B dan pop dance dengan koreografi formasi besar, kostum mutiara, dan panggung cermin.',
    lineup: 'Beyoncé Tribute Show (dummy)\nOpening: House of Chrome (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.45 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 2000000, quota: 600 },
      { name: 'Tribune', price: 1200000, quota: 800 },
      { name: 'VIP Package', price: 4800000, quota: 60 },
    ],
  },
  {
    slug: 'rihanna',
    name: '[DUMMY] Rihanna Tribute: Diamonds World Night',
    venue: 'Indonesia Arena (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2028-08-12T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Rihanna. R&B pop dengan sentuhan dancehall, vokal kuat, dan panggung berlian bercahaya.',
    lineup: 'Rihanna Tribute (dummy)\nOpening: Caribbean Beat DJ (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1800000, quota: 550 },
      { name: 'Tribune', price: 1000000, quota: 750 },
      { name: 'VIP Package', price: 4200000, quota: 60 },
    ],
  },
  {
    slug: 'eminem',
    name: '[DUMMY] Eminem Tribute: Recovery Rap Night',
    venue: 'Istora Senayan (DUMMY)',
    city: 'Jakarta',
    address: 'Kawasan Gelora Bung Karno, Senayan, Jakarta Pusat (alamat dummy)',
    startsAt: '2028-09-09T19:30:00+07:00',
    description:
      '[DUMMY] Event fiktif untuk demo, bukan konser resmi Eminem. Hip-hop dengan rap cepat, beat Detroit, dan panggung kandang besi industrial.',
    lineup: 'Eminem Tribute (dummy)\nOpening: Detroit Cypher (dummy)',
    schedule: '17.30 Gerbang dibuka\n19.30 Pembuka\n20.15 Penampilan utama\n22.30 Selesai',
    categories: [
      { name: 'Festival (Berdiri)', price: 1700000, quota: 500 },
      { name: 'Tribune', price: 950000, quota: 700 },
      { name: 'VIP Package', price: 4000000, quota: 50 },
    ],
  },
];

const photoFiles: Record<string, string> = {
  coldplay: 'dummy-coldplay.jpg',
  taylor: 'dummy-taylor.png',
  blackpink: 'dummy-blackpink.png',
  dewa: 'dummy-dewa.jpg',
  'bruno-mars': 'dummy-bruno-mars.jpg',
  'billie-eilish': 'dummy-billie-eilish.jpg',
  'ed-sheeran': 'dummy-ed-sheeran.jpg',
  'ariana-grande': 'dummy-ariana-grande.jpg',
  'lady-gaga': 'dummy-lady-gaga.jpg',
  'dua-lipa': 'dummy-dua-lipa.jpg',
  'harry-styles': 'dummy-harry-styles.jpg',
  'olivia-rodrigo': 'dummy-olivia-rodrigo.jpg',
  'sabrina-carpenter': 'dummy-sabrina-carpenter.jpg',
  sza: 'dummy-sza.jpg',
  'kendrick-lamar': 'dummy-kendrick-lamar.jpg',
  'travis-scott': 'dummy-travis-scott.jpg',
  'post-malone': 'dummy-post-malone.jpg',
  'imagine-dragons': 'dummy-imagine-dragons.jpg',
  'maroon-5': 'dummy-maroon-5.jpg',
  metallica: 'dummy-metallica.jpg',
  radiohead: 'dummy-radiohead.jpg',
  beyonce: 'dummy-beyonce.jpg',
  rihanna: 'dummy-rihanna.png',
  eminem: 'dummy-eminem.jpg',
  weeknd: 'dummy-weeknd.jpg',
};
const assetsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/dummy');

const promoterEmail = 'dummy-promotor@demo.test';
const promoterPassword = process.env.SEED_DUMMY_PROMOTOR_PASSWORD ?? 'dummy-promotor-password';
const promoter = await prisma.user.upsert({
  where: { email: promoterEmail },
  update: {
    name: 'Promotor Dummy',
    organization: 'Ivento Demo (DUMMY)',
    contactWa: '6281234567890',
    role: 'promotor',
    status: 'approved',
    rejectionReason: null,
    emailVerified: true,
  },
  create: {
    email: promoterEmail,
    name: 'Promotor Dummy',
    organization: 'Ivento Demo (DUMMY)',
    contactWa: '6281234567890',
    role: 'promotor',
    status: 'approved',
    emailVerified: true,
  },
});
await setCredentialPassword(promoter.id, promoterPassword);

for (const demo of demoEvents) {
  const filename = photoFiles[demo.slug];
  let posterUrl: string | null = null;
  if (filename) {
    const source = path.join(assetsDir, filename);
    if (!existsSync(source)) throw new Error(`Foto dummy belum ada: ${source}`);
    if (env.STORAGE_DRIVER === 'r2') {
      const buffer = readFileSync(source);
      const mime = detectImageMime(buffer);
      if (!mime) throw new Error(`Foto dummy bukan gambar valid: ${source}`);
      posterUrl = (await savePoster(buffer, mime)).url;
    } else {
      copyFileSync(source, path.join(uploadDir, filename));
      posterUrl = `/uploads/${filename}`;
    }
  }

  const data = {
    venue: demo.venue,
    startsAt: new Date(demo.startsAt),
    posterUrl,
    published: true,
    promoterId: promoter.id,
    status: 'approved' as const,
    publishedAt: new Date(),
    rejectionReason: null,
    description: demo.description,
    city: demo.city,
    categoryLabel: 'Konser Musik (DUMMY)',
    venueAddress: demo.address,
    mapUrl: null,
    lineup: demo.lineup,
    schedule: demo.schedule,
    faq: [
      {
        question: 'Apakah ini acara resmi?',
        answer: 'Bukan. Ini data dummy untuk demo Ivento dan tidak terafiliasi dengan artis mana pun.',
      },
      {
        question: 'Apakah tiket ini berlaku?',
        answer: 'Tidak. Pembelian hanya untuk pengujian pembayaran sandbox.',
      },
    ],
  };

  const existing = await prisma.event.findFirst({
    where: { name: demo.name, promoterId: promoter.id },
    select: { id: true },
  });
  const event = existing
    ? await prisma.event.update({ where: { id: existing.id }, data })
    : await prisma.event.create({ data: { name: demo.name, ...data } });

  for (const category of demo.categories) {
    const existingCategory = await prisma.category.findFirst({
      where: { eventId: event.id, name: category.name },
      select: { id: true },
    });
    const categoryId = existingCategory
      ? (
          await prisma.category.update({
            where: { id: existingCategory.id },
            data: { price: category.price, quota: category.quota },
          })
        ).id
      : (
          await prisma.category.create({
            data: { eventId: event.id, name: category.name, price: category.price, quota: category.quota },
          })
        ).id;
    for (const window of category.saleWindows ?? []) {
      const data = {
        startsAt: new Date(window.startsAt),
        endsAt: new Date(window.endsAt),
        price: window.price,
      };
      const existingWindow = await prisma.saleWindow.findFirst({
        where: { categoryId, name: window.name },
        select: { id: true },
      });
      if (existingWindow) {
        await prisma.saleWindow.update({ where: { id: existingWindow.id }, data });
      } else {
        await prisma.saleWindow.create({
          data: { categoryId, name: window.name, ...data },
        });
      }
    }
  }
  console.log(`Seed dummy event: ${demo.name} (${event.id})`);
}

console.log(`Seed dummy promotor: ${promoter.email}`);
await prisma.$disconnect();
