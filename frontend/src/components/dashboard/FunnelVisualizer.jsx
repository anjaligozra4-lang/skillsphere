import React from "react";

export default function FunnelVisualizer({
  title = "Recruitment Conversion Funnel",
  subtitle = "Stage-by-stage candidate progression and retention",
  stages = [],
  totalCount,
}) {
  const maxCount = totalCount || Math.max(...stages.map((s) => s.count || 0), 1);

  return (
    <div className="dashboard-funnel-card">
      <div className="funnel-header">
        <div>
          <h3 className="funnel-title">{title}</h3>
          {subtitle && <p className="funnel-subtitle">{subtitle}</p>}
        </div>
        <div className="funnel-badge">
          <span>Total: <strong>{totalCount || stages.reduce((acc, s) => acc + (s.count || 0), 0)}</strong></span>
        </div>
      </div>

      <div className="funnel-stages-list">
        {stages.map((stage, idx) => {
          const count = stage.count || 0;
          const percentage = stage.percentage !== undefined
            ? stage.percentage
            : Math.round((count / maxCount) * 100);

          return (
            <div key={stage.label || idx} className="funnel-stage-item">
              <div className="funnel-stage-info">
                <div className="funnel-stage-left">
                  <span className="funnel-step-index">{idx + 1}</span>
                  <span className="funnel-stage-label">{stage.label}</span>
                </div>
                <div className="funnel-stage-right">
                  <span className="funnel-stage-count">{count.toLocaleString()}</span>
                  <span className="funnel-stage-pct">{percentage}%</span>
                </div>
              </div>
              <div className="funnel-bar-track">
                <div
                  className={`funnel-bar-fill funnel-bar-${stage.color || "primary"}`}
                  style={{ width: `${Math.max(percentage, 2)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
