function LoadingLabel({ label }: { label: string }) {
  return (
    <span className="sr-only" role="status" aria-live="polite">
      {label}
    </span>
  );
}

export function EventCardsSkeleton({ label }: { label: string }) {
  return (
    <div className="skeleton-wrap">
      <LoadingLabel label={label} />
      <div className="event-grid" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton-card">
            <div className="skeleton skeleton-poster" />
            <div className="skeleton-card-body">
              <div className="skeleton skeleton-line xs" />
              <div className="skeleton skeleton-line title" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailSkeleton({ label }: { label: string }) {
  return (
    <div className="detail-page">
      <LoadingLabel label={label} />
      <div className="skeleton-wrap" aria-hidden="true">
        <div className="skeleton skeleton-line xs" />
        <div className="detail-header">
          <div className="detail-header-copy">
            <div className="skeleton skeleton-line xs" />
            <div className="skeleton skeleton-line title" />
            <div className="skeleton skeleton-line short" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
          <div className="detail-media">
            <div className="skeleton skeleton-poster" />
          </div>
        </div>
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line short" />
      </div>
    </div>
  );
}

export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="skeleton-wrap">
      <LoadingLabel label={label} />
      <div className="skeleton-list" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="skeleton-panel">
            <div className="skeleton skeleton-line title" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatsSkeleton({ label }: { label: string }) {
  return (
    <div>
      <LoadingLabel label={label} />
      <div className="stat-grid" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="skeleton-stat">
            <div className="skeleton skeleton-line short" />
            <div className="skeleton skeleton-line title" />
          </div>
        ))}
      </div>
    </div>
  );
}
