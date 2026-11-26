import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import api from "../api";

export default function DataClassificationAnalyzer({ onFeedback }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [isExporting, setIsExporting] = useState(false);

  // Filters
  const [classificationFilter, setClassificationFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [confidenceFilter, setConfidenceFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Deep Evidence Inspection States
  const [inspectingUserId, setInspectingUserId] = useState(null);
  const [inspectEvidence, setInspectEvidence] = useState(null);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState(null);

  const fetchScanResults = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append("limit", String(pageSize));
      params.append("offset", String((page - 1) * pageSize));
      if (classificationFilter) params.append("classification", classificationFilter);
      if (roleFilter) params.append("role", roleFilter);
      if (confidenceFilter) params.append("confidence", confidenceFilter);
      if (searchQuery) params.append("search", searchQuery);

      const res = await api.get(`/api/admin/data-classification/scan?${params.toString()}`);
      setData(res.data);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to execute classification analysis.", true);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, classificationFilter, roleFilter, confidenceFilter, searchQuery, onFeedback]);

  useEffect(() => {
    fetchScanResults();
  }, [fetchScanResults]);

  // Fetch detailed account evidence
  const handleInspectAccount = async (userId) => {
    if (!userId) return;
    setInspectingUserId(userId);
    setLoadingEvidence(true);
    setEvidenceError(null);
    setInspectEvidence(null);

    try {
      const res = await api.get(`/api/admin/data-classification/accounts/${userId}/evidence`);
      setInspectEvidence(res.data);
    } catch (err) {
      const msg = err.response?.data?.detail || "Failed to load account evidence.";
      setEvidenceError(msg);
      onFeedback?.(msg, true);
    } finally {
      setLoadingEvidence(false);
    }
  };

  const closeInspectionModal = () => {
    setInspectingUserId(null);
    setInspectEvidence(null);
    setEvidenceError(null);
    setLoadingEvidence(false);
  };

  // Handle CSV Download
  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      if (classificationFilter) params.append("classification", classificationFilter);
      if (roleFilter) params.append("role", roleFilter);
      if (confidenceFilter) params.append("confidence", confidenceFilter);
      if (searchQuery) params.append("search", searchQuery);

      const res = await api.get(`/api/admin/data-classification/export?${params.toString()}`, {
        responseType: "blob",
      });

      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SkillSphere_Classification_Report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      onFeedback?.("Classification audit CSV downloaded successfully.", false);
    } catch (err) {
      onFeedback?.("Failed to download classification CSV.", true);
    } finally {
      setIsExporting(false);
    }
  };

  const summary = data?.summary || {
    total_accounts: 0,
    protected_real: 0,
    likely_test: 0,
    needs_review: 0,
    by_role: {},
    by_confidence: {},
  };

  const records = data?.records || [];
  const totalMatched = data?.total_matched || 0;
  const totalPages = data?.total_pages || 1;

  // Evidence modal element
  const renderEvidenceModal = () => {
    if (inspectingUserId === null) return null;

    const modalContent = (
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Account Evidence Inspection Modal"
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15, 23, 42, 0.75)",
          backdropFilter: "blur(6px)",
          zIndex: 99999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
        }}
      >
        <div
          style={{
            background: "#ffffff",
            borderRadius: "0.75rem",
            maxWidth: "700px",
            width: "100%",
            padding: "1.75rem",
            maxHeight: "90vh",
            overflowY: "auto",
            boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
            border: "1px solid #e2e8f0",
          }}
        >
          {/* Modal Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
            <div>
              <h3 style={{ margin: "0 0 0.25rem 0", fontSize: "1.3rem", fontWeight: 700, color: "#111827" }}>
                Account Evidence Analysis
              </h3>
              <div style={{ fontSize: "0.88rem", color: "#6b7280" }}>
                User ID #{inspectingUserId}
                {inspectEvidence?.email ? ` • ${inspectEvidence.email}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={closeInspectionModal}
              style={{
                background: "none",
                border: "none",
                fontSize: "1.5rem",
                color: "#9ca3af",
                cursor: "pointer",
                padding: "0.25rem",
                lineHeight: 1,
              }}
              aria-label="Close evidence modal"
            >
              ✕
            </button>
          </div>

          {/* Loading State */}
          {loadingEvidence && (
            <div style={{ textAlign: "center", padding: "3rem 1rem", color: "#6b7280" }}>
              <div style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>⏳</div>
              <div>Retrieving multi-factor database evidence for Account #{inspectingUserId}...</div>
            </div>
          )}

          {/* Error State */}
          {evidenceError && !loadingEvidence && (
            <div
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "0.5rem",
                padding: "1.25rem",
                marginBottom: "1rem",
                color: "#991b1b",
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: "0.25rem" }}>Unable to load evidence</div>
              <div style={{ fontSize: "0.88rem", marginBottom: "0.75rem" }}>{evidenceError}</div>
              <button
                type="button"
                onClick={() => handleInspectAccount(inspectingUserId)}
                style={{
                  background: "#dc2626",
                  color: "#ffffff",
                  border: "none",
                  padding: "0.4rem 0.85rem",
                  borderRadius: "0.375rem",
                  fontSize: "0.85rem",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* Loaded Evidence Data */}
          {inspectEvidence && !loadingEvidence && (
            <div>
              {/* Classification & Confidence Banner */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "0.75rem 1rem",
                  borderRadius: "0.5rem",
                  background:
                    inspectEvidence.classification === "Protected Real"
                      ? "#dcfce7"
                      : inspectEvidence.classification === "Likely Test"
                      ? "#ffe4e6"
                      : "#fef3c7",
                  marginBottom: "1.25rem",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.75rem", textTransform: "uppercase", fontWeight: 700, color: "#4b5563" }}>
                    Classification
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "#111827" }}>
                    {inspectEvidence.classification}
                    {inspectEvidence.is_protected && " 🛡 (Protected Identity)"}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "0.75rem", textTransform: "uppercase", fontWeight: 700, color: "#4b5563" }}>
                    Confidence Level
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "#111827" }}>
                    {inspectEvidence.confidence}
                  </div>
                </div>
              </div>

              {/* Supporting Heuristic Factors */}
              <div style={{ marginBottom: "1.25rem" }}>
                <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "0.95rem", color: "#111827", fontWeight: 600 }}>
                  Supporting Classification Evidence:
                </h4>
                <ul style={{ margin: 0, paddingLeft: "1.25rem", fontSize: "0.88rem", color: "#374151", lineHeight: "1.6" }}>
                  {inspectEvidence.reasons?.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {/* Domain & Identifier Analysis */}
              <div
                style={{
                  background: "#f8fafc",
                  padding: "1rem",
                  borderRadius: "0.5rem",
                  border: "1px solid #e2e8f0",
                  marginBottom: "1.25rem",
                  fontSize: "0.85rem",
                }}
              >
                <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "0.9rem", color: "#1e293b", fontWeight: 600 }}>
                  Domain &amp; Identifier Patterns
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <div>
                    <strong>Email Domain:</strong> {inspectEvidence.domain_analysis?.domain || "N/A"}
                  </div>
                  <div>
                    <strong>Test Domain:</strong> {inspectEvidence.domain_analysis?.is_test_domain ? "Yes (non-routable)" : "No (standard)"}
                  </div>
                  <div>
                    <strong>Synthetic Hex Token:</strong> {inspectEvidence.domain_analysis?.has_synthetic_hex ? "Yes (detected)" : "No"}
                  </div>
                  <div>
                    <strong>Test Keywords:</strong> {inspectEvidence.domain_analysis?.has_test_keywords ? "Yes" : "No"}
                  </div>
                </div>
              </div>

              {/* Preserved Relational Entities */}
              <div
                style={{
                  background: "#f9fafb",
                  padding: "1rem",
                  borderRadius: "0.5rem",
                  border: "1px solid #e5e7eb",
                  marginBottom: "1.5rem",
                }}
              >
                <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "0.92rem", color: "#111827", fontWeight: 600 }}>
                  Preserved Platform Relational Records
                </h4>

                {/* Candidate Specific Evidence */}
                {inspectEvidence.candidate_evidence ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", fontSize: "0.85rem" }}>
                    <div>
                      <strong>Headline / Title:</strong> {inspectEvidence.candidate_evidence.headline || "No data available"}
                    </div>
                    <div>
                      <strong>Location:</strong> {inspectEvidence.candidate_evidence.location || "No data available"} • <strong>Phone:</strong> {inspectEvidence.candidate_evidence.phone || "No data available"}
                    </div>
                    {inspectEvidence.candidate_evidence.summary && inspectEvidence.candidate_evidence.summary !== "No data available" && (
                      <div>
                        <strong>Summary:</strong> {inspectEvidence.candidate_evidence.summary}
                      </div>
                    )}
                    {inspectEvidence.candidate_evidence.skills?.length > 0 && (
                      <div>
                        <strong>Skills:</strong>{" "}
                        {inspectEvidence.candidate_evidence.skills.join(", ")}
                      </div>
                    )}
                    {inspectEvidence.candidate_evidence.applications?.length > 0 && (
                      <div>
                        <strong>Applications ({inspectEvidence.candidate_evidence.applications.length}):</strong>
                        <ul style={{ margin: "0.25rem 0 0 0", paddingLeft: "1.25rem" }}>
                          {inspectEvidence.candidate_evidence.applications.map((app) => (
                            <li key={app.id}>
                              {app.job_title} — Status: <code>{app.status}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {inspectEvidence.candidate_evidence.resumes?.length > 0 && (
                      <div>
                        <strong>Resumes ({inspectEvidence.candidate_evidence.resumes.length}):</strong>
                        <ul style={{ margin: "0.25rem 0 0 0", paddingLeft: "1.25rem" }}>
                          {inspectEvidence.candidate_evidence.resumes.map((res) => (
                            <li key={res.id}>{res.file_name || res.original_filename || "Resume Document"}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {inspectEvidence.candidate_evidence.assessments?.length > 0 && (
                      <div>
                        <strong>Assessments ({inspectEvidence.candidate_evidence.assessments.length}):</strong>
                        <ul style={{ margin: "0.25rem 0 0 0", paddingLeft: "1.25rem" }}>
                          {inspectEvidence.candidate_evidence.assessments.map((asm) => (
                            <li key={asm.id}>
                              {asm.assessment_title} — {asm.invitation_status}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {inspectEvidence.candidate_evidence.interviews?.length > 0 && (
                      <div>
                        <strong>Interviews ({inspectEvidence.candidate_evidence.interviews.length}):</strong>
                        <ul style={{ margin: "0.25rem 0 0 0", paddingLeft: "1.25rem" }}>
                          {inspectEvidence.candidate_evidence.interviews.map((intv) => (
                            <li key={intv.id}>
                              {intv.job_title} — {intv.status} ({intv.interview_type})
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Notice if candidate has no historical activity records */}
                    {!inspectEvidence.has_evidence && (
                      <div
                        style={{
                          background: "#fffbeb",
                          border: "1px solid #fde68a",
                          borderRadius: "0.375rem",
                          padding: "0.75rem",
                          fontSize: "0.85rem",
                          color: "#92400e",
                          marginTop: "0.25rem",
                        }}
                      >
                        No active platform activity found: This account has not created a detailed candidate or recruiter profile, submitted job applications, or taken assessments. It is an unverified / inactive user record.
                      </div>
                    )}
                  </div>
                ) : inspectEvidence.recruiter_evidence ? (
                  /* Recruiter Specific Evidence */
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.85rem" }}>
                    <div>
                      <strong>Company Name:</strong> {inspectEvidence.recruiter_evidence.company_name || "No data available"}
                    </div>
                    <div>
                      <strong>Title:</strong> {inspectEvidence.recruiter_evidence.title || "No data available"}
                    </div>
                    <div>
                      <strong>Job Openings Posted ({inspectEvidence.recruiter_evidence.jobs?.length || 0}):</strong>
                      {inspectEvidence.recruiter_evidence.jobs?.length > 0 ? (
                        <ul style={{ margin: "0.25rem 0 0 0", paddingLeft: "1.25rem" }}>
                          {inspectEvidence.recruiter_evidence.jobs.map((j) => (
                            <li key={j.id}>
                              {j.title} — <code>{j.status}</code>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span style={{ color: "#6b7280", marginLeft: "0.5rem" }}>None</span>
                      )}
                    </div>
                    {!inspectEvidence.has_evidence && (
                      <div
                        style={{
                          background: "#fffbeb",
                          border: "1px solid #fde68a",
                          borderRadius: "0.375rem",
                          padding: "0.75rem",
                          fontSize: "0.85rem",
                          color: "#92400e",
                          marginTop: "0.25rem",
                        }}
                      >
                        No active platform activity found: This account has not created a detailed candidate or recruiter profile, submitted job applications, or taken assessments. It is an unverified / inactive user record.
                      </div>
                    )}
                  </div>
                ) : (
                  /* Graceful No Evidence Fallback */
                  <div
                    style={{
                      background: "#fffbeb",
                      border: "1px solid #fde68a",
                      borderRadius: "0.375rem",
                      padding: "0.75rem",
                      fontSize: "0.85rem",
                      color: "#92400e",
                    }}
                  >
                    No active platform activity found: This account has not created a detailed candidate or recruiter profile, submitted job applications, or taken assessments. It is an unverified / inactive user record.
                  </div>
                )}
              </div>

              {/* Close Button */}
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={closeInspectionModal}
                  style={{
                    padding: "0.55rem 1.35rem",
                    background: "#111827",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "0.375rem",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );

    // Portal to document.body so modal is not constrained by transformed/zoomed ancestors
    if (typeof document !== "undefined" && document.body) {
      return createPortal(modalContent, document.body);
    }
    return modalContent;
  };

  return (
    <div className="data-classification-analyzer" style={{ padding: "1.5rem", maxWidth: "1300px", margin: "0 auto" }}>
      {/* Header and Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h2 style={{ fontSize: "1.6rem", fontWeight: 700, margin: "0 0 0.5rem 0", color: "#111827" }}>
            Data Classification Analyzer
          </h2>
          <p style={{ margin: 0, color: "#6b7280", fontSize: "0.95rem" }}>
            Automated multi-factor database audit classifying accounts into <strong>Protected Real</strong>, <strong>Likely Test</strong>, and <strong>Needs Review</strong>.
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={fetchScanResults}
            disabled={loading}
            style={{
              background: "#f3f4f6",
              color: "#374151",
              border: "1px solid #d1d5db",
              padding: "0.55rem 1rem",
              borderRadius: "0.375rem",
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? "Scanning..." : "↻ Re-scan Database"}
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={isExporting || totalMatched === 0}
            style={{
              background: "#059669",
              color: "#ffffff",
              border: "none",
              padding: "0.55rem 1.15rem",
              borderRadius: "0.375rem",
              fontWeight: 600,
              cursor: isExporting ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            {isExporting ? "Generating CSV..." : "⬇ Download CSV Report"}
          </button>
        </div>
      </div>

      {/* Strict Read-Only Notice Banner */}
      <div
        style={{
          background: "#ecfdf5",
          border: "1px solid #a7f3d0",
          borderRadius: "0.5rem",
          padding: "0.75rem 1rem",
          color: "#065f46",
          fontSize: "0.88rem",
          marginBottom: "1.5rem",
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
        }}
      >
        <span>🛡</span>
        <span>
          <strong>Strict Read-Only Mode:</strong> This analyzer evaluates email domains, synthetic tokens, activity records, and relational links without modifying, archiving, disabling, or deleting any candidate, recruiter, or assessment records.
        </span>
      </div>

      {/* Summary Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        {/* Total Accounts */}
        <div style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "0.5rem", padding: "1.25rem", boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }}>
          <div style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Total Scanned</div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#111827", margin: "0.25rem 0" }}>
            {summary.total_accounts}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
            Candidates: {summary.by_role?.candidate || 0} • Recruiters: {summary.by_role?.recruiter || 0} • Admins: {summary.by_role?.admin || 0}
          </div>
        </div>

        {/* Protected Real */}
        <div
          onClick={() => { setClassificationFilter("Protected Real"); setPage(1); }}
          style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            borderRadius: "0.5rem",
            padding: "1.25rem",
            cursor: "pointer",
            boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ fontSize: "0.85rem", color: "#166534", fontWeight: 600, textTransform: "uppercase" }}>Protected Real</div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#15803d", margin: "0.25rem 0" }}>
            {summary.protected_real}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#166534" }}>Core candidates, recruiters, and admins</div>
        </div>

        {/* Likely Test */}
        <div
          onClick={() => { setClassificationFilter("Likely Test"); setPage(1); }}
          style={{
            background: "#fff1f2",
            border: "1px solid #fecdd3",
            borderRadius: "0.5rem",
            padding: "1.25rem",
            cursor: "pointer",
            boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ fontSize: "0.85rem", color: "#9f1239", fontWeight: 600, textTransform: "uppercase" }}>Likely Test</div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#be123c", margin: "0.25rem 0" }}>
            {summary.likely_test}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#9f1239" }}>example.com fixtures &amp; synthetic tokens</div>
        </div>

        {/* Needs Review */}
        <div
          onClick={() => { setClassificationFilter("Needs Review"); setPage(1); }}
          style={{
            background: "#fffbeb",
            border: "1px solid #fde68a",
            borderRadius: "0.5rem",
            padding: "1.25rem",
            cursor: "pointer",
            boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ fontSize: "0.85rem", color: "#92400e", fontWeight: 600, textTransform: "uppercase" }}>Needs Review</div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#b45309", margin: "0.25rem 0" }}>
            {summary.needs_review}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#92400e" }}>Conflicting signals or incomplete data</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          display: "flex",
          gap: "0.75rem",
          flexWrap: "wrap",
          background: "#ffffff",
          padding: "1rem",
          borderRadius: "0.5rem",
          border: "1px solid #e5e7eb",
          marginBottom: "1rem",
          alignItems: "center",
        }}
      >
        <input
          type="text"
          placeholder="Search by email, name, user ID, or reason..."
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
          style={{
            flex: "1 1 240px",
            padding: "0.5rem 0.75rem",
            border: "1px solid #d1d5db",
            borderRadius: "0.375rem",
            fontSize: "0.9rem",
          }}
        />

        <select
          value={classificationFilter}
          onChange={(e) => { setClassificationFilter(e.target.value); setPage(1); }}
          style={{ padding: "0.5rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem", fontSize: "0.9rem" }}
        >
          <option value="">All Classifications</option>
          <option value="Protected Real">Protected Real</option>
          <option value="Likely Test">Likely Test</option>
          <option value="Needs Review">Needs Review</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
          style={{ padding: "0.5rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem", fontSize: "0.9rem" }}
        >
          <option value="">All Roles</option>
          <option value="candidate">Candidate</option>
          <option value="recruiter">Recruiter</option>
          <option value="admin">Admin</option>
        </select>

        <select
          value={confidenceFilter}
          onChange={(e) => { setConfidenceFilter(e.target.value); setPage(1); }}
          style={{ padding: "0.5rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem", fontSize: "0.9rem" }}
        >
          <option value="">All Confidence Levels</option>
          <option value="High">High Confidence</option>
          <option value="Medium">Medium Confidence</option>
          <option value="Low">Low Confidence</option>
        </select>

        {(classificationFilter || roleFilter || confidenceFilter || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setClassificationFilter("");
              setRoleFilter("");
              setConfidenceFilter("");
              setSearchQuery("");
              setPage(1);
            }}
            style={{
              background: "none",
              border: "none",
              color: "#2563eb",
              cursor: "pointer",
              fontSize: "0.85rem",
              textDecoration: "underline",
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Results Table */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "#6b7280" }}>
          Scanning and evaluating 296 platform accounts...
        </div>
      ) : records.length === 0 ? (
        <div style={{ textAlign: "center", padding: "3rem", background: "#f9fafb", borderRadius: "0.5rem", border: "1px solid #e5e7eb" }}>
          <p style={{ color: "#6b7280", margin: 0 }}>No user accounts found matching the current filter criteria.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: "0.5rem", background: "#ffffff", marginBottom: "1rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.88rem" }}>
            <thead style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb", color: "#374151" }}>
              <tr>
                <th style={{ padding: "0.75rem 1rem" }}>User Account</th>
                <th style={{ padding: "0.75rem 1rem" }}>Classification</th>
                <th style={{ padding: "0.75rem 1rem" }}>Confidence</th>
                <th style={{ padding: "0.75rem 1rem" }}>Primary Classification Reason</th>
                <th style={{ padding: "0.75rem 1rem" }}>Linked Activity</th>
                <th style={{ padding: "0.75rem 1rem" }}>Registered</th>
                <th style={{ padding: "0.75rem 1rem" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => {
                const isReal = rec.classification === "Protected Real";
                const isTest = rec.classification === "Likely Test";
                const isReview = rec.classification === "Needs Review";
                const isCurrentInspecting = loadingEvidence && inspectingUserId === rec.user_id;

                return (
                  <tr key={rec.user_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    {/* User Account */}
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <span style={{ fontWeight: 600, color: "#111827" }}>{rec.full_name || "Unnamed"}</span>
                        {rec.is_protected && (
                          <span title="Explicitly Protected Account" style={{ fontSize: "0.85rem" }}>
                            🛡
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{rec.email}</div>
                      <span
                        style={{
                          display: "inline-block",
                          marginTop: "0.2rem",
                          fontSize: "0.72rem",
                          fontWeight: 600,
                          padding: "0.1rem 0.4rem",
                          borderRadius: "0.25rem",
                          background: "#f3f4f6",
                          color: "#4b5563",
                          textTransform: "uppercase",
                        }}
                      >
                        {rec.role} • ID #{rec.user_id}
                      </span>
                    </td>

                    {/* Classification Badge */}
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.25rem 0.65rem",
                          borderRadius: "9999px",
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          background: isReal ? "#dcfce7" : isTest ? "#ffe4e6" : "#fef3c7",
                          color: isReal ? "#15803d" : isTest ? "#be123c" : "#b45309",
                        }}
                      >
                        {rec.classification}
                      </span>
                    </td>

                    {/* Confidence */}
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          padding: "0.15rem 0.45rem",
                          borderRadius: "0.25rem",
                          background:
                            rec.confidence === "High"
                              ? "#e0e7ff"
                              : rec.confidence === "Medium"
                              ? "#f3f4f6"
                              : "#fef2f2",
                          color:
                            rec.confidence === "High"
                              ? "#3730a3"
                              : rec.confidence === "Medium"
                              ? "#4b5563"
                              : "#991b1b",
                        }}
                      >
                        {rec.confidence}
                      </span>
                    </td>

                    {/* Reason */}
                    <td style={{ padding: "0.75rem 1rem", maxWidth: "320px" }}>
                      <div style={{ color: "#374151", fontSize: "0.82rem", lineHeight: "1.4" }}>
                        {rec.primary_reason}
                      </div>
                      {rec.reasons?.length > 1 && (
                        <div style={{ fontSize: "0.75rem", color: "#6b7280", marginTop: "0.25rem" }}>
                          +{rec.reasons.length - 1} more factor(s)
                        </div>
                      )}
                    </td>

                    {/* Linked Activity */}
                    <td style={{ padding: "0.75rem 1rem", whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", fontSize: "0.75rem" }}>
                        {rec.metrics?.applications_count > 0 && (
                          <span style={{ background: "#e0f2fe", color: "#0369a1", padding: "0.1rem 0.35rem", borderRadius: "0.25rem" }}>
                            {rec.metrics.applications_count} app(s)
                          </span>
                        )}
                        {rec.metrics?.assessments_count > 0 && (
                          <span style={{ background: "#f3e8ff", color: "#7e22ce", padding: "0.1rem 0.35rem", borderRadius: "0.25rem" }}>
                            {rec.metrics.assessments_count} test(s)
                          </span>
                        )}
                        {rec.metrics?.interviews_count > 0 && (
                          <span style={{ background: "#dcfce7", color: "#15803d", padding: "0.1rem 0.35rem", borderRadius: "0.25rem" }}>
                            {rec.metrics.interviews_count} interview(s)
                          </span>
                        )}
                        {rec.metrics?.jobs_count > 0 && (
                          <span style={{ background: "#fed7aa", color: "#c2410c", padding: "0.1rem 0.35rem", borderRadius: "0.25rem" }}>
                            {rec.metrics.jobs_count} job(s)
                          </span>
                        )}
                        {!rec.metrics?.applications_count &&
                          !rec.metrics?.assessments_count &&
                          !rec.metrics?.interviews_count &&
                          !rec.metrics?.jobs_count && (
                            <span style={{ color: "#9ca3af" }}>None</span>
                          )}
                      </div>
                    </td>

                    {/* Registration Date */}
                    <td style={{ padding: "0.75rem 1rem", fontSize: "0.8rem", color: "#6b7280", whiteSpace: "nowrap" }}>
                      {rec.registration_date ? new Date(rec.registration_date).toLocaleDateString() : "Unknown"}
                    </td>

                    {/* Inspect Evidence Button */}
                    <td style={{ padding: "0.75rem 1rem", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        data-testid={`inspect-evidence-btn-${rec.user_id}`}
                        onClick={() => handleInspectAccount(rec.user_id)}
                        disabled={isCurrentInspecting}
                        style={{
                          background: isCurrentInspecting ? "#e5e7eb" : "#2563eb",
                          border: "none",
                          color: isCurrentInspecting ? "#6b7280" : "#ffffff",
                          padding: "0.35rem 0.75rem",
                          borderRadius: "0.25rem",
                          cursor: isCurrentInspecting ? "not-allowed" : "pointer",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                        }}
                      >
                        {isCurrentInspecting ? "Loading..." : "Inspect Evidence"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <div style={{ fontSize: "0.88rem", color: "#4b5563" }}>
          Showing <strong>{records.length}</strong> of <strong>{totalMatched}</strong> matching accounts (Page {page} of {totalPages})
        </div>

        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <select
            value={pageSize}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            style={{ padding: "0.35rem 0.6rem", border: "1px solid #d1d5db", borderRadius: "0.375rem", fontSize: "0.85rem" }}
          >
            <option value={25}>25 per page</option>
            <option value={50}>50 per page</option>
            <option value={100}>100 per page</option>
          </select>

          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            style={{
              padding: "0.4rem 0.85rem",
              background: page <= 1 ? "#f3f4f6" : "#ffffff",
              color: page <= 1 ? "#9ca3af" : "#374151",
              border: "1px solid #d1d5db",
              borderRadius: "0.375rem",
              cursor: page <= 1 ? "not-allowed" : "pointer",
              fontSize: "0.85rem",
            }}
          >
            Previous
          </button>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            style={{
              padding: "0.4rem 0.85rem",
              background: page >= totalPages ? "#f3f4f6" : "#ffffff",
              color: page >= totalPages ? "#9ca3af" : "#374151",
              border: "1px solid #d1d5db",
              borderRadius: "0.375rem",
              cursor: page >= totalPages ? "not-allowed" : "pointer",
              fontSize: "0.85rem",
            }}
          >
            Next
          </button>
        </div>
      </div>

      {/* Render Portal Evidence Modal */}
      {renderEvidenceModal()}
    </div>
  );
}
