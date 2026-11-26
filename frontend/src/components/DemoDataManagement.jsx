import React, { useCallback, useEffect, useState } from "react";
import api from "../api";

export default function DemoDataManagement({ onFeedback }) {
  const [activeTab, setActiveTab] = useState("active"); // active, archived, mark_new, audit
  const [records, setRecords] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");

  // Mark New Entity State
  const [searchAvailableType, setSearchAvailableType] = useState("candidate");
  const [searchAvailableQuery, setSearchAvailableQuery] = useState("");
  const [availableEntities, setAvailableEntities] = useState([]);
  const [markModalEntity, setMarkModalEntity] = useState(null);
  const [markTag, setMarkTag] = useState("demo");
  const [markNotes, setMarkNotes] = useState("");

  // Impact Preview / Delete Confirmation Modal
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [impactData, setImpactData] = useState(null);
  const [deletePermanent, setDeletePermanent] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [actionInProgress, setActionInProgress] = useState(false);

  // Fetch Records
  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const isArchived = activeTab === "archived";
      const params = new URLSearchParams();
      params.append("is_archived", isArchived ? "true" : "false");
      if (entityFilter) params.append("entity_type", entityFilter);
      if (tagFilter) params.append("tag", tagFilter);
      if (searchQuery) params.append("search", searchQuery);

      const res = await api.get(`/api/demo-data/records?${params.toString()}`);
      setRecords(Array.isArray(res.data) ? res.data : []);
      setSelectedIds([]);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to load demo records", true);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, entityFilter, tagFilter, searchQuery, onFeedback]);

  // Fetch Audit Logs
  const fetchAuditLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/demo-data/audit-logs?limit=100");
      setAuditLogs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to load audit logs", true);
      setAuditLogs([]);
    } finally {
      setLoading(false);
    }
  }, [onFeedback]);

  // Fetch Available Entities to Mark
  const fetchAvailableEntities = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append("entity_type", searchAvailableType);
      if (searchAvailableQuery) params.append("search", searchAvailableQuery);
      const res = await api.get(`/api/demo-data/available-entities?${params.toString()}`);
      setAvailableEntities(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to search entities", true);
      setAvailableEntities([]);
    } finally {
      setLoading(false);
    }
  }, [searchAvailableType, searchAvailableQuery, onFeedback]);

  useEffect(() => {
    if (activeTab === "active" || activeTab === "archived") {
      fetchRecords();
    } else if (activeTab === "audit") {
      fetchAuditLogs();
    } else if (activeTab === "mark_new") {
      fetchAvailableEntities();
    }
  }, [activeTab, fetchRecords, fetchAuditLogs, fetchAvailableEntities]);

  // Toggle Keep
  const handleToggleKeep = async (record) => {
    try {
      const nextKeep = !record.is_kept;
      const res = await api.post("/api/demo-data/keep", {
        meta_id: record.id,
        is_kept: nextKeep,
      });
      onFeedback?.(res.data?.message || "Updated Keep status", false);
      fetchRecords();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to update Keep status", true);
    }
  };

  // Unmark Label
  const handleUnmark = async (record) => {
    if (!window.confirm(`Remove Demo/QA label from "${record.display?.title}"? It will become an unmarked standard record.`)) {
      return;
    }
    try {
      const res = await api.post("/api/demo-data/unmark", { meta_id: record.id });
      onFeedback?.(res.data?.message || "Label removed", false);
      fetchRecords();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to unmark record", true);
    }
  };

  // Archive / Restore
  const handleArchive = async (metaIds, archive = true) => {
    try {
      const res = await api.post("/api/demo-data/archive", {
        meta_ids: metaIds,
        archive,
      });
      onFeedback?.(res.data?.message || `Successfully ${archive ? "archived" : "restored"} records`, false);
      fetchRecords();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Action failed", true);
    }
  };

  // Open Preview Modal
  const openDeletePreview = async (metaIds, permanent = false) => {
    setDeletePermanent(permanent);
    setConfirmText("");
    setActionInProgress(true);
    try {
      const res = await api.post("/api/demo-data/preview-impact", { meta_ids: metaIds });
      setImpactData(res.data);
      setPreviewModalOpen(true);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to analyze dependencies", true);
    } finally {
      setActionInProgress(false);
    }
  };

  // Execute Deletion / Soft Delete
  const handleExecuteDelete = async () => {
    if (deletePermanent && confirmText.trim() !== "CONFIRM PERMANENT DELETE") {
      alert("Please type 'CONFIRM PERMANENT DELETE' to confirm permanent deletion.");
      return;
    }

    const metaIds = impactData?.impacts?.map((i) => i.meta_id).filter(Boolean) || selectedIds;
    setActionInProgress(true);
    try {
      const res = await api.post("/api/demo-data/delete", {
        meta_ids: metaIds,
        confirm_text: confirmText,
        permanent: deletePermanent,
      });
      const summary = res.data?.result;
      const msg = `${deletePermanent ? "Permanently deleted" : "Archived"} ${summary?.deleted_count || 0} record(s).`;
      onFeedback?.(msg, summary?.errors?.length > 0);
      setPreviewModalOpen(false);
      fetchRecords();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Delete operation failed", true);
    } finally {
      setActionInProgress(false);
    }
  };

  // Execute Mark Entity
  const handleConfirmMark = async () => {
    if (!markModalEntity) return;
    try {
      const res = await api.post("/api/demo-data/mark", {
        entity_type: markModalEntity.entity_type,
        entity_id: markModalEntity.entity_id,
        tag: markTag,
        notes: markNotes,
      });
      onFeedback?.(res.data?.message || "Successfully marked entity", false);
      setMarkModalEntity(null);
      setMarkNotes("");
      fetchAvailableEntities();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to mark entity", true);
    }
  };

  // Select all checkboxes
  const safeRecords = Array.isArray(records) ? records : [];
  const safeLogs = Array.isArray(auditLogs) ? auditLogs : [];
  const safeEntities = Array.isArray(availableEntities) ? availableEntities : [];

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(safeRecords.map((r) => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  return (
    <div className="demo-data-manager" style={{ padding: "20px 0" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h2 style={{ margin: "0 0 4px 0" }}>Demo & Test Data Management</h2>
          <p className="subtitle" style={{ margin: 0 }}>
            Safely identify, isolate, keep, archive, and manage demo and QA records without touching real candidate data.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            className={`button ${activeTab === "active" ? "button-primary" : "button-secondary"}`}
            onClick={() => setActiveTab("active")}
          >
            Active Demo Records
          </button>
          <button
            className={`button ${activeTab === "archived" ? "button-primary" : "button-secondary"}`}
            onClick={() => setActiveTab("archived")}
          >
            Archived Records
          </button>
          <button
            className={`button ${activeTab === "mark_new" ? "button-primary" : "button-secondary"}`}
            onClick={() => setActiveTab("mark_new")}
          >
            + Mark Existing Record
          </button>
          <button
            className={`button ${activeTab === "audit" ? "button-primary" : "button-secondary"}`}
            onClick={() => setActiveTab("audit")}
          >
            Audit Trail
          </button>
        </div>
      </div>

      {/* TAB 1 & 2: Active / Archived Records Table */}
      {(activeTab === "active" || activeTab === "archived") && (
        <section className="panel">
          {/* Controls Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="Search demo records..."
                className="input"
                style={{ width: "240px" }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="select"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
              >
                <option value="">All Types</option>
                <option value="job">Jobs</option>
                <option value="candidate">Candidates</option>
                <option value="application">Applications</option>
                <option value="assessment">Assessments</option>
                <option value="interview">Interviews</option>
              </select>
              <select
                className="select"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="">All Tags</option>
                <option value="demo">Demo</option>
                <option value="sample">Sample</option>
                <option value="qa">QA</option>
              </select>
              <button className="button button-secondary" onClick={fetchRecords}>Refresh</button>
            </div>

            {/* Bulk Actions */}
            {selectedIds.length > 0 && (
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  {selectedIds.length} selected
                </span>
                {activeTab === "active" ? (
                  <>
                    <button
                      className="button button-secondary"
                      onClick={() => handleArchive(selectedIds, true)}
                    >
                      Archive Selected
                    </button>
                    <button
                      className="button button-danger"
                      onClick={() => openDeletePreview(selectedIds, true)}
                    >
                      Delete Selected
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="button button-secondary"
                      onClick={() => handleArchive(selectedIds, false)}
                    >
                      Restore Selected
                    </button>
                    <button
                      className="button button-danger"
                      onClick={() => openDeletePreview(selectedIds, true)}
                    >
                      Permanent Delete
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Table */}
          {loading ? (
            <p>Loading records...</p>
          ) : safeRecords.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>
              <p>No {activeTab === "archived" ? "archived" : "demo"} records found.</p>
              {activeTab === "active" && (
                <button className="button button-primary" onClick={() => setActiveTab("mark_new")}>
                  Mark a record as Demo/QA
                </button>
              )}
            </div>
          ) : (
            <table className="table" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-color, #e2e8f0)", textAlign: "left" }}>
                  <th style={{ width: "40px", padding: "10px" }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length === safeRecords.length && safeRecords.length > 0}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th style={{ padding: "10px" }}>Entity</th>
                  <th style={{ padding: "10px" }}>Tag</th>
                  <th style={{ padding: "10px" }}>Status / Protection</th>
                  <th style={{ padding: "10px" }}>Marked By</th>
                  <th style={{ padding: "10px" }}>Created</th>
                  <th style={{ padding: "10px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {safeRecords.map((r) => {
                  const isSelected = selectedIds.includes(r.id);
                  return (
                    <tr
                      key={r.id}
                      style={{
                        borderBottom: "1px solid var(--border-color, #e2e8f0)",
                        background: r.is_kept ? "rgba(59, 130, 246, 0.04)" : undefined,
                      }}
                    >
                      <td style={{ padding: "10px" }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(r.id)}
                        />
                      </td>
                      <td style={{ padding: "10px" }}>
                        <div style={{ fontWeight: 600 }}>{r.display?.title}</div>
                        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                          <span className="role-pill" style={{ fontSize: "0.7rem", marginRight: "6px" }}>
                            {r.entity_type}
                          </span>
                          {r.display?.subtitle}
                        </div>
                        {r.notes && (
                          <div style={{ fontSize: "0.75rem", fontStyle: "italic", marginTop: "2px" }}>
                            Note: {r.notes}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "10px" }}>
                        <span
                          className="role-pill"
                          style={{
                            background:
                              r.tag === "qa"
                                ? "rgba(234, 88, 12, 0.15)"
                                : r.tag === "sample"
                                ? "rgba(168, 85, 247, 0.15)"
                                : "rgba(59, 130, 246, 0.15)",
                            color:
                              r.tag === "qa"
                                ? "#ea580c"
                                : r.tag === "sample"
                                ? "#9333ea"
                                : "#2563eb",
                            fontWeight: 600,
                            textTransform: "uppercase",
                          }}
                        >
                          {r.tag.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: "10px" }}>
                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                          {r.is_kept ? (
                            <span
                              className="role-pill"
                              style={{ background: "#22c55e", color: "white", fontSize: "0.75rem" }}
                              title="Kept records are protected from bulk deletion"
                            >
                              🔒 KEPT
                            </span>
                          ) : (
                            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Cleanable</span>
                          )}
                          {r.is_archived && (
                            <span className="role-pill" style={{ background: "#64748b", color: "white", fontSize: "0.75rem" }}>
                              ARCHIVED
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "10px", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                        {r.marked_by || "System"}
                      </td>
                      <td style={{ padding: "10px", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                        {r.created_at ? new Date(r.created_at).toLocaleDateString() : "-"}
                      </td>
                      <td style={{ padding: "10px", textAlign: "right" }}>
                        <div style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                          <button
                            className="button button-small button-secondary"
                            onClick={() => handleToggleKeep(r)}
                            title={r.is_kept ? "Unkeep record" : "Keep record to protect from cleanup"}
                          >
                            {r.is_kept ? "Unkeep" : "Keep"}
                          </button>
                          {activeTab === "active" ? (
                            <>
                              <button
                                className="button button-small button-secondary"
                                onClick={() => handleArchive([r.id], true)}
                                title="Soft archive"
                              >
                                Archive
                              </button>
                              <button
                                className="button button-small button-danger"
                                onClick={() => openDeletePreview([r.id], true)}
                                disabled={r.is_kept}
                                title={r.is_kept ? "Cannot delete Kept record" : "Delete record"}
                              >
                                Delete
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                className="button button-small button-secondary"
                                onClick={() => handleArchive([r.id], false)}
                                title="Restore to active demo records"
                              >
                                Restore
                              </button>
                              <button
                                className="button button-small button-danger"
                                onClick={() => openDeletePreview([r.id], true)}
                                disabled={r.is_kept}
                              >
                                Permanent Delete
                              </button>
                            </>
                          )}
                          <button
                            className="button button-small button-secondary"
                            onClick={() => handleUnmark(r)}
                            title="Remove demo label"
                          >
                            Unmark
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* TAB 3: Mark Existing Record */}
      {activeTab === "mark_new" && (
        <section className="panel">
          <div style={{ marginBottom: "16px" }}>
            <h3>Search & Mark Records as Demo / QA</h3>
            <p className="subtitle">
              Select existing database entities to explicitly classify as Demo, Sample, or QA. Real records are NEVER classified automatically.
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" }}>
            <select
              className="select"
              value={searchAvailableType}
              onChange={(e) => setSearchAvailableType(e.target.value)}
            >
              <option value="candidate">Candidates</option>
              <option value="job">Jobs</option>
              <option value="application">Applications</option>
              <option value="assessment">Assessments</option>
              <option value="interview">Interviews</option>
            </select>
            <input
              type="text"
              placeholder={`Search ${searchAvailableType}s by title or name...`}
              className="input"
              style={{ width: "300px" }}
              value={searchAvailableQuery}
              onChange={(e) => setSearchAvailableQuery(e.target.value)}
            />
            <button className="button button-primary" onClick={fetchAvailableEntities}>
              Search
            </button>
          </div>

          {loading ? (
            <p>Searching...</p>
          ) : safeEntities.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>No matching records found.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "12px" }}>
              {safeEntities.map((ent) => (
                <div
                  key={`${ent.entity_type}-${ent.entity_id}`}
                  style={{
                    border: "1px solid var(--border-color, #e2e8f0)",
                    borderRadius: "8px",
                    padding: "12px",
                    background: ent.is_protected ? "rgba(239, 68, 68, 0.04)" : "var(--card-bg, #fff)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "4px" }}>
                      <span style={{ fontWeight: 600 }}>{ent.title}</span>
                      {ent.is_protected && (
                        <span className="role-pill" style={{ background: "#ef4444", color: "#fff", fontSize: "0.7rem" }}>
                          PROTECTED REAL
                        </span>
                      )}
                      {ent.is_already_marked && (
                        <span className="role-pill" style={{ background: "#2563eb", color: "#fff", fontSize: "0.7rem" }}>
                          MARKED DEMO
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "8px" }}>
                      {ent.subtitle}
                    </div>
                  </div>

                  <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      className="button button-small button-primary"
                      disabled={ent.is_protected}
                      onClick={() => setMarkModalEntity(ent)}
                    >
                      {ent.is_already_marked ? "Update Demo Tag" : "Mark as Demo"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Audit Trail */}
      {activeTab === "audit" && (
        <section className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <h3>Audit Trail</h3>
              <p className="subtitle">Immutable record of all demo data operations.</p>
            </div>
            <button className="button button-secondary" onClick={fetchAuditLogs}>
              Refresh Audit Log
            </button>
          </div>

          {loading ? (
            <p>Loading audit trail...</p>
          ) : safeLogs.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>No audit log entries recorded yet.</p>
          ) : (
            <table className="table" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-color, #e2e8f0)", textAlign: "left" }}>
                  <th style={{ padding: "10px" }}>Action</th>
                  <th style={{ padding: "10px" }}>Target Entity</th>
                  <th style={{ padding: "10px" }}>Performed By</th>
                  <th style={{ padding: "10px" }}>Details</th>
                  <th style={{ padding: "10px" }}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {safeLogs.map((log) => (
                  <tr key={log.id} style={{ borderBottom: "1px solid var(--border-color, #e2e8f0)" }}>
                    <td style={{ padding: "10px" }}>
                      <span
                        className="role-pill"
                        style={{
                          fontWeight: 600,
                          fontSize: "0.75rem",
                          background:
                            log.action === "delete"
                              ? "rgba(239, 68, 68, 0.15)"
                              : log.action === "keep"
                              ? "rgba(34, 197, 94, 0.15)"
                              : "rgba(59, 130, 246, 0.15)",
                          color:
                            log.action === "delete"
                              ? "#ef4444"
                              : log.action === "keep"
                              ? "#16a34a"
                              : "#2563eb",
                        }}
                      >
                        {log.action.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: "10px" }}>
                      {log.entity_type} #{log.entity_id}
                    </td>
                    <td style={{ padding: "10px", color: "var(--text-muted)" }}>
                      {log.performed_by || "System"}
                    </td>
                    <td style={{ padding: "10px", fontSize: "0.85rem", maxWidth: "300px", wordBreak: "break-all" }}>
                      {log.details || "-"}
                    </td>
                    <td style={{ padding: "10px", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                      {log.created_at ? new Date(log.created_at).toLocaleString() : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* MODAL: Mark Record as Demo */}
      {markModalEntity && (
        <div className="modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div className="modal-content" style={{ background: "var(--card-bg, #fff)", padding: "24px", borderRadius: "10px", maxWidth: "450px", width: "90%" }}>
            <h3>Mark Record as Demo</h3>
            <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", marginBottom: "16px" }}>
              Target: <strong>{markModalEntity.title}</strong> ({markModalEntity.entity_type})
            </p>

            <div style={{ marginBottom: "14px" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px" }}>
                Classification Tag
              </label>
              <select
                className="select"
                style={{ width: "100%" }}
                value={markTag}
                onChange={(e) => setMarkTag(e.target.value)}
              >
                <option value="demo">Demo Record</option>
                <option value="sample">Sample Data</option>
                <option value="qa">QA Test Fixture</option>
              </select>
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px" }}>
                Notes / Context
              </label>
              <textarea
                className="input"
                style={{ width: "100%", height: "80px" }}
                placeholder="Optional notes describing why this record was created..."
                value={markNotes}
                onChange={(e) => setMarkNotes(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button className="button button-secondary" onClick={() => setMarkModalEntity(null)}>
                Cancel
              </button>
              <button className="button button-primary" onClick={handleConfirmMark}>
                Confirm Mark
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Impact Analysis & Delete Confirmation */}
      {previewModalOpen && impactData && (
        <div className="modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div className="modal-content" style={{ background: "var(--card-bg, #fff)", padding: "24px", borderRadius: "10px", maxWidth: "600px", width: "90%", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ color: deletePermanent ? "#ef4444" : "var(--text-color)" }}>
              {deletePermanent ? "Confirm Permanent Deletion" : "Confirm Record Archive"}
            </h3>
            <p style={{ fontSize: "0.9rem", color: "var(--text-muted)" }}>
              Review dependent records before proceeding. Transactions ensure safe execution.
            </p>

            {/* Impact Details */}
            <div style={{ margin: "16px 0", border: "1px solid var(--border-color, #e2e8f0)", borderRadius: "8px", padding: "12px" }}>
              <h4 style={{ margin: "0 0 8px 0", fontSize: "0.95rem" }}>Affected Records & Dependencies:</h4>
              {impactData.impacts.map((imp, idx) => (
                <div key={idx} style={{ padding: "8px 0", borderBottom: idx < impactData.impacts.length - 1 ? "1px solid #f1f5f9" : "none" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>{imp.entity_type.toUpperCase()} #{imp.entity_id}</strong>
                    {!imp.can_delete && (
                      <span style={{ color: "#ef4444", fontWeight: 600, fontSize: "0.8rem" }}>
                        BLOCKED: {imp.block_reason}
                      </span>
                    )}
                  </div>
                  {imp.related_counts && Object.keys(imp.related_counts).length > 0 && (
                    <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>
                      Dependencies: {Object.entries(imp.related_counts).map(([k, v]) => `${k}: ${v}`).join(", ")}
                    </div>
                  )}
                  {imp.warnings?.map((w, wIdx) => (
                    <div key={wIdx} style={{ fontSize: "0.8rem", color: "#f59e0b", marginTop: "2px" }}>
                      ⚠️ {w}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {/* Confirmation input for permanent deletion */}
            {deletePermanent && (
              <div style={{ marginBottom: "16px", padding: "12px", background: "rgba(239, 68, 68, 0.08)", borderRadius: "8px" }}>
                <p style={{ margin: "0 0 8px 0", fontSize: "0.85rem", color: "#b91c1c", fontWeight: 600 }}>
                  WARNING: This action is permanent and cannot be undone. To proceed, please type:
                </p>
                <code style={{ display: "block", marginBottom: "8px", fontWeight: "bold" }}>
                  CONFIRM PERMANENT DELETE
                </code>
                <input
                  type="text"
                  className="input"
                  style={{ width: "100%" }}
                  placeholder="Type CONFIRM PERMANENT DELETE"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                />
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                className="button button-secondary"
                onClick={() => setPreviewModalOpen(false)}
                disabled={actionInProgress}
              >
                Cancel
              </button>
              <button
                className={`button ${deletePermanent ? "button-danger" : "button-primary"}`}
                onClick={handleExecuteDelete}
                disabled={actionInProgress || (deletePermanent && confirmText.trim() !== "CONFIRM PERMANENT DELETE")}
              >
                {actionInProgress
                  ? "Processing..."
                  : deletePermanent
                  ? "Permanently Delete"
                  : "Archive Records"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
