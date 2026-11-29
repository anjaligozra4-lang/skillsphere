import React from "react";

export default function MetricCard({
  title,
  value,
  icon,
  trend,
  trendDirection = "up",
  subtitle = "from last period",
  badge,
  variant = "default",
  onClick,
}) {
  const isUp = trendDirection === "up";
  const isDown = trendDirection === "down";

  return (
    <div
      className={`dashboard-metric-card metric-card-${variant} ${onClick ? "metric-card-clickable" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="metric-card-top">
        <div className="metric-card-icon-container">
          {icon || (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          )}
        </div>
        {badge && <span className="metric-card-badge">{badge}</span>}
        {trend && (
          <div className={`metric-card-trend trend-${trendDirection}`}>
            {isUp && (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="18 15 12 9 6 15" />
              </svg>
            )}
            {isDown && (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            )}
            <span>{trend}</span>
          </div>
        )}
      </div>

      <div className="metric-card-content">
        <div className="metric-card-value">{value ?? "—"}</div>
        <div className="metric-card-title">{title}</div>
      </div>

      {subtitle && (
        <div className="metric-card-footer">
          <span className="metric-card-subtext">{subtitle}</span>
        </div>
      )}
    </div>
  );
}
