import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { listAuditLogs } from './api';
import type { AuditLogEntry, AuditLogFilters } from './api';
import { formatters, useLanguage } from './i18n';
import { ListSkeleton } from './Skeleton';

const PAGE_SIZE = 50;

type FormFilters = { actor: string; action: string; from: string; to: string };

function toIso(local: string): string | undefined {
  return local ? new Date(local).toISOString() : undefined;
}

function shortId(value?: string | null) {
  if (!value) return '-';
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function lookup(map: Record<string, string>, key: string) {
  return Object.hasOwn(map, key) ? map[key] : key;
}

export function AdminAuditLog({
  token,
  describeError,
}: {
  token: string;
  describeError: (err: unknown, fallback: string) => string;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [form, setForm] = useState<FormFilters>({ actor: '', action: '', from: '', to: '' });
  const [applied, setApplied] = useState<FormFilters & { offset: number }>({
    actor: '',
    action: '',
    from: '',
    to: '',
    offset: 0,
  });
  const [logs, setLogs] = useState<AuditLogEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    const filters: AuditLogFilters = {
      actor: applied.actor.trim() || undefined,
      action: applied.action.trim() || undefined,
      from: toIso(applied.from),
      to: toIso(applied.to),
      limit: PAGE_SIZE,
      offset: applied.offset,
    };
    listAuditLogs(token, filters)
      .then((result) => {
        if (cancelled) return;
        setLogs(result.logs);
        setTotal(result.total);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.loadAuditError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, applied, describeError, t]);

  function submit(e: FormEvent) {
    e.preventDefault();
    setLogs(null);
    setApplied({ ...form, offset: 0 });
  }

  function metaText(key: string, value: unknown): string {
    if (key === 'fields' && Array.isArray(value)) {
      return value
        .map((field) => (typeof field === 'string' ? lookup(t.audit.fields, field) : String(field)))
        .join(', ');
    }
    if (key === 'resolution' && typeof value === 'string') {
      return value === 'mark_paid'
        ? t.markPaidIssue
        : value === 'cancel'
          ? t.cancelRefund
          : value;
    }
    if (key === 'role' && typeof value === 'string') return lookup(t.audit.roles, value);
    if (key === 'discount_type' && typeof value === 'string') {
      return value === 'percent'
        ? t.promoPercent
        : value === 'fixed'
          ? t.promoFixed
          : value;
    }
    if (key === 'user_ids' && Array.isArray(value)) return t.audit.staffCount(value.length);
    if (typeof value === 'boolean') return value ? t.audit.yes : t.audit.no;
    if (key === 'price' && typeof value === 'number') return fmt.price(value);
    if (
      (key === 'starts_at' || key === 'ends_at' || key === 'expires_at') &&
      typeof value === 'string'
    ) {
      return Number.isNaN(Date.parse(value)) ? value : fmt.dateTime(value);
    }
    if (key === 'event_id' || key === 'category_id') {
      return shortId(typeof value === 'string' ? value : null);
    }
    if (value === null || value === undefined) return '-';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  function describe(log: AuditLogEntry) {
    const metadata = log.metadata ?? {};
    const displayKeyByEntity: Record<string, string> = {
      event: 'name',
      category: 'name',
      sale_window: 'name',
      promo_code: 'code',
      user: 'email',
    };
    const displayKey = log.entity_type ? displayKeyByEntity[log.entity_type] : undefined;
    const displayValue =
      displayKey && typeof metadata[displayKey] === 'string' && metadata[displayKey]
        ? String(metadata[displayKey])
        : shortId(log.entity_id);
    const entity = log.entity_type ? lookup(t.audit.entities, log.entity_type) : '-';
    const target = displayValue === '-' ? entity : `${entity} · ${displayValue}`;
    const details = Object.entries(metadata)
      .filter(([key]) => key !== displayKey)
      .map(([key, value]) => ({
        label: lookup(t.audit.meta, key),
        value: metaText(key, value),
      }));
    const role = log.actor_role ? lookup(t.audit.roles, log.actor_role) : '';
    const actor = [role, log.actor_email ?? shortId(log.actor_user_id)]
      .filter((part) => part && part !== '-')
      .join(' · ');
    return { target, details, actor: actor || '-' };
  }

  return (
    <section aria-labelledby="audit-log-title" className="section">
      <h2 id="audit-log-title">{t.tabAudit}</h2>
      <form className="panel dashboard-controls" onSubmit={submit}>
        <label>
          {t.actorLabel}
          <input
            value={form.actor}
            onChange={(e) => setForm((prev) => ({ ...prev, actor: e.target.value }))}
            placeholder={t.auditActorPlaceholder}
          />
        </label>
        <label>
          {t.actionLabel}
          <select
            value={form.action}
            onChange={(e) => setForm((prev) => ({ ...prev, action: e.target.value }))}
          >
            <option value="">{t.auditAllActions}</option>
            {Object.keys(t.audit.actions).map((action) => (
              <option key={action} value={action}>
                {lookup(t.audit.actions, action)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.fromLabel}
          <input
            type="datetime-local"
            value={form.from}
            onChange={(e) => setForm((prev) => ({ ...prev, from: e.target.value }))}
          />
        </label>
        <label>
          {t.toLabel}
          <input
            type="datetime-local"
            value={form.to}
            onChange={(e) => setForm((prev) => ({ ...prev, to: e.target.value }))}
          />
        </label>
        <div className="actions">
          <button type="submit">{t.applyFilters}</button>
        </div>
      </form>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {logs === null ? (
        <ListSkeleton label={t.loadingAudit} rows={3} />
      ) : logs.length === 0 ? (
        <p className="empty">{t.noAuditMatch}</p>
      ) : (
        <div className="event-list">
          <p className="meta" role="status">
            {t.auditShowing(logs.length, total)}
          </p>
          {logs.map((log) => {
            const { target, details, actor } = describe(log);
            return (
              <article key={log.id} className="panel">
                <div className="audit-head">
                  <strong>{lookup(t.audit.actions, log.action)}</strong>
                  <time className="meta" dateTime={log.created_at}>
                    {fmt.dateTime(log.created_at)}
                  </time>
                </div>
                <p className="meta">
                  {t.auditBy}: {actor}
                </p>
                <p className="meta">
                  {t.auditTarget}: {target}
                </p>
                {details.length > 0 && (
                  <dl className="audit-details">
                    {details.map((detail) => (
                      <div key={detail.label}>
                        <dt>{detail.label}</dt>
                        <dd>{detail.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </article>
            );
          })}
          <div className="actions">
            <button
              type="button"
              disabled={applied.offset === 0}
              onClick={() => setApplied((prev) => ({ ...prev, offset: Math.max(0, prev.offset - PAGE_SIZE) }))}
            >
              {t.previousButton}
            </button>
            <button
              type="button"
              disabled={applied.offset + PAGE_SIZE >= total}
              onClick={() => setApplied((prev) => ({ ...prev, offset: prev.offset + PAGE_SIZE }))}
            >
              {t.nextButton}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
