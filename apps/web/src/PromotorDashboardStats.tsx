import { useEffect, useState } from 'react';
import { downloadParticipantsCsv, getPromotorDashboard } from './api';
import type { PromotorDashboard, PromotorEvent } from './api';
import { formatters, useLanguage } from './i18n';
import { StatsSkeleton } from './Skeleton';

export function PromotorDashboardStats({
  token,
  events,
  describeError,
}: {
  token: string;
  events: PromotorEvent[];
  describeError: (err: unknown, fallback: string) => string;
}) {
  const { lang, t } = useLanguage();
  const fmt = formatters[lang];
  const [eventId, setEventId] = useState('');
  const [data, setData] = useState<PromotorDashboard | null>(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    getPromotorDashboard(token, eventId || undefined)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err, t.dashboardLoadError));
      });
    return () => {
      cancelled = true;
    };
  }, [token, eventId, describeError, t]);

  async function downloadCsv() {
    if (!eventId) return;
    setDownloading(true);
    setError('');
    try {
      const { blob, filename } = await downloadParticipantsCsv(token, eventId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(describeError(err, t.dashboardCsvError));
    } finally {
      setDownloading(false);
    }
  }

  const maxRevenue = Math.max(1, ...(data?.daily ?? []).map((d) => d.revenue));
  const scopedEvents = eventId ? events.filter((event) => event.id === eventId) : events;
  const prices = scopedEvents.flatMap((event) => event.categories.map((category) => category.price));
  const hasLowPrice = prices.some((price) => price > 0 && price < 30000);

  return (
    <section aria-labelledby="promotor-dashboard-title" className="section">
      <h2 id="promotor-dashboard-title">{t.salesDashboardTitle}</h2>
      <div className="panel">
        <div className="dashboard-controls">
          <label>
            {t.filterEventLabel}
            <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">{t.allMyEvents}</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name}
                </option>
              ))}
            </select>
          </label>
          {eventId ? (
            <button type="button" onClick={() => void downloadCsv()} disabled={downloading}>
              {downloading ? t.downloading : t.downloadCsv}
            </button>
          ) : (
            <p className="meta">{t.chooseEventCsv}</p>
          )}
        </div>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {!data && !error ? (
          <StatsSkeleton label={t.loadingDashboard} />
        ) : (
          data && (
            <>
              <div className={hasLowPrice ? 'notice warning' : 'notice'}>
                <p className="meta">{t.commissionInfo(data.commission_percent)}</p>
                {hasLowPrice && <p>{t.lowTicketHint}</p>}
              </div>
              <div className="stat-grid">
                <div className="stat-card">
                  <span className="meta">{t.ticketsSold}</span>
                  <strong>{data.totals.tickets_sold}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.revenuePaid}</span>
                  <strong>{fmt.price(data.totals.revenue)}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.platformFee}</span>
                  <strong>{fmt.price(data.totals.platform_fee)}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.netRevenue}</span>
                  <strong>{fmt.price(data.totals.promoter_net)}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.paidOut}</span>
                  <strong>{fmt.price(data.payouts.paid_out)}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.balanceLabel}</span>
                  <strong>{fmt.price(data.payouts.balance)}</strong>
                </div>
                <div className="stat-card">
                  <span className="meta">{t.checkInsLabel}</span>
                  <strong>{data.totals.check_ins}</strong>
                </div>
              </div>
              <p className="meta">{t.balanceAllEventsNote}</p>

              <h3>{t.dailyRevenue}</h3>
              {data.daily.length === 0 ? (
                <p className="meta">{t.noPaidSales}</p>
              ) : (
                <div className="chart" role="list" aria-label={t.dailyRevenueChartAria}>
                  {data.daily.map((day) => (
                    <div
                      key={day.date}
                      className="chart-col"
                      role="listitem"
                      aria-label={t.chartDayAria(day.date, fmt.price(day.revenue), day.tickets_sold)}
                      title={t.chartDayAria(day.date, fmt.price(day.revenue), day.tickets_sold)}
                    >
                      <span className="chart-value">{fmt.price(day.revenue)}</span>
                      <div className="chart-track">
                        <div
                          className="chart-bar"
                          style={{ height: `${Math.max(4, Math.round((day.revenue / maxRevenue) * 100))}%` }}
                        />
                      </div>
                      <span className="meta">{day.date}</span>
                      <span className="meta">{t.ticketCountLabel(day.tickets_sold)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )
        )}
      </div>
    </section>
  );
}
