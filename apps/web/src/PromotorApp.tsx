import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ApiError,
  createPromotorEvent,
  getMe,
  listPromotorEvents,
  listPromotorPetugas,
  listPromotorStaff,
  login,
  logout,
  setPromotorStaff,
  submitPromotorEvent,
  updatePromotorEvent,
  uploadPoster,
} from './api';
import type { PromotorEvent } from './api';
import { Admin } from './Admin';
import { EventDetailFields } from './EventDetailFields';
import { PromotorDashboardStats } from './PromotorDashboardStats';
import { PromotorPromos } from './PromotorPromos';
import { PromotorSaleWindows } from './PromotorSaleWindows';
import { DashboardLayout, SiteFooter, SiteHeader } from './SiteChrome';
import { formatters, useLanguage } from './i18n';
import {
  detailFormFromEvent,
  detailFormPayload,
  emptyDetailForm,
} from './eventDetailForm';
import type { EventDetailForm } from './eventDetailForm';

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PromotorApp() {
  const { t } = useLanguage();
  const [role, setRole] = useState<'promotor' | 'admin' | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((me) => {
        if (cancelled) return;
        if (me.role === 'promotor' || me.role === 'admin') setRole(me.role);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = useCallback(() => {
    setRole(null);
    setEmail('');
    setPassword('');
    setError('');
    void logout().catch(() => {});
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login(email, password);
      if (result.role !== 'promotor' && result.role !== 'admin') {
        throw new Error(t.promotorBadRole);
      }
      setRole(result.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.promotorLoginError);
      setChecking(false);
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <div id="top" className="site-shell">
        <SiteHeader />
        <main className="page narrow auth-page">
          <p role="status">{t.verifyChecking}</p>
        </main>
      </div>
    );
  }

  if (!role) {
    return (
      <div id="top" className="site-shell">
        <SiteHeader />
        <main className="page narrow auth-page">
          <div className="auth-head">
            <p className="hero-tag auth-tag">{t.promotorTag}</p>
            <h1>{t.loginPromotorTitle}</h1>
            <p className="meta">{t.promotorLoginBody}</p>
          </div>
          <form onSubmit={handleLogin} className="panel auth-card">
            <label>
              Email
              <input
                type="email"
                autoComplete="username"
                placeholder={t.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                placeholder={t.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy}>
              {busy ? t.promotorLoginBusy : t.promotorLoginSubmit}
            </button>
            <div className="auth-links">
              <p className="meta">
                {t.promotorNoAccount} <a href="/promotor/register">{t.registerPromotorLink}</a>
              </p>
              <p className="meta">
                <a href="/">{t.promotorBack}</a>
              </p>
            </div>
          </form>
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div id="top" className="site-shell">
      <SiteHeader hideNav />
      {role === 'admin' ? (
        <Admin key={role} token={role} onLogout={handleLogout} />
      ) : (
        <PromotorDashboard key={role} token={role} onLogout={handleLogout} />
      )}
      <SiteFooter />
    </div>
  );
}

type PromotorTab = 'dashboard' | 'event' | 'promo';

function PromotorDashboard({ token, onLogout }: { token: string; onLogout: () => void }) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<PromotorTab>('dashboard');
  const [events, setEvents] = useState<PromotorEvent[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const promotorTabs: { key: PromotorTab; label: string }[] = [
    { key: 'dashboard', label: t.tabDashboard },
    { key: 'event', label: t.tabEvent },
    { key: 'promo', label: t.tabPromo },
  ];

  const describeError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return t.sessionEnded;
      }
      return err instanceof Error ? err.message : fallback;
    },
    [onLogout, t],
  );

  useEffect(() => {
    let cancelled = false;
    listPromotorEvents(token)
      .then((data) => {
        if (!cancelled) setEvents(data);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadEventsError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt, describeError, t]);

  const replaceEvent = (updated: PromotorEvent) =>
    setEvents((list) => list?.map((e) => (e.id === updated.id ? updated : e)) ?? list);

  return (
    <DashboardLayout
      eyebrow={t.promotorEyebrow}
      title={t.promotorDashboardTitle}
      tabs={promotorTabs}
      active={tab}
      onSelect={setTab}
      onLogout={onLogout}
    >
      {tab === 'dashboard' && (
        <PromotorDashboardStats token={token} events={events ?? []} describeError={describeError} />
      )}

      {tab === 'event' && (
        <>
          <CreatePromotorEvent
            token={token}
            describeError={describeError}
            onCreated={(created) => setEvents((list) => [...(list ?? []), created])}
          />

          <section aria-labelledby="promotor-events-title" className="section">
            <h2 id="promotor-events-title">{t.myEventsTitle}</h2>
            {error ? (
              <div className="notice error" role="alert">
                <p>
                  {t.loadEventsError}: {error}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setEvents(null);
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t.tryAgain}
                </button>
              </div>
            ) : events === null ? (
              <p role="status">{t.loadingEvents}</p>
            ) : events.length === 0 ? (
              <p className="empty">{t.noEventsFormHint}</p>
            ) : (
              <div className="event-list">
                {events.map((event) => (
                  <PromotorEventCard
                    key={event.id}
                    token={token}
                    event={event}
                    describeError={describeError}
                    onChanged={replaceEvent}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'promo' && (
        <PromotorPromos token={token} events={events ?? []} describeError={describeError} />
      )}
    </DashboardLayout>
  );
}

type Shared = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
};

function CreatePromotorEvent({
  token,
  describeError,
  onCreated,
}: Shared & { onCreated: (event: PromotorEvent) => void }) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [detail, setDetail] = useState<EventDetailForm>(emptyDetailForm);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createPromotorEvent(token, {
        name,
        venue,
        starts_at: new Date(startsAt).toISOString(),
        poster_url: posterUrl,
        ...detailFormPayload(detail),
      });
      onCreated(created);
      setName('');
      setVenue('');
      setStartsAt('');
      setPosterUrl(null);
      setDetail(emptyDetailForm);
    } catch (err) {
      setError(describeError(err, t.createEventError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="create-promotor-event-title" className="section panel">
      <h2 id="create-promotor-event-title">{t.newEventDraftTitle}</h2>
      <form onSubmit={submit} className="event-form">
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
              <label>
                {t.posterLabel}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void pickPoster(e.target.files?.[0])}
                />
                <span className="field-hint">{t.posterHint}</span>
              </label>
              {posterUrl && (
                <img
                  className="poster-preview"
                  src={posterUrl}
                  alt={t.posterPreviewAlt}
                  width={1200}
                  height={900}
                />
              )}
            </div>
          </div>
        </fieldset>
        <EventDetailFields idPrefix="new-promotor-event" value={detail} onChange={setDetail} />
        <div className="actions">
          <button type="submit" disabled={busy || uploadBusy}>
            {busy ? t.saving : uploadBusy ? t.uploadingPoster : t.saveDraft}
          </button>
          <span className="field-hint">{t.draftHint}</span>
        </div>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function PromotorEventCard({
  token,
  event,
  describeError,
  onChanged,
}: Shared & { event: PromotorEvent; onChanged: (event: PromotorEvent) => void }) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const statusLabel: Record<PromotorEvent['status'], string> = {
    draft: 'Draft',
    pending_review: t.statusPendingReview,
    approved: t.statusApproved,
    rejected: t.statusRejected,
  };
  const [name, setName] = useState(event.name);
  const [venue, setVenue] = useState(event.venue);
  const [startsAt, setStartsAt] = useState(toLocalInput(event.starts_at));
  const [posterUrl, setPosterUrl] = useState(event.poster_url);
  const [detail, setDetail] = useState<EventDetailForm>(() => detailFormFromEvent(event));
  const [busy, setBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [error, setError] = useState('');
  const editable = event.status === 'draft' || event.status === 'rejected';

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

  function payload() {
    return {
      name,
      venue,
      starts_at: new Date(startsAt).toISOString(),
      poster_url: posterUrl,
      ...detailFormPayload(detail),
    };
  }

  async function run(action: () => Promise<PromotorEvent>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      onChanged(await action());
    } catch (err) {
      setError(describeError(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    void run(() => updatePromotorEvent(token, event.id, payload()), t.saveEventError);
  }

  function submitForReview() {
    void run(async () => {
      if (editable) await updatePromotorEvent(token, event.id, payload());
      return submitPromotorEvent(token, event.id);
    }, t.submitReviewError);
  }

  return (
    <article className="event-card" aria-labelledby={`promotor-event-${event.id}`}>
      <div className="event-head">
        <h3 id={`promotor-event-${event.id}`}>{event.name}</h3>
        <span className={event.status === 'approved' ? 'state live' : 'state'}>
          {statusLabel[event.status]}
        </span>
      </div>
      {event.status === 'rejected' && event.rejection_reason && (
        <p className="error-text">
          {t.rejectionReasonPrefix}
          {event.rejection_reason}
        </p>
      )}

      {editable ? (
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
                <label>
                  {t.replacePoster}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void pickPoster(e.target.files?.[0])}
                  />
                  <span className="field-hint">{t.posterHint}</span>
                </label>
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
            </div>
          </fieldset>
          <EventDetailFields idPrefix={`promotor-event-${event.id}`} value={detail} onChange={setDetail} />
          <div className="actions">
            <button type="submit" disabled={busy || uploadBusy}>
              {busy ? t.processing : t.saveChanges}
            </button>
            <button type="button" onClick={submitForReview} disabled={busy || uploadBusy}>
              {t.submitForReview}
            </button>
          </div>
        </form>
      ) : (
        <div>
          <p className="meta">
            {event.venue} · {fmt.dateTime(event.starts_at)}
          </p>
          {event.poster_url && (
            <img
              className="poster"
              src={event.poster_url}
              alt={t.posterAlt(event.name)}
              width={1200}
              height={900}
            />
          )}
          {event.status === 'pending_review' && (
            <p className="meta">{t.pendingApprovalNote}</p>
          )}
          {event.status === 'approved' && event.published && (
            <p className="meta">
              {t.eventLiveNote} <a href={`/events/${event.id}`}>{t.viewPublicPage}</a>
            </p>
          )}
        </div>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {event.categories.length === 0 ? (
        <p className="meta">{t.categoriesUnavailable}</p>
      ) : (
        <div className="categories">
          <h4>{t.categoriesScheduleTitle}</h4>
          {event.categories.map((category) => (
            <PromotorSaleWindows
              key={category.id}
              token={token}
              categoryId={category.id}
              categoryName={`${category.name} (${fmt.price(category.price)})`}
              initialWindows={category.sale_windows ?? []}
              describeError={describeError}
            />
          ))}
        </div>
      )}
      <PromotorStaff token={token} eventId={event.id} describeError={describeError} />
    </article>
  );
}

function PromotorStaff({
  token,
  eventId,
  describeError,
}: Shared & { eventId: string }) {
  const { t } = useLanguage();
  const [petugas, setPetugas] = useState<{ id: string; email: string; name: string | null }[] | null>(
    null,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listPromotorPetugas(token), listPromotorStaff(token, eventId)])
      .then(([options, staff]) => {
        if (cancelled) return;
        setPetugas(options);
        setSelected(new Set(staff.map((s) => s.id)));
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadStaffError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, eventId, describeError]);

  function toggle(id: string) {
    setSaved(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const staff = await setPromotorStaff(token, eventId, [...selected]);
      setSelected(new Set(staff.map((s) => s.id)));
      setSaved(true);
    } catch (err) {
      setError(describeError(err, t.saveStaffError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="categories">
      <h4>{t.eventStaffTitle}</h4>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {petugas === null ? (
        <p className="meta">{t.loadingStaff}</p>
      ) : petugas.length === 0 ? (
        <p className="meta">{t.noStaffAccounts}</p>
      ) : (
        <>
          {petugas.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
              />
              {p.name ? `${p.name} (${p.email})` : p.email}
            </label>
          ))}
          <div className="actions">
            <button type="button" onClick={() => void save()} disabled={busy}>
              {busy ? t.saving : t.saveStaff}
            </button>
            {saved && <span className="meta">{t.staffSaved}</span>}
          </div>
        </>
      )}
    </div>
  );
}
