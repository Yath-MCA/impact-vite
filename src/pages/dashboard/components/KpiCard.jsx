export function KpiCardSkeleton() {
  return (
    <div className="live-kpi-card live-kpi-skeleton" aria-hidden="true">
      <div className="live-skeleton-line live-skeleton-sm" />
      <div className="live-skeleton-line live-skeleton-lg" />
      <div className="live-skeleton-line live-skeleton-xs" />
    </div>
  );
}

export default function KpiCard({ title, value, subtitle, tone, icon: Icon }) {
  const toneClass = tone ? 'live-kpi-tone-' + tone : 'live-kpi-tone-neutral';

  return (
    <div className={'live-kpi-card ' + toneClass}>
      <div className="live-kpi-header">
        <span className="live-kpi-title">{title}</span>
        {Icon ? (
          <span className="live-kpi-icon" aria-hidden="true">
            <Icon />
          </span>
        ) : null}
      </div>
      <div className="live-kpi-value">{value}</div>
      {subtitle ? <div className="live-kpi-subtitle">{subtitle}</div> : null}
    </div>
  );
}
