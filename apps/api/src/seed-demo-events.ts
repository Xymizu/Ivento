import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setCredentialPassword } from './accounts.js';
import { prisma } from './db.js';
import { uploadDir } from './uploads.js';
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
];

const photoFiles: Record<string, string> = {
  coldplay: 'dummy-coldplay.jpg',
  taylor: 'dummy-taylor.png',
  blackpink: 'dummy-blackpink.png',
  dewa: 'dummy-dewa.jpg',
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
  if (filename) {
    const source = path.join(assetsDir, filename);
    if (!existsSync(source)) throw new Error(`Foto dummy belum ada: ${source}`);
    copyFileSync(source, path.join(uploadDir, filename));
  }

  const data = {
    venue: demo.venue,
    startsAt: new Date(demo.startsAt),
    posterUrl: filename ? `/uploads/${filename}` : null,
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
