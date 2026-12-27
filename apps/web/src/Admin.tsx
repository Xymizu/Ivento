import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ApiError,
  approveAdminUser,
  approveEvent,
  approvePromoter,
  createAdminUser,
  createEvent,
  listAdminUsers,
  listEvents,
  listPromoters,
  rejectAdminUser,
  rejectEvent,
  rejectPromoter,
} from './api';
import type { AdminEvent, AdminUser, Promoter } from './api';
import { AdminAuditLog } from './AdminAuditLog';
import { AdminNeedsReview } from './AdminNeedsReview';
import { EventCard } from './EventCard';
import { DashboardLayout } from './SiteChrome';
import { formatters, useLanguage } from './i18n';
import type { Copy } from './i18n';

type Props = { token: string; onLogout: () => void };
type AdminTab = 'event' | 'promotor' | 'users' | 'antrean' | 'audit';

function eventState(event: AdminEvent, t: Copy) {
  const label =
    event.status === 'pending_review'
      ? t.statusPendingReview
      : event.status === 'rejected'
        ? t.statusRejected
        : event.published
          ? t.statusPublished
          : event.status === 'draft'
            ? 'Draft'
            : t.statusHidden;
  return { label, live: event.published && event.status === 'approved' };
}

function userRoleLabel(role: AdminUser['role'], t: Copy) {
  return role === 'admin' ? t.roleAdmin : role === 'petugas' ? t.roleStaff : t.rolePromoter;
}

function userStatusLabel(status: AdminUser['status'], t: Copy) {
  return status === 'approved'
    ? t.userStatusActive
    : status === 'pending'
      ? t.userStatusPending
      : t.userStatusRejected;
}

export function Admin({ token, onLogout }: Props) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<AdminTab>('event');
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const adminTabs: { key: AdminTab; label: string }[] = [
    { key: 'event', label: t.tabEvent },
    { key: 'promotor', label: t.tabPromotor },
    { key: 'users', label: t.tabUsers },
    { key: 'antrean', label: t.tabQueue },
    { key: 'audit', label: t.tabAudit },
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
    listEvents(token)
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

  const retry = () => {
    setError('');
    setEvents(null);
    setSelectedEventId(null);
    setAttempt((n) => n + 1);
  };

  const selectedEvent = events?.find((event) => event.id === selectedEventId) ?? null;

  const replaceEvent = (updated: AdminEvent) =>
    setEvents((list) =>
      list
        ? list.some((e) => e.id === updated.id)
          ? list.map((e) => (e.id === updated.id ? updated : e))
          : [...list, updated]
        : list,
    );

  return (
    <DashboardLayout
      eyebrow={t.adminEyebrow}
      title={t.adminDashboardTitle}
      tabs={adminTabs}
      active={tab}
      onSelect={setTab}
      onLogout={onLogout}
    >
      {tab === 'event' && (
        <>
          <CreateEventForm
            token={token}
            describeError={describeError}
            onCreated={(created) => setEvents((list) => [...(list ?? []), created])}
          />

          <section aria-labelledby="event-list-title" className="section">
            <h2 id="event-list-title">{t.eventListTitle}</h2>

            {error ? (
              <div className="notice error" role="alert">
                <p>
                  {t.loadEventsError}: {error}
                </p>
                <button type="button" onClick={retry}>
                  {t.tryAgain}
                </button>
              </div>
            ) : events === null ? (
              <p role="status">{t.loadingEvents}</p>
            ) : events.length === 0 ? (
              <p className="empty">{t.noEventsFormHint}</p>
            ) : selectedEvent ? (
              <div className="event-detail">
                <button
                  type="button"
                  className="ghost back-button"
                  onClick={() => setSelectedEventId(null)}
                >
                  {t.backToEventList}
                </button>
                <EventCard
                  key={selectedEvent.id}
                  token={token}
                  event={selectedEvent}
                  describeError={describeError}
                  onChanged={replaceEvent}
                  onDeleted={() => {
                    setEvents((list) => list?.filter((e) => e.id !== selectedEvent.id) ?? list);
                    setSelectedEventId(null);
                  }}
                />
              </div>
            ) : (
              <EventTable events={events} onSelect={setSelectedEventId} />
            )}
          </section>
        </>
      )}

      {tab === 'promotor' && (
        <PromoterApprovals token={token} describeError={describeError} />
      )}

      {tab === 'users' && <AdminUsers token={token} describeError={describeError} />}

      {tab === 'antrean' && (
        <>
          <AdminNeedsReview token={token} describeError={describeError} />
          <EventApprovals token={token} describeError={describeError} onChanged={replaceEvent} />
        </>
      )}

      {tab === 'audit' && <AdminAuditLog token={token} describeError={describeError} />}
    </DashboardLayout>
  );
}

