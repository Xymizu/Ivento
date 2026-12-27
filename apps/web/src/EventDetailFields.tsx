import type { EventDetailForm } from './eventDetailForm';
import { useLanguage } from './i18n';

type Props = {
  idPrefix: string;
  value: EventDetailForm;
  onChange: (value: EventDetailForm) => void;
};

export function EventDetailFields({ idPrefix, value, onChange }: Props) {
  const { t } = useLanguage();

  function set(field: keyof EventDetailForm, next: string) {
    onChange({ ...value, [field]: next });
  }

  return (
    <fieldset className="form-section">
      <legend>{t.detailFieldsLegend}</legend>
      <div className="form-grid">
        <label className="span-2">
          {t.fieldDescription}
          <textarea
            id={`${idPrefix}-description`}
            rows={4}
            value={value.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </label>
        <label>
          {t.fieldCity}
          <input value={value.city} onChange={(e) => set('city', e.target.value)} />
        </label>
        <label>
          {t.fieldEventCategory}
          <input
            value={value.category_label}
            onChange={(e) => set('category_label', e.target.value)}
            placeholder={t.eventCategoryPlaceholder}
          />
        </label>
        <label className="span-2">
          {t.fieldVenueAddress}
          <input
            value={value.venue_address}
            onChange={(e) => set('venue_address', e.target.value)}
          />
        </label>
        <label className="span-2">
          {t.fieldMapUrl}
          <input
            type="url"
            value={value.map_url}
            onChange={(e) => set('map_url', e.target.value)}
            placeholder="https://maps.example.com/..."
          />
        </label>
        <label>
          Lineup
          <textarea
            rows={3}
            value={value.lineup}
            onChange={(e) => set('lineup', e.target.value)}
            placeholder={t.lineupPlaceholder}
          />
        </label>
        <label>
          {t.fieldSchedule}
          <textarea
            rows={3}
            value={value.schedule}
            onChange={(e) => set('schedule', e.target.value)}
            placeholder={t.schedulePlaceholder}
          />
        </label>
        <label className="span-2">
          {t.fieldFaq}
          <textarea
            rows={3}
            value={value.faq}
            onChange={(e) => set('faq', e.target.value)}
            placeholder={t.faqPlaceholder}
          />
        </label>
      </div>
    </fieldset>
  );
}
