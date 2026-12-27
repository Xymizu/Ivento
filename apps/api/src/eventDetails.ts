import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';

export const faqItemSchema = z.object({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(2000),
});

export const eventDetailFields = {
  description: z.string().trim().max(10000).nullable(),
  city: z.string().trim().max(120).nullable(),
  category_label: z.string().trim().max(120).nullable(),
  venue_address: z.string().trim().max(500).nullable(),
  map_url: z
    .string()
    .trim()
    .max(1000)
    .url('URL peta tidak valid')
    .refine((value) => /^https?:\/\//i.test(value), 'URL peta harus http atau https')
    .nullable(),
  lineup: z.string().trim().max(5000).nullable(),
  schedule: z.string().trim().max(5000).nullable(),
  faq: z.array(faqItemSchema).max(50).nullable(),
};

export type EventDetailInput = {
  description?: string | null;
  city?: string | null;
  category_label?: string | null;
  venue_address?: string | null;
  map_url?: string | null;
  lineup?: string | null;
  schedule?: string | null;
  faq?: { question: string; answer: string }[] | null;
};

export function detailData(body: EventDetailInput) {
  return {
    description: body.description,
    city: body.city,
    categoryLabel: body.category_label,
    venueAddress: body.venue_address,
    mapUrl: body.map_url,
    lineup: body.lineup,
    schedule: body.schedule,
    faq:
      body.faq === undefined
        ? undefined
        : body.faq === null
          ? Prisma.DbNull
          : (body.faq as Prisma.InputJsonValue),
  };
}

export function faqList(value: unknown): { question: string; answer: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as { question?: unknown }).question === 'string' &&
      typeof (item as { answer?: unknown }).answer === 'string'
    ) {
      return [{ question: (item as { question: string }).question, answer: (item as { answer: string }).answer }];
    }
    return [];
  });
}

type DetailRow = {
  description: string | null;
  city: string | null;
  categoryLabel: string | null;
  venueAddress: string | null;
  mapUrl: string | null;
  lineup: string | null;
  schedule: string | null;
  faq: unknown;
};

export function toDetailFields(event: DetailRow) {
  return {
    description: event.description,
    city: event.city,
    category_label: event.categoryLabel,
    venue_address: event.venueAddress,
    map_url: event.mapUrl,
    lineup: event.lineup,
    schedule: event.schedule,
    faq: faqList(event.faq),
  };
}
