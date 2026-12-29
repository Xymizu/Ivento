import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  approveEvent,
  createCategory,
  deleteCategory,
  deleteEvent,
  updateCategory,
  updateEvent,
  uploadPoster,
} from './api';
import type { AdminCategory, AdminEvent } from './api';
import { EventDetailFields } from './EventDetailFields';
import { PosterFileInput } from './PosterFileInput';
import { detailFormFromEvent, detailFormPayload } from './eventDetailForm';
import type { EventDetailForm } from './eventDetailForm';
import { useLanguage } from './i18n';

type Shared = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
};

type CardProps = Shared & {
  event: AdminEvent;
  onChanged: (event: AdminEvent) => void;
  onDeleted: () => void;
};

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventCard({ token, event, describeError, onChanged, onDeleted }: CardProps) {
  const { t } = useLanguage();
  const [name, setName] = useState(event.name);
  const [venue, setVenue] = useState(event.venue);
  const [startsAt, setStartsAt] = useState(toLocalInput(event.starts_at));
  const [posterUrl, setPosterUrl] = useState(event.poster_url ?? '');
  const [published, setPublished] = useState(event.published);
  const [featured, setFeatured] = useState(event.featured);
  const [detail, setDetail] = useState<EventDetailForm>(() => detailFormFromEvent(event));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const idPrefix = `event-${event.id}`;

  async function pickPoster(file: File | undefined) {
    if (!file) return;
    setUploadBusy(true);
    setError('');
    try {
      setPosterUrl((await uploadPoster(token, file)).url);
    } catch (err) {
      setError(describeError(err, t.uploadPosterError));
    } finally {
      setUploadBusy(false);
    }
  }

  useEffect(() => {
    setName(event.name);
    setVenue(event.venue);
    setStartsAt(toLocalInput(event.starts_at));
    setPosterUrl(event.poster_url ?? '');
    setPublished(event.published);
    setFeatured(event.featured);
    setDetail(detailFormFromEvent(event));
  }, [event]);

  async function run(action: () => Promise<AdminEvent>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      const saved = await action();
      setPublished(saved.published);
      setFeatured(saved.featured);
      onChanged(saved);
    } catch (err) {
      setError(describeError(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    void run(
      () =>
        updateEvent(token, event.id, {
          name,
          venue,
          starts_at: new Date(startsAt).toISOString(),
          poster_url: posterUrl.trim() || null,
          published,
          featured,
          ...detailFormPayload(detail),
        }),
      t.saveEventError,
    );
  }

  function togglePublished() {
    void run(
      () =>
        !event.published && event.status === 'pending_review'
          ? approveEvent(token, event.id)
          : updateEvent(token, event.id, { published: !event.published }),
      t.togglePublishError,
    );
  }

  async function remove() {
    if (!window.confirm(t.deleteEventConfirm(event.name))) return;
    setBusy(true);
    setError('');
    try {
      await deleteEvent(token, event.id);
      onDeleted();
    } catch (err) {
      setError(describeError(err, t.deleteEventError));
      setBusy(false);
    }
  }

  function replaceCategory(updated: AdminCategory) {
    onChanged({
      ...event,
      categories: event.categories.map((c) => (c.id === updated.id ? updated : c)),
    });
  }

  return (
    <article className="event-card" aria-labelledby={`${idPrefix}-title`}>
      <div className="event-head">
        <h3 id={`${idPrefix}-title`}>{event.name}</h3>
        <span className={event.published && event.status === 'approved' ? 'state live' : 'state'}>
          {event.status === 'pending_review'
            ? t.statusPendingReview
            : event.status === 'rejected'
              ? t.statusRejected
              : event.published
                ? t.statusPublished
                : event.status === 'draft'
                  ? 'Draft'
                  : t.statusHidden}
        </span>
      </div>
      {event.promoter && (
        <p className="meta">
          {t.promoterPrefix}
          {event.promoter.organization ?? event.promoter.name ?? event.promoter.email}
        </p>
      )}
      {event.status === 'rejected' && event.rejection_reason && (
        <p className="meta">
          {t.rejectionReasonPrefix}
          {event.rejection_reason}
        </p>
      )}

      <form onSubmit={save} className="event-form">
        <fieldset className="form-section">
          <legend>{t.formMainInfo}</legend>
          <div className="form-grid">
            <label className="span-2">
              {t.eventNameLabel}
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label>
              {t.venueLabel}
              <input value={venue} onChange={(e) => setVenue(e.target.value)} required />
            </label>
            <label>
              {t.startsAtLabel}
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </label>
            <div className="span-2 poster-upload">
              <PosterFileInput
                label={t.replacePoster}
                hint={t.posterHint}
                posterUrl={posterUrl}
                onPick={(file) => void pickPoster(file)}
                disabled={uploadBusy}
              />
              {posterUrl && (
                <img
                  className="poster-preview"
                  src={posterUrl}
                  alt={t.posterAlt(event.name)}
                  width={1200}
                  height={900}
                />
              )}
            </div>
            <label className="span-2">
              {t.posterUrlLabel}
              <input
                type="text"
                inputMode="url"
                placeholder="https://..."
                value={posterUrl}
                onChange={(e) => setPosterUrl(e.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <EventDetailFields idPrefix={idPrefix} value={detail} onChange={setDetail} />
        <label className="check">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          {t.visibleToBuyers}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={featured}
            onChange={(e) => setFeatured(e.target.checked)}
          />
          {t.featureEvent}
        </label>
        <div className="actions">
          <button type="submit" disabled={busy || uploadBusy}>
            {busy ? t.processing : uploadBusy ? t.uploadingPoster : t.saveEvent}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={togglePublished}
            disabled={busy || uploadBusy}
          >
            {event.published ? t.hideEvent : t.publishEvent}
          </button>
          <button
            type="button"
            className="danger"
            onClick={remove}
            disabled={busy || uploadBusy}
          >
            {t.deleteEventButton}
          </button>
        </div>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <div className="categories">
        <h4>{t.ticketCategoriesTitle}</h4>
        {event.categories.length === 0 ? (
          <p className="empty">{t.noCategoriesHint}</p>
        ) : (
          event.categories.map((category) => (
            <CategoryRow
              key={category.id}
              token={token}
              category={category}
              describeError={describeError}
              onSaved={replaceCategory}
              onDeleted={() =>
                onChanged({
                  ...event,
                  categories: event.categories.filter((c) => c.id !== category.id),
                })
              }
            />
          ))
        )}
        <AddCategoryForm
          token={token}
          eventId={event.id}
          describeError={describeError}
          onCreated={(created) => onChanged({ ...event, categories: [...event.categories, created] })}
        />
      </div>
    </article>
  );
}

type RowProps = Shared & {
  category: AdminCategory;
  onSaved: (category: AdminCategory) => void;
  onDeleted: () => void;
};

function CategoryRow({ token, category, describeError, onSaved, onDeleted }: RowProps) {
  const { t } = useLanguage();
  const [name, setName] = useState(category.name);
  const [price, setPrice] = useState(String(category.price));
  const [quota, setQuota] = useState(String(category.quota));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prefix = `cat-${category.id}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(
        await updateCategory(token, category.id, {
          name,
          price: Number(price),
          quota: Number(quota),
        }),
      );
    } catch (err) {
      setError(describeError(err, t.saveCategoryError));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t.deleteCategoryConfirm(category.name))) return;
    setBusy(true);
    setError('');
    try {
      await deleteCategory(token, category.id);
      onDeleted();
    } catch (err) {
      setError(describeError(err, t.deleteCategoryError));
      setBusy(false);
    }
  }

  return (
    <div className="category">
      <form onSubmit={save} className="category-row">
        <label htmlFor={`${prefix}-name`}>
          {t.categoryNameLabel}
          <input id={`${prefix}-name`} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label htmlFor={`${prefix}-price`}>
          {t.priceIdrLabel}
          <input
            id={`${prefix}-price`}
            type="number"
            min={0}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
        <label htmlFor={`${prefix}-quota`}>
          {t.quotaLabel}
          <input
            id={`${prefix}-quota`}
            type="number"
            min={0}
            step={1}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
            required
          />
        </label>
        <p className="metric">
          {t.takenLabel} <strong>{category.taken}</strong>
        </p>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t.processing : t.saveButton}
          </button>
          <button type="button" className="danger" onClick={remove} disabled={busy}>
            {t.deleteButton}
          </button>
        </div>
      </form>
      {Number(price) > 0 && Number(price) < 30000 && (
        <p className="field-hint">{t.lowTicketHint}</p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type AddProps = Shared & {
  eventId: string;
  onCreated: (category: AdminCategory) => void;
};

function AddCategoryForm({ token, eventId, describeError, onCreated }: AddProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [quota, setQuota] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prefix = `add-cat-${eventId}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createCategory(token, eventId, {
        name,
        price: Number(price),
        quota: Number(quota),
      });
      onCreated(created);
      setName('');
      setPrice('');
      setQuota('');
    } catch (err) {
      setError(describeError(err, t.addCategoryError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="category add">
      <form onSubmit={submit} className="category-row">
        <label htmlFor={`${prefix}-name`}>
          {t.newCategoryLabel}
          <input
            id={`${prefix}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.newCategoryPlaceholder}
            required
          />
        </label>
        <label htmlFor={`${prefix}-price`}>
          {t.priceIdrLabel}
          <input
            id={`${prefix}-price`}
            type="number"
            min={0}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="100000"
            required
          />
        </label>
        <label htmlFor={`${prefix}-quota`}>
          {t.quotaLabel}
          <input
            id={`${prefix}-quota`}
            type="number"
            min={0}
            step={1}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
            placeholder="100"
            required
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t.saving : t.addCategoryButton}
          </button>
        </div>
      </form>
      {Number(price) > 0 && Number(price) < 30000 && (
        <p className="field-hint">{t.lowTicketHint}</p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
