import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../api";

function useSafePathname() {
  try {
    const loc = useLocation();
    return loc?.pathname || "";
  } catch {
    return typeof window !== "undefined" ? window.location?.pathname || "" : "";
  }
}

export default function NotificationCenter({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  const pathname = useSafePathname();
  const isAssessmentRoute = /^\/(assessment|video-assessment|live-interview)\//.test(pathname);

  const fetchNotifications = useCallback(async () => {
    if (isAssessmentRoute) return;
    try {
      setLoading(true);
      const res = await api.get("/api/notifications/me");
      const list = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.items)
        ? res.data.items
        : [];
      setNotifications(list);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [isAssessmentRoute]);

  useEffect(() => {
    if (isAssessmentRoute) return;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 25000); // Polling every 25s
    return () => clearInterval(interval);
  }, [fetchNotifications, isAssessmentRoute]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  if (isAssessmentRoute) {
    return null;
  }

  const safeList = Array.isArray(notifications) ? notifications : [];
  const unreadCount = safeList.filter((n) => !n?.is_read).length;

  const handleMarkAsRead = async (id, link) => {
    try {
      await api.patch(`/api/notifications/${id}/read`);
      setNotifications((prev) =>
        (Array.isArray(prev) ? prev : []).map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      if (link && onNavigate) {
        setOpen(false);
        onNavigate(link);
      }
    } catch {
      // Graceful fallback
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post("/api/notifications/mark-all-read");
      setNotifications((prev) =>
        (Array.isArray(prev) ? prev : []).map((n) => ({ ...n, is_read: true }))
      );
    } catch {
      // Graceful fallback
    }
  };

  return (
    <div className="notif-center-wrapper" ref={containerRef}>
      <button
        type="button"
        className="notif-bell-button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications (${unreadCount} unread)`}
      >
        <span className="notif-icon">🔔</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-dropdown-pane" role="region" aria-label="Notifications panel">
          <div className="notif-dropdown-header">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="button-text-action"
                onClick={handleMarkAllRead}
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="notif-items-list">
            {loading && !safeList.length && (
              <p className="notif-empty">Loading notifications...</p>
            )}

            {!loading && !safeList.length && (
              <p className="notif-empty">No notifications yet.</p>
            )}

            {safeList.map((item) => (
              <div
                key={item.id}
                className={`notif-item-row ${!item.is_read ? "unread" : ""}`}
                onClick={() => handleMarkAsRead(item.id, item.link)}
              >
                <div className="notif-item-content">
                  <div className="notif-item-title-row">
                    <span className="notif-category-tag">{item.category || "General"}</span>
                    <span className="notif-timestamp">
                      {item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}
                    </span>
                  </div>
                  <strong className="notif-title">{item.title}</strong>
                  <p className="notif-message">{item.message}</p>
                </div>
                {!item.is_read && <span className="unread-dot" title="Unread" />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