function EventTable({
  events,
  onSelect,
}: {
  events: AdminEvent[];
  onSelect: (id: string) => void;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{t.colEvent}</th>
            <th scope="col">{t.colVenue}</th>
            <th scope="col">{t.colStarts}</th>
            <th scope="col">{t.colStatus}</th>
            <th scope="col">{t.colPromotor}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const state = eventState(event, t);
            return (
              <tr key={event.id} className="is-clickable" onClick={() => onSelect(event.id)}>
                <td>
                  <button
                    type="button"
                    className="table-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(event.id);
                    }}
                  >
                    {event.name}
                  </button>
                </td>
                <td>{event.venue}</td>
                <td>{fmt.dateTime(event.starts_at)}</td>
                <td>
                  <span className={state.live ? 'state live' : 'state'}>{state.label}</span>
                </td>
                <td>
                  {event.promoter
                    ? (event.promoter.organization ??
                      event.promoter.name ??
                      event.promoter.email)
                    : '-'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RejectReasonForm({
  label,
  placeholder,
  busy,
  onCancel,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  return (
    <form
      className="reject-form"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = reason.trim();
        if (trimmed) onSubmit(trimmed);
      }}
    >
      <label>
        {label}
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          placeholder={placeholder}
          required
        />
      </label>
      <div className="actions">
        <button type="submit" className="danger" disabled={busy}>
          {busy ? t.processing : t.sendRejection}
        </button>
        <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
          {t.cancelButton}
        </button>
      </div>
    </form>
  );
}

function PromoterApprovals({
  token,
  describeError,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
}) {
  const { t } = useLanguage();
  const [promoters, setPromoters] = useState<Promoter[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPromoters(token)
      .then((list) => {
        if (!cancelled) setPromoters(list);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadPromotersError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, describeError, t]);

  function replace(updated: Promoter) {
    setPromoters((list) => list?.map((p) => (p.id === updated.id ? updated : p)) ?? list);
  }

  async function run(id: string, action: () => Promise<Promoter>) {
    setBusyId(id);
    setError('');
    try {
      replace(await action());
      setRejectingId(null);
    } catch (err) {
      setError(describeError(err, t.processPromoterError));
    } finally {
      setBusyId('');
    }
  }

  return (
    <section aria-labelledby="promoters-title" className="section">
      <h2 id="promoters-title">{t.rolePromoter}</h2>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {promoters === null ? (
        <p role="status">{t.loadingPromoters}</p>
      ) : promoters.length === 0 ? (
        <p className="empty">{t.noPromoterRegistrations}</p>
      ) : (
        <div className="event-list">
          {promoters.map((promoter) => (
            <article key={promoter.id} className="panel promoter-row">
              <div>
                <strong>{promoter.name ?? promoter.email}</strong>
                <p className="meta">
                  {promoter.organization ?? '-'} · {promoter.email}
                </p>
                {promoter.status === 'rejected' && promoter.rejection_reason && (
                  <p className="meta">
                    {t.rejectionReasonPrefix}
                    {promoter.rejection_reason}
                  </p>
                )}
              </div>
              <span className={promoter.status === 'approved' ? 'state live' : 'state'}>
                {promoter.status === 'approved'
                  ? t.statusApproved
                  : promoter.status === 'rejected'
                    ? t.statusRejected
                    : t.userStatusPending}
              </span>
              {rejectingId === promoter.id ? (
                <RejectReasonForm
                  label={t.promoterRejectLabel}
                  placeholder={t.promoterRejectPlaceholder}
                  busy={busyId === promoter.id}
                  onCancel={() => setRejectingId(null)}
                  onSubmit={(reason) =>
                    void run(promoter.id, () => rejectPromoter(token, promoter.id, reason))
                  }
                />
              ) : (
                <div className="actions">
                  <button
                    type="button"
                    disabled={busyId === promoter.id || promoter.status === 'approved'}
                    onClick={() =>
                      void run(promoter.id, () => approvePromoter(token, promoter.id))
                    }
                  >
                    {t.approveButton}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busyId === promoter.id || promoter.status === 'rejected'}
                    onClick={() => {
                      setError('');
                      setRejectingId(promoter.id);
                    }}
                  >
                    {t.rejectButton}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function CreateAdminUserForm({
  token,
  describeError,
  onCreated,
  onCancel,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
  onCreated: (user: AdminUser) => void;
  onCancel: () => void;
}) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'petugas'>('petugas');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createAdminUser(token, {
        email,
        password,
        role,
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      onCreated(created);
      onCancel();
    } catch (err) {
      setError(describeError(err, t.addUserError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="create-user-title" className="panel create-user-panel">
      <h3 id="create-user-title">{t.addUserTitle}</h3>
      <form onSubmit={submit} className="grid">
        <label>
          {t.registerName}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.optionalPlaceholder}
          />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          {t.registerPassword}
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label>
          {t.roleLabel}
          <select value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'petugas')}>
            <option value="petugas">{t.roleStaff}</option>
            <option value="admin">{t.roleAdmin}</option>
          </select>
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t.saving : t.addUserTitle}
          </button>
          <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
            {t.cancelButton}
          </button>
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

function AdminUsers({
  token,
  describeError,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
}) {
  const { t } = useLanguage();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listAdminUsers(token)
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadUsersError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, describeError, t]);

  function replace(updated: AdminUser) {
    setUsers((list) => list?.map((u) => (u.id === updated.id ? updated : u)) ?? list);
  }

  async function run(id: string, action: () => Promise<AdminUser>) {
    setBusyId(id);
    setError('');
    try {
      replace(await action());
      setRejectingId(null);
    } catch (err) {
      setError(describeError(err, t.processUserError));
    } finally {
      setBusyId('');
    }
  }

  const internalUsers = users?.filter((user) => user.role !== 'promotor') ?? [];

  return (
    <section aria-labelledby="admin-users-title" className="section">
      <div className="admin-section-head">
        <h2 id="admin-users-title">{t.usersTitle}</h2>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)}>
            + {t.addUserTitle}
          </button>
        )}
      </div>
      <p className="meta admin-section-note">{t.usersNote}</p>
      {adding && (
        <CreateAdminUserForm
          token={token}
          describeError={describeError}
          onCreated={(created) => setUsers((list) => [...(list ?? []), created])}
          onCancel={() => setAdding(false)}
        />
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {users === null ? (
        <p role="status">{t.loadingUsers}</p>
      ) : internalUsers.length === 0 ? (
        <p className="empty">{t.noInternalUsers}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t.colNameEmail}</th>
                <th scope="col">{t.colRole}</th>
                <th scope="col">{t.colStatus}</th>
                <th scope="col">{t.colAction}</th>
              </tr>
            </thead>
            <tbody>
              {internalUsers.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.name ?? user.email}</strong>
                    {user.name && <span className="table-sub">{user.email}</span>}
                  </td>
                  <td>{userRoleLabel(user.role, t)}</td>
                  <td>
                    <span className={user.status === 'approved' ? 'state live' : 'state'}>
                      {userStatusLabel(user.status, t)}
                    </span>
                    {user.status === 'rejected' && user.rejection_reason && (
                      <span className="table-sub">
                        {t.reasonPrefix}
                        {user.rejection_reason}
                      </span>
                    )}
                  </td>
                  <td>
                    {rejectingId === user.id ? (
                      <RejectReasonForm
                        label={t.userRejectLabel}
                        placeholder={t.userRejectPlaceholder}
                        busy={busyId === user.id}
                        onCancel={() => setRejectingId(null)}
                        onSubmit={(reason) =>
                          void run(user.id, () => rejectAdminUser(token, user.id, reason))
                        }
                      />
                    ) : (
                      <div className="actions">
                        {user.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() =>
                              void run(user.id, () => approveAdminUser(token, user.id))
                            }
                          >
                            {t.approveButton}
                          </button>
                        )}
                        {user.status !== 'rejected' && (
                          <button
                            type="button"
                            className="danger"
                            disabled={busyId === user.id}
                            onClick={() => {
                              setError('');
                              setRejectingId(user.id);
                            }}
                          >
                            {t.rejectButton}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EventApprovals({
  token,
  describeError,
  onChanged,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
  onChanged: (event: AdminEvent) => void;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listEvents(token, 'pending_review')
      .then((list) => {
        if (!cancelled) setEvents(list);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadEventQueueError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, describeError, t]);

  async function run(id: string, action: () => Promise<AdminEvent>) {
    setBusyId(id);
    setError('');
    try {
      const updated = await action();
      onChanged(updated);
      setEvents((list) => list?.filter((e) => e.id !== id) ?? list);
      setRejectingId(null);
    } catch (err) {
      setError(describeError(err, t.processEventError));
    } finally {
      setBusyId('');
    }
  }

  return (
    <section aria-labelledby="event-approvals-title" className="section">
      <h2 id="event-approvals-title">{t.eventQueueTitle}</h2>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {events === null ? (
        <p role="status">{t.loadingEventQueue}</p>
      ) : events.length === 0 ? (
        <p className="empty">{t.noPendingEvents}</p>
      ) : (
        <div className="event-list">
          {events.map((event) => (
            <article key={event.id} className="panel promoter-row">
              <div>
                <strong>{event.name}</strong>
                <p className="meta">
                  {event.venue} · {fmt.dateTime(event.starts_at)}
                </p>
                <p className="meta">
                  {t.promoterPrefix}
                  {event.promoter?.organization ?? event.promoter?.email ?? '-'}
                </p>
              </div>
              {rejectingId === event.id ? (
                <RejectReasonForm
                  label={t.eventRejectLabel}
                  placeholder={t.eventRejectPlaceholder}
                  busy={busyId === event.id}
                  onCancel={() => setRejectingId(null)}
                  onSubmit={(reason) =>
                    void run(event.id, () => rejectEvent(token, event.id, reason))
                  }
                />
              ) : (
                <div className="actions">
                  <button
                    type="button"
                    disabled={busyId === event.id}
                    onClick={() => void run(event.id, () => approveEvent(token, event.id))}
                  >
                    {t.approveButton}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busyId === event.id}
                    onClick={() => {
                      setError('');
                      setRejectingId(event.id);
                    }}
                  >
                    {t.rejectButton}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

type CreateProps = {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
  onCreated: (event: AdminEvent) => void;
};

function CreateEventForm({ token, describeError, onCreated }: CreateProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [published, setPublished] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await createEvent(token, {
        name,
        venue,
        starts_at: new Date(startsAt).toISOString(),
        poster_url: posterUrl.trim() || null,
        published,
      });
      onCreated(created);
      setName('');
      setVenue('');
      setStartsAt('');
      setPosterUrl('');
      setPublished(false);
    } catch (err) {
      setError(describeError(err, t.createEventError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="create-event-title" className="section panel">
      <h2 id="create-event-title">{t.newEventTitle}</h2>
      <form onSubmit={submit} className="grid">
        <label>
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
        <label>
          {t.posterUrlLabel}
          <input type="url" value={posterUrl} onChange={(e) => setPosterUrl(e.target.value)} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          {t.visibleImmediately}
        </label>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t.saving : t.createEventButton}
          </button>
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
