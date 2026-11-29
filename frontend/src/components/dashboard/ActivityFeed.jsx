import React from "react";

export default function ActivityFeed({
  title = "Recent Activity",
  subtitle = "Live platform events & status updates",
  activities = [],
  emptyMessage = "No recent activity recorded yet.",
}) {
  const getActivityIcon = (type) => {
    switch (type) {
      case "application":
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
        );
      case "interview":
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        );
      case "assessment":
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
        );
      case "job":
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </svg>
        );
      case "user":
      default:
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        );
    }
  };

  return (
    <div className="dashboard-activity-card">
      <div className="activity-card-header">
        <div>
          <h3 className="activity-card-title">{title}</h3>
          {subtitle && <p className="activity-card-subtitle">{subtitle}</p>}
        </div>
      </div>

      <div className="activity-list">
        {activities.length === 0 ? (
          <div className="activity-empty-state">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <p>{emptyMessage}</p>
          </div>
        ) : (
          activities.map((item, index) => (
            <div key={item.id || index} className="activity-item">
              <div className={`activity-icon-bubble activity-type-${item.type || "user"}`}>
                {getActivityIcon(item.type)}
              </div>
              <div className="activity-details">
                <div className="activity-top-row">
                  <span className="activity-actor-title">{item.title}</span>
                  {item.timestamp && <span className="activity-timestamp">{item.timestamp}</span>}
                </div>
                {item.description && <p className="activity-description">{item.description}</p>}
                {item.badge && <span className="activity-tag">{item.badge}</span>}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
