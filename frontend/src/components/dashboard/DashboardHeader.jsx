import React from "react";

export default function DashboardHeader({
  greeting = "Welcome back",
  userName,
  roleLabel,
  subtitle,
  actions,
  badge,
}) {
  return (
    <header className="dashboard-view-header">
      <div className="dashboard-header-text">
        <div className="dashboard-header-pill-row">
          {roleLabel && <span className="dashboard-role-badge">{roleLabel}</span>}
          {badge && <span className="dashboard-status-badge">{badge}</span>}
        </div>
        <h1 className="dashboard-view-title">
          {greeting}{userName ? `, ${userName}` : ""}
        </h1>
        {subtitle && <p className="dashboard-view-subtitle">{subtitle}</p>}
      </div>

      {actions && (
        <div className="dashboard-header-actions">
          {actions}
        </div>
      )}
    </header>
  );
}
