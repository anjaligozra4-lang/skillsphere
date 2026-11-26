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
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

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

export default function SupportCenter({ role = "candidate", embedded = false }) {
  const { token, fullName, role: sessionRole } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successNotice, setSuccessNotice] = useState(null);

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Form State for Ticket Creation
  const [createSubject, setCreateSubject] = useState("");
  const [createCategory, setCreateCategory] = useState("Technical Issue");
  const [createPriority, setCreatePriority] = useState("medium");
  const [createDescription, setCreateDescription] = useState("");
  const [createFile, setCreateFile] = useState(null);
  const [createFormError, setCreateFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdTicketId, setCreatedTicketId] = useState(null);

  // Reply State inside detail modal
  const [replyMessage, setReplyMessage] = useState("");
  const [replyFile, setReplyFile] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [actionInProgress, setActionInProgress] = useState(false);

  const messagesEndRef = useRef(null);

  // Fetch Tickets List
  const fetchTickets = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const params = {
        page,
        limit: 10,
      };
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (categoryFilter && categoryFilter !== "all") params.category = categoryFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.get("/api/support/tickets", { params });
      if (Array.isArray(res?.data?.items)) {
        setTickets(res.data.items);
        setTotalCount(res.data.total || 0);
        setTotalPages(res.data.total_pages || 1);
      } else {
        setTickets([]);
      }
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to load support tickets. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [token, page, statusFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // Open Ticket Details
  const openTicketDetail = async (ticketId) => {
    try {
      setLoadingDetail(true);
      setReplyError("");
      setReplyMessage("");
      setReplyFile(null);
      const res = await api.get(`/api/support/tickets/${ticketId}`);
      setSelectedTicket(res.data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to load ticket details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  // Scroll to latest message
  useEffect(() => {
    if (selectedTicket?.messages?.length && typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [selectedTicket]);

  // Validate File Attachment
  const handleFileChange = (e, setFileState, setErrorState) => {
    const file = e.target.files?.[0];
    if (!file) {
      setFileState(null);
      return;
    }

    const ext = "." + file.name.split(".").pop().toLowerCase();
    if (!VALID_EXTENSIONS.includes(ext)) {
      setErrorState("Attachment must be an image (.png, .jpg, .webp) or a .pdf document.");
      e.target.value = "";
      setFileState(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setErrorState("Attachment file size must not exceed 5 MB.");
      e.target.value = "";
      setFileState(null);
      return;
    }

    setErrorState("");
    setFileState(file);
  };

  // Submit New Ticket
  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setCreateFormError("");

    if (!createSubject.trim() || createSubject.trim().length < 3) {
      setCreateFormError("Subject must be at least 3 characters long.");
      return;
    }
    if (createSubject.trim().length > 255) {
      setCreateFormError("Subject must not exceed 255 characters.");
      return;
    }
    if (!createDescription.trim() || createDescription.trim().length < 10) {
      setCreateFormError("Problem description must be at least 10 characters long.");
      return;
    }

    try {
      setCreating(true);
      const formData = new FormData();
      formData.append("subject", createSubject.trim());
      formData.append("category", createCategory);
      formData.append("priority", createPriority);
      formData.append("description", createDescription.trim());
      if (createFile) {
        formData.append("file", createFile);
      }

      const res = await api.post("/api/support/tickets", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const newTicket = res.data;
      setCreatedTicketId(newTicket.ticket_number);
      setSuccessNotice(`Ticket #${newTicket.ticket_number} created successfully! Our support team will review it.`);

      // Reset form
      setCreateSubject("");
      setCreateDescription("");
      setCreateFile(null);
      setCreatePriority("medium");
      setShowCreateModal(false);

      // Refresh tickets and open the newly created ticket detail
      await fetchTickets();
      setSelectedTicket(newTicket);
    } catch (err) {
      setCreateFormError(err?.response?.data?.detail || "Failed to create ticket. Please check your connection.");
    } finally {
      setCreating(false);
    }
  };

  // Submit Reply Message
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setReplyError("");

    if (!replyMessage.trim()) {
      setReplyError("Reply message cannot be empty.");
      return;
    }

    try {
      setSendingReply(true);
      const formData = new FormData();
      formData.append("message", replyMessage.trim());
      if (replyFile) {
        formData.append("file", replyFile);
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

      setReplyMessage("");
      setReplyFile(null);
      fetchTickets();
    } catch (err) {
      setReplyError(err?.response?.data?.detail || "Failed to send message. Please try again.");
    } finally {
      setSendingReply(false);
    }
  };

  // Close Ticket
  const handleCloseTicket = async () => {
    if (!selectedTicket) return;
    try {
      setActionInProgress(true);
      const res = await api.patch(`/api/support/tickets/${selectedTicket.id}/close`);
      setSelectedTicket((prev) => ({ ...prev, status: "closed", closed_at: res.data.closed_at }));
      setSuccessNotice(`Ticket #${selectedTicket.ticket_number} has been closed.`);
      fetchTickets();
    } catch (err) {
      setReplyError(err?.response?.data?.detail || "Failed to close ticket.");
    } finally {
      setActionInProgress(false);
    }
  };

  // Reopen Ticket
  const handleReopenTicket = async () => {
    if (!selectedTicket) return;
    try {
      setActionInProgress(true);
      const res = await api.patch(`/api/support/tickets/${selectedTicket.id}/reopen`);
      setSelectedTicket((prev) => ({ ...prev, status: "in_progress", closed_at: null }));
      setSuccessNotice(`Ticket #${selectedTicket.ticket_number} has been reopened.`);
      fetchTickets();
    } catch (err) {
      setReplyError(err?.response?.data?.detail || "Failed to reopen ticket.");
    } finally {
      setActionInProgress(false);
    }
  };

  // Secure File Download/View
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
      alert("Unable to download attachment. Access may be expired or forbidden.");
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
    <div className={`support-center-wrapper ${embedded ? "embedded" : ""}`}>
      {/* Header */}
      <div className="support-header">
        <div className="support-header-copy">
          <span className="eyebrow">Platform Assistance</span>
          <h2>Help & Support Center</h2>
          <p>
            Have a question or running into an issue? Create a support ticket and our team will assist you directly.
          </p>
        </div>
        <div className="support-header-actions">
          <button
            type="button"
            className="button button-primary create-ticket-btn"
            onClick={() => {
              setCreateFormError("");
              setShowCreateModal(true);
            }}
          >
            + Create New Ticket
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {successNotice && (
        <div className="status-banner status-banner-success" style={{ marginBottom: "16px" }}>
          <div className="status-banner-content">
            <strong>Success</strong>
            <p>{successNotice}</p>
          </div>
          <button
            type="button"
            className="notice-dismiss-btn"
            onClick={() => setSuccessNotice(null)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      {/* Global Error Banner */}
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

      {/* Quick Status Filter Tabs */}
      <div className="support-status-tabs" role="tablist" aria-label="Ticket status filters">
        {[
          { key: "all", label: "All Tickets" },
          { key: "open", label: "Open" },
          { key: "in_progress", label: "In Progress" },
          { key: "resolved", label: "Resolved" },
          { key: "closed", label: "Closed" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.key}
            className={`support-tab-btn ${statusFilter === tab.key ? "active" : ""}`}
            onClick={() => {
              setStatusFilter(tab.key);
              setPage(1);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter and Search Bar */}
      <div className="support-filters-bar">
        <div className="support-search-wrap">
          <input
            type="search"
            placeholder="Search tickets by ID, subject, or problem..."
            aria-label="Search support tickets"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="support-select-wrap">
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
        </div>
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={fetchTickets}
          title="Refresh ticket list"
        >
          Refresh
        </button>
      </div>

      {/* Tickets List */}
      <div className="support-tickets-container">
        {loading ? (
          <div className="support-loading-state" role="status">
            <span className="spinner" />
            <p>Loading your support tickets...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="support-empty-state">
            <div className="support-empty-icon">💬</div>
            <h3>No support tickets found</h3>
            <p>
              {statusFilter !== "all" || categoryFilter !== "all" || searchQuery
                ? "No tickets match your selected filters. Try clearing your search or category."
                : "You have not submitted any support tickets yet. Need help with anything?"}
            </p>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setCreateFormError("");
                setShowCreateModal(true);
              }}
            >
              Open a Support Ticket
            </button>
          </div>
        ) : (
          <div className="support-table-responsive">
            <table className="support-tickets-table" aria-label="Support tickets table">
              <thead>
                <tr>
                  <th>Ticket ID</th>
                  <th>Subject</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Status</th>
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
                        title="View conversation"
                      >
                        <strong>{t.ticket_number}</strong>
                      </button>
                    </td>
                    <td>
                      <div className="ticket-subject-cell" title={t.subject}>
                        <span>{t.subject}</span>
                        {t.attachment && <span className="ticket-attachment-icon" title="Has attachment">📎</span>}
                      </div>
                    </td>
                    <td>
                      <span className="support-category-badge">{t.category}</span>
                    </td>
                    <td>
                      <span className={`support-badge ${getPriorityBadgeClass(t.priority)}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td>
                      <span className={`support-badge ${getStatusBadgeClass(t.status)}`}>
                        {t.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="ticket-date-cell">{formatDateTime(t.updated_at)}</td>
                    <td>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        onClick={() => openTicketDetail(t.id)}
                      >
                        View Ticket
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

      {/* CREATE TICKET MODAL */}
      {showCreateModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-ticket-title">
          <div className="modal-box support-modal">
            <div className="modal-header">
              <h3 id="create-ticket-title">Create Support Ticket</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="support-form">
              {createFormError && (
                <div className="form-error-banner" role="alert">
                  {createFormError}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="ticket-subject">
                  Subject <span className="required-star">*</span>
                </label>
                <input
                  id="ticket-subject"
                  type="text"
                  placeholder="e.g., Cannot start video assessment interview"
                  value={createSubject}
                  maxLength={255}
                  required
                  onChange={(e) => setCreateSubject(e.target.value)}
                />
                <small className="field-hint">Brief summary of the issue (min 3 characters).</small>
              </div>

              <div className="form-row-2col">
                <div className="form-group">
                  <label htmlFor="ticket-category">
                    Category <span className="required-star">*</span>
                  </label>
                  <select
                    id="ticket-category"
                    value={createCategory}
                    required
                    onChange={(e) => setCreateCategory(e.target.value)}
                  >
                    {SUPPORT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="ticket-priority">Priority</label>
                  <select
                    id="ticket-priority"
                    value={createPriority}
                    onChange={(e) => setCreatePriority(e.target.value)}
                  >
                    <option value="low">Low (General guidance)</option>
                    <option value="medium">Medium (Standard issue)</option>
                    <option value="high">High (Assessment/interview problem)</option>
                    <option value="urgent">Urgent (Account blocked or critical)</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="ticket-description">
                  Problem Description <span className="required-star">*</span>
                </label>
                <textarea
                  id="ticket-description"
                  rows={5}
                  placeholder="Describe what happened, error messages received, steps to reproduce..."
                  value={createDescription}
                  required
                  minLength={10}
                  onChange={(e) => setCreateDescription(e.target.value)}
                />
                <small className="field-hint">Please provide detailed steps so our team can resolve your issue quickly.</small>
              </div>

              <div className="form-group">
                <label htmlFor="ticket-attachment">
                  Screenshot or Document (Optional)
                </label>
                <input
                  id="ticket-attachment"
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => handleFileChange(e, setCreateFile, setCreateFormError)}
                />
                <small className="field-hint">Supported: PNG, JPG, WEBP, PDF (Max 5 MB).</small>
                {createFile && (
                  <div className="selected-file-pill">
                    <span>📎 {createFile.name} ({(createFile.size / 1024).toFixed(1)} KB)</span>
                    <button
                      type="button"
                      className="clear-file-btn"
                      onClick={() => setCreateFile(null)}
                      title="Remove attachment"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={creating}
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={creating}
                >
                  {creating ? "Submitting Ticket..." : "Submit Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TICKET DETAIL & CONVERSATION MODAL */}
      {selectedTicket && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ticket-detail-title">
          <div className="modal-box support-detail-modal">
            {/* Modal Header */}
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
                </div>
                <h3 id="ticket-detail-title" className="detail-subject-title">
                  {selectedTicket.subject}
                </h3>
                <div className="detail-meta-row">
                  <span>Opened {formatDateTime(selectedTicket.created_at)}</span>
                  <span>•</span>
                  <span>Last active {formatDateTime(selectedTicket.updated_at)}</span>
                  {selectedTicket.assigned_admin_name && (
                    <>
                      <span>•</span>
                      <span>Assigned to: <strong>{selectedTicket.assigned_admin_name}</strong></span>
                    </>
                  )}
                </div>
              </div>
              <div className="detail-header-actions">
                {selectedTicket.status !== "closed" ? (
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={actionInProgress}
                    onClick={handleCloseTicket}
                  >
                    Close Ticket
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button-small button-primary"
                    disabled={actionInProgress}
                    onClick={handleReopenTicket}
                  >
                    Reopen Ticket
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

            {/* Conversation Content */}
            <div className="ticket-conversation-body">
              {/* Original Issue Description */}
              <div className="ticket-initial-post">
                <div className="post-header">
                  <span className="post-author">{selectedTicket.user_name || "You"} (Original Request)</span>
                  <span className="post-time">{formatDateTime(selectedTicket.created_at)}</span>
                </div>
                <div className="post-content">
                  <p>{selectedTicket.description}</p>
                </div>
                {selectedTicket.attachment && (
                  <div className="post-attachment">
                    <span className="attachment-label">Attachment:</span>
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
                          {isAdmin ? "🛡️ Support Administrator" : msg.sender_name || "You"}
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

            {/* Reply Area or Closed Notice */}
            <div className="ticket-reply-footer">
              {selectedTicket.status === "closed" ? (
                <div className="ticket-closed-notice">
                  <span>🔒 This ticket is closed and no longer accepts messages.</span>
                  <button
                    type="button"
                    className="button button-small button-primary"
                    disabled={actionInProgress}
                    onClick={handleReopenTicket}
                  >
                    Reopen Ticket to Reply
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSendReply} className="ticket-reply-form">
                  {replyError && (
                    <div className="reply-error-banner" role="alert">
                      {replyError}
                    </div>
                  )}
                  <div className="reply-input-wrap">
                    <textarea
                      rows={3}
                      placeholder="Type your reply here..."
                      aria-label="Ticket reply message"
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                    />
                  </div>
                  <div className="reply-actions-bar">
                    <div className="reply-file-wrap">
                      <label htmlFor="reply-attachment-file" className="attach-button-label">
                        📎 Attach file
                      </label>
                      <input
                        id="reply-attachment-file"
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                        style={{ display: "none" }}
                        onChange={(e) => handleFileChange(e, setReplyFile, setReplyError)}
                      />
                      {replyFile && (
                        <span className="reply-file-name">
                          {replyFile.name}
                          <button
                            type="button"
                            className="clear-file-btn"
                            onClick={() => setReplyFile(null)}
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
                      {sendingReply ? "Sending Reply..." : "Send Reply"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
