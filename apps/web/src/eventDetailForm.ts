import type { EventDetailInput, EventDetails } from './api';

export type EventDetailForm = {
  description: string;
  city: string;
  category_label: string;
  venue_address: string;
  map_url: string;
  lineup: string;
  schedule: string;
  faq: string;
};

export const emptyDetailForm: EventDetailForm = {
  description: '',
  city: '',
  category_label: '',
  venue_address: '',
  map_url: '',
  lineup: '',
  schedule: '',
  faq: '',
};

export function detailFormFromEvent(event: EventDetails): EventDetailForm {
  return {
    description: event.description ?? '',
    city: event.city ?? '',
    category_label: event.category_label ?? '',
    venue_address: event.venue_address ?? '',
    map_url: event.map_url ?? '',
    lineup: event.lineup ?? '',
    schedule: event.schedule ?? '',
    faq: event.faq.map((item) => `${item.question} | ${item.answer}`).join('\n'),
  };
}

export function parseFaq(text: string): { question: string; answer: string }[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const index = line.indexOf('|');
      if (index < 0) return [];
      const question = line.slice(0, index).trim();
      const answer = line.slice(index + 1).trim();
      return question && answer ? [{ question, answer }] : [];
    });
}

export function detailFormPayload(form: EventDetailForm): EventDetailInput {
  const text = (value: string) => value.trim() || null;
  const faq = parseFaq(form.faq);
  return {
    description: text(form.description),
    city: text(form.city),
    category_label: text(form.category_label),
    venue_address: text(form.venue_address),
    map_url: text(form.map_url),
    lineup: text(form.lineup),
    schedule: text(form.schedule),
    faq: faq.length > 0 ? faq : null,
  };
}
