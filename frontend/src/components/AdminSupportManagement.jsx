import React, { useState, useEffect, useCallback, useRef } from "react";
import api from "../api";
import { useAuth } from "../AuthContext";

const SUPPORT_CATEGORIES = [
  "Account & Login",
  "Profile",
  "Jobs",
  "Job Applications",
  "Resume",
  "Recruiter",
  "Assessments",
  "Interview",
  "Chatbot / AI",
  "Technical Issue",
  "Other",
];

const VALID_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".pdf"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function formatDateTime(isoStr) {
  if (!isoStr) return "—";
  try {
    const d = new Date(isoStr);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return isoStr;
  }
}

export default function AdminSupportManagement({ embedded = false }) {
  const { token, fullName } = useAuth();

  // Metrics
  const [metrics, setMetrics] = useState({
    total_tickets: 0,
    open_tickets: 0,
    in_progress_tickets: 0,
    resolved_tickets: 0,
    closed_tickets: 0,
    urgent_tickets: 0,
  });

  // Tickets List & Filters
  const [tickets, setTickets] = useState([]);
  const [adminStaff, setAdminStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Selected Ticket Conversation Modal
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [adminReplyMessage, setAdminReplyMessage] = useState("");
  const [adminReplyFile, setAdminReplyFile] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [modalError, setModalError] = useState("");
  const [actionInProgress, setActionInProgress] = useState(false);

  const messagesEndRef = useRef(null);

  // Fetch Metrics
  const fetchMetrics = useCallback(async () => {
    try {
      const res = await api.get("/api/support/admin/metrics");
      if (res?.data && typeof res.data === "object") {
        setMetrics((prev) => ({ ...prev, ...res.data }));
      }
    } catch (err) {
      // In test/offline environments, keep initial default zero counts
    }
  }, []);

  // Fetch Admin Staff for Assignment
  const fetchAdminStaff = useCallback(async () => {
    try {
      const res = await api.get("/api/support/admin/staff");
      if (Array.isArray(res?.data)) {
        setAdminStaff(res.data);
      }
    } catch (err) {
      // Ignore if route not mocked
    }
  }, []);

  // Fetch Admin Tickets
  const fetchTickets = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const params = {
        page,
        limit: 15,
      };
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (categoryFilter && categoryFilter !== "all") params.category = categoryFilter;
      if (priorityFilter && priorityFilter !== "all") params.priority = priorityFilter;
      if (roleFilter && roleFilter !== "all") params.user_role = roleFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.get("/api/support/admin/tickets", { params });
      if (Array.isArray(res?.data?.items)) {
        setTickets(res.data.items);
        setTotalCount(res.data.total || 0);
        setTotalPages(res.data.total_pages || 1);
      } else {
        setTickets([]);
      }
    } catch (err) {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [token, page, statusFilter, categoryFilter, priorityFilter, roleFilter, searchQuery]);

  useEffect(() => {
    fetchMetrics();
    fetchAdminStaff();
  }, [fetchMetrics, fetchAdminStaff]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // Open Ticket Detail Modal
  const openTicketDetail = async (ticketId) => {
    try {
      setLoadingDetail(true);
      setModalError("");
      setAdminReplyMessage("");
      setAdminReplyFile(null);
      const res = await api.get(`/api/support/tickets/${ticketId}`);
      setSelectedTicket(res.data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to load ticket details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedTicket?.messages?.length && typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [selectedTicket]);

  // Update Status
  const handleUpdateStatus = async (ticketId, newStatus) => {
    try {
      setActionInProgress(true);
      const res = await api.patch(`/api/support/admin/tickets/${ticketId}/status`, { status: newStatus });
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, status: res.data.status, updated_at: res.data.updated_at } : t))
      );
      if (selectedTicket && selectedTicket.id === ticketId) {
        setSelectedTicket((prev) => ({
          ...prev,
          status: res.data.status,
          updated_at: res.data.updated_at,
          resolved_at: res.data.resolved_at,
          closed_at: res.data.closed_at,
        }));
      }
      setNotice(`Ticket #${res.data.ticket_number} marked as ${newStatus.replace("_", " ")}.`);
      fetchMetrics();
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to update status.";
      if (selectedTicket) setModalError(msg);
      else setError(msg);
    } finally {
      setActionInProgress(false);
    }
  };

  // Update Priority
  const handleUpdatePriority = async (ticketId, newPriority) => {
    try {
      setActionInProgress(true);
      const res = await api.patch(`/api/support/admin/tickets/${ticketId}/priority`, { priority: newPriority });
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, priority: res.data.priority, updated_at: res.data.updated_at } : t))
      );
      if (selectedTicket && selectedTicket.id === ticketId) {
        setSelectedTicket((prev) => ({ ...prev, priority: res.data.priority, updated_at: res.data.updated_at }));
      }
      setNotice(`Priority for ticket #${res.data.ticket_number} set to ${newPriority}.`);
      fetchMetrics();
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to update priority.";
      if (selectedTicket) setModalError(msg);
      else setError(msg);
    } finally {
      setActionInProgress(false);
    }
  };

  // Assign Admin
  const handleAssignAdmin = async (ticketId, adminId) => {
    try {
      setActionInProgress(true);
      const parsedId = adminId ? parseInt(adminId, 10) : null;
      const res = await api.patch(`/api/support/admin/tickets/${ticketId}/assign`, {
        assigned_admin_id: parsedId,
      });
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                assigned_admin_id: res.data.assigned_admin_id,
                assigned_admin_name: res.data.assigned_admin_name,
                updated_at: res.data.updated_at,
              }
            : t
        )
      );
      if (selectedTicket && selectedTicket.id === ticketId) {
        setSelectedTicket((prev) => ({
          ...prev,
          assigned_admin_id: res.data.assigned_admin_id,
          assigned_admin_name: res.data.assigned_admin_name,
        }));
      }
      setNotice(`Assigned ticket #${res.data.ticket_number} to ${res.data.assigned_admin_name || "Unassigned"}.`);
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to assign administrator.";
      if (selectedTicket) setModalError(msg);
      else setError(msg);
    } finally {
      setActionInProgress(false);
    }
  };

  // Send Admin Reply
  const handleSendAdminReply = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setModalError("");

    if (!adminReplyMessage.trim()) {
      setModalError("Reply message cannot be empty.");
      return;
    }

    try {
      setSendingReply(true);
      const formData = new FormData();
      formData.append("message", adminReplyMessage.trim());
      if (adminReplyFile) {
        formData.append("file", adminReplyFile);
      }

      const res = await api.post(`/api/support/tickets/${selectedTicket.id}/messages`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const newMsg = res.data.message;
      const updatedStatus = res.data.ticket_status;

      setSelectedTicket((prev) => ({
        ...prev,
        status: updatedStatus,
        messages: [...(prev.messages || []), newMsg],
      }));

      setAdminReplyMessage("");
      setAdminReplyFile(null);
      setNotice(`Reply sent on ticket #${selectedTicket.ticket_number}.`);
      fetchTickets();
      fetchMetrics();
    } catch (err) {
      setModalError(err?.response?.data?.detail || "Failed to send reply.");
    } finally {
      setSendingReply(false);
    }
  };

  // Secure File Download
  const handleDownloadAttachment = async (ticketId, storedFilename, originalFilename) => {
    try {
      const res = await api.get(`/api/support/tickets/${ticketId}/attachments/${storedFilename}`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: res.headers["content-type"] });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = originalFilename || storedFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      alert("Unable to download attachment. File may have been removed or access restricted.");
    }
  };

  const getStatusBadgeClass = (st) => {
    switch (st?.toLowerCase()) {
      case "open":
        return "support-status-open";
      case "in_progress":
        return "support-status-in-progress";
      case "resolved":
        return "support-status-resolved";
      case "closed":
        return "support-status-closed";
      default:
        return "support-status-neutral";
    }
  };

  const getPriorityBadgeClass = (pr) => {
    switch (pr?.toLowerCase()) {
      case "urgent":
        return "support-priority-urgent";
      case "high":
        return "support-priority-high";
      case "medium":
        return "support-priority-medium";
      case "low":
        return "support-priority-low";
      default:
        return "support-priority-medium";
    }
  };

  return (
    <div className={`admin-support-management ${embedded ? "embedded" : ""}`}>
      {/* Header */}
      <div className="section-heading">
        <div>
          <span className="eyebrow">Customer & Platform Support</span>
          <h2>Support Ticket Management</h2>
        </div>
        <div className="admin-overview-actions">
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => {
              fetchMetrics();
              fetchTickets();
            }}
          >
            ↻ Refresh Live Data
          </button>
        </div>
      </div>

      {/* Global Notices */}
      {notice && (
        <div className="status-banner status-banner-success" style={{ marginBottom: "16px" }}>
          <div className="status-banner-content">
            <strong>Updated</strong>
            <p>{notice}</p>
          </div>
          <button
            type="button"
            className="notice-dismiss-btn"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="status-banner status-banner-danger" style={{ marginBottom: "16px" }}>
          <div className="status-banner-content">
            <strong>Error</strong>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="notice-dismiss-btn"
            onClick={() => setError(null)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      {/* 5 Summary Metric Cards */}
      <div className="stats-grid support-metrics-grid">
        <div className="stat-card stat-card-1" onClick={() => { setStatusFilter("all"); setPage(1); }} style={{ cursor: "pointer" }}>
          <span className="stat-icon">🎫</span>
          <strong className="stat-value">{metrics?.total_tickets ?? 0}</strong>
          <span>Total Tickets</span>
        </div>
        <div className="stat-card stat-card-2" onClick={() => { setStatusFilter("open"); setPage(1); }} style={{ cursor: "pointer" }}>
          <span className="stat-icon">🟢</span>
          <strong className="stat-value">{metrics?.open_tickets ?? 0}</strong>
          <span>Open Tickets</span>
        </div>
        <div className="stat-card stat-card-3" onClick={() => { setStatusFilter("in_progress"); setPage(1); }} style={{ cursor: "pointer" }}>
          <span className="stat-icon">🟡</span>
          <strong className="stat-value">{metrics?.in_progress_tickets ?? 0}</strong>
          <span>In-Progress</span>
        </div>
        <div className="stat-card stat-card-4" onClick={() => { setStatusFilter("resolved"); setPage(1); }} style={{ cursor: "pointer" }}>
          <span className="stat-icon">🟣</span>
          <strong className="stat-value">{metrics?.resolved_tickets ?? 0}</strong>
          <span>Resolved</span>
        </div>
        <div className="stat-card stat-card-5" onClick={() => { setStatusFilter("closed"); setPage(1); }} style={{ cursor: "pointer" }}>
          <span className="stat-icon">⚪</span>
          <strong className="stat-value">{metrics?.closed_tickets ?? 0}</strong>
          <span>Closed</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="admin-filters support-admin-filters">
        <input
          type="search"
          placeholder="Search ticket #, subject, user name, or email..."
          aria-label="Search all support tickets"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
        />

        <select
          aria-label="Filter tickets by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>

        <select
          aria-label="Filter tickets by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Categories</option>
          {SUPPORT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter tickets by priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter tickets by user role"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Roles</option>
          <option value="candidate">Candidates</option>
          <option value="recruiter">Recruiters</option>
        </select>
      </div>

      {/* Tickets Management Table */}
      <div className="support-tickets-container">
        {loading ? (
          <div className="support-loading-state" role="status">
            <span className="spinner" />
            <p>Loading support tickets...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="support-empty-state">
            <div className="support-empty-icon">📂</div>
            <h3>No tickets found</h3>
            <p>No support tickets match the selected criteria.</p>
          </div>
        ) : (
          <div className="support-table-responsive">
            <table className="support-tickets-table admin-tickets-table" aria-label="Admin support tickets table">
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>User</th>
                  <th>Category</th>
                  <th>Subject</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assignee</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id} className="support-ticket-row">
                    <td>
                      <button
                        type="button"
                        className="ticket-number-link"
                        onClick={() => openTicketDetail(t.id)}
                      >
                        <strong>{t.ticket_number}</strong>
                      </button>
                    </td>
                    <td>
                      <div className="ticket-user-meta">
                        <strong className="user-name">{t.user_name || "User"}</strong>
                        <span className="user-email">{t.user_email}</span>
                        <span className={`user-role-tag role-${t.user_role}`}>{t.user_role}</span>
                      </div>
                    </td>
                    <td>
                      <span className="support-category-badge">{t.category}</span>
                    </td>
                    <td>
                      <div className="ticket-subject-cell" title={t.subject}>
                        <span>{t.subject}</span>
                        {t.attachment && <span className="ticket-attachment-icon" title="Has attachment">📎</span>}
                      </div>
                    </td>
                    <td>
                      <select
                        aria-label={`Change priority for ${t.ticket_number}`}
                        className={`inline-priority-select ${getPriorityBadgeClass(t.priority)}`}
                        value={t.priority}
                        disabled={actionInProgress}
                        onChange={(e) => handleUpdatePriority(t.id, e.target.value)}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Change status for ${t.ticket_number}`}
                        className={`inline-status-select ${getStatusBadgeClass(t.status)}`}
                        value={t.status}
                        disabled={actionInProgress}
                        onChange={(e) => handleUpdateStatus(t.id, e.target.value)}
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Assign administrator for ${t.ticket_number}`}
                        className="inline-assign-select"
                        value={t.assigned_admin_id || ""}
                        disabled={actionInProgress}
                        onChange={(e) => handleAssignAdmin(t.id, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {adminStaff.map((staff) => (
                          <option key={staff.id} value={staff.id}>
                            {staff.full_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="ticket-date-cell">{formatDateTime(t.updated_at)}</td>
                    <td>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        onClick={() => openTicketDetail(t.id)}
                      >
                        Conversation
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="support-pagination">
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <span className="pagination-info">
              Page {page} of {totalPages} ({totalCount} total)
            </span>
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        )}
      </div>

      {/* ADMIN CONVERSATION & RESOLUTION MODAL */}
      {selectedTicket && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-ticket-title">
          <div className="modal-box support-detail-modal admin-modal">
            <div className="modal-header">
              <div className="detail-header-meta">
                <div className="ticket-title-row">
                  <span className="ticket-id-tag">#{selectedTicket.ticket_number}</span>
                  <span className={`support-badge ${getStatusBadgeClass(selectedTicket.status)}`}>
                    {selectedTicket.status.replace("_", " ")}
                  </span>
                  <span className={`support-badge ${getPriorityBadgeClass(selectedTicket.priority)}`}>
                    {selectedTicket.priority} priority
                  </span>
                  <span className="support-category-badge">{selectedTicket.category}</span>
                  <span className={`user-role-tag role-${selectedTicket.user_role}`}>
                    {selectedTicket.user_role}
                  </span>
                </div>
                <h3 id="admin-ticket-title" className="detail-subject-title">
                  {selectedTicket.subject}
                </h3>
                <div className="detail-meta-row">
                  <span>
                    User: <strong>{selectedTicket.user_name}</strong> ({selectedTicket.user_email})
                  </span>
                  <span>•</span>
                  <span>Opened {formatDateTime(selectedTicket.created_at)}</span>
                  <span>•</span>
                  <span>Last active {formatDateTime(selectedTicket.updated_at)}</span>
                </div>
              </div>

              {/* Status Action Buttons */}
              <div className="detail-header-actions admin-action-row">
                {selectedTicket.status !== "in_progress" && (
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={actionInProgress}
                    onClick={() => handleUpdateStatus(selectedTicket.id, "in_progress")}
                  >
                    Set In-Progress
                  </button>
                )}
                {selectedTicket.status !== "resolved" && (
                  <button
                    type="button"
                    className="button button-small button-primary resolve-btn"
                    disabled={actionInProgress}
                    onClick={() => handleUpdateStatus(selectedTicket.id, "resolved")}
                  >
                    ✓ Resolve
                  </button>
                )}
                {selectedTicket.status !== "closed" ? (
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={actionInProgress}
                    onClick={() => handleUpdateStatus(selectedTicket.id, "closed")}
                  >
                    Close
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button-small button-primary"
                    disabled={actionInProgress}
                    onClick={() => handleUpdateStatus(selectedTicket.id, "in_progress")}
                  >
                    Reopen
                  </button>
                )}
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setSelectedTicket(null)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Conversation Thread */}
            <div className="ticket-conversation-body">
              {/* Initial Post */}
              <div className="ticket-initial-post">
                <div className="post-header">
                  <span className="post-author">
                    {selectedTicket.user_name} ({selectedTicket.user_role.toUpperCase()})
                  </span>
                  <span className="post-time">{formatDateTime(selectedTicket.created_at)}</span>
                </div>
                <div className="post-content">
                  <p>{selectedTicket.description}</p>
                </div>
                {selectedTicket.attachment && (
                  <div className="post-attachment">
                    <span className="attachment-label">User Attachment:</span>
                    <button
                      type="button"
                      className="attachment-download-btn"
                      onClick={() =>
                        handleDownloadAttachment(
                          selectedTicket.id,
                          selectedTicket.attachment.stored_filename,
                          selectedTicket.attachment.filename
                        )
                      }
                    >
                      📎 {selectedTicket.attachment.filename}
                    </button>
                  </div>
                )}
              </div>

              {/* Message Thread */}
              {selectedTicket.messages?.map((msg) => {
                const isAdmin = msg.sender_role === "admin";
                return (
                  <div
                    key={msg.id}
                    className={`ticket-message-row ${isAdmin ? "message-admin" : "message-user"}`}
                  >
                    <div className="message-bubble">
                      <div className="message-meta">
                        <span className="message-sender">
                          {isAdmin ? `🛡️ ${msg.sender_name} (Admin)` : msg.sender_name || "User"}
                        </span>
                        <span className="message-time">{formatDateTime(msg.created_at)}</span>
                      </div>
                      <div className="message-text">
                        <p>{msg.message}</p>
                      </div>
                      {msg.attachment && (
                        <div className="message-attachment">
                          <button
                            type="button"
                            className="attachment-download-btn"
                            onClick={() =>
                              handleDownloadAttachment(
                                selectedTicket.id,
                                msg.attachment.stored_filename,
                                msg.attachment.filename
                              )
                            }
                          >
                            📎 {msg.attachment.filename}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Admin Reply Form */}
            <div className="ticket-reply-footer">
              <form onSubmit={handleSendAdminReply} className="ticket-reply-form">
                {modalError && (
                  <div className="reply-error-banner" role="alert">
                    {modalError}
                  </div>
                )}
                <div className="reply-input-wrap">
                  <textarea
                    rows={3}
                    placeholder="Type official administrative reply to user..."
                    aria-label="Admin reply message"
                    value={adminReplyMessage}
                    onChange={(e) => setAdminReplyMessage(e.target.value)}
                  />
                </div>
                <div className="reply-actions-bar">
                  <div className="reply-file-wrap">
                    <label htmlFor="admin-reply-file" className="attach-button-label">
                      📎 Attach file
                    </label>
                    <input
                      id="admin-reply-file"
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && file.size <= MAX_FILE_SIZE) setAdminReplyFile(file);
                        else if (file) alert("File must not exceed 5 MB.");
                      }}
                    />
                    {adminReplyFile && (
                      <span className="reply-file-name">
                        {adminReplyFile.name}
                        <button
                          type="button"
                          className="clear-file-btn"
                          onClick={() => setAdminReplyFile(null)}
                        >
                          ✕
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={sendingReply}
                  >
                    {sendingReply ? "Sending..." : "Send Official Reply"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
