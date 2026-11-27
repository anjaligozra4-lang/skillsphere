import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function OffersAndJoiningModal({
  role = "recruiter",
  applicationId,
  candidateName,
  onFeedback,
  onUpdated,
}) {
  const [activeTab, setActiveTab] = useState("offers"); // 'offers', 'documents', 'joining'
  const [offers, setOffers] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [joiningRecords, setJoiningRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  // Recruiter form state for creating an offer
  const [offerDraft, setOfferDraft] = useState({
    salary_offered: "",
    salary_currency: "USD",
    joining_date: "",
    expiry_date: "",
    department: "Engineering & Technology",
    employment_type: "Full-time",
    work_location: "Headquarters / Hybrid",
    reporting_manager: "Engineering Director",
    probation_period: "3 months",
    signatory_name: "Alex Vance",
    signatory_title: "Head of Talent Acquisition",
    terms: "Standard full-time employment agreement with 20 paid vacation days per calendar year.",
    benefits: "Comprehensive healthcare benefits, 401(k) matching, wellness and education stipend.",
  });
  const [creatingOffer, setCreatingOffer] = useState(false);

  // Recruiter form state for scheduling joining
  const [joiningDraft, setJoiningDraft] = useState({
    scheduled_joining_date: "",
    reporting_manager: "",
    work_location: "Headquarters / Hybrid",
    onboarding_notes: "Welcome kit and corporate laptop will be configured prior to start date.",
  });
  const [schedulingJoining, setSchedulingJoining] = useState(false);

  // Candidate response state (decline, negotiate, change date)
  const [declineReason, setDeclineReason] = useState("");
  const [decliningId, setDecliningId] = useState(null);

  const [negotiateId, setNegotiateId] = useState(null);
  const [negotiationNotes, setNegotiationNotes] = useState("");
  const [requestedSalary, setRequestedSalary] = useState("");

  const [dateChangeId, setDateChangeId] = useState(null);
  const [requestedJoiningDate, setRequestedJoiningDate] = useState("");
  const [dateChangeNotes, setDateChangeNotes] = useState("");

  const [downloadingOfferId, setDownloadingOfferId] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [offersRes, docsRes, joinRes] = await Promise.all([
        api.get("/api/offers"),
        api.get(applicationId ? `/api/onboarding/documents?application_id=${applicationId}` : "/api/onboarding/documents"),
        api.get("/api/joining/records"),
      ]);
      setOffers(Array.isArray(offersRes?.data) ? offersRes.data : Array.isArray(offersRes?.data?.items) ? offersRes.data.items : []);
      setDocuments(Array.isArray(docsRes?.data) ? docsRes.data : Array.isArray(docsRes?.data?.items) ? docsRes.data.items : []);
      setJoiningRecords(Array.isArray(joinRes?.data) ? joinRes.data : Array.isArray(joinRes?.data?.items) ? joinRes.data.items : []);
    } catch (err) {
      setOffers([]);
      setDocuments([]);
      setJoiningRecords([]);
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load offer and onboarding data", true);
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    if (!applicationId) {
      onFeedback?.("Please select a candidate application first.", true);
      return;
    }
    try {
      setCreatingOffer(true);
      await api.post("/api/offers", {
        application_id: Number(applicationId),
        salary_offered: Number(offerDraft.salary_offered),
        salary_currency: offerDraft.salary_currency,
        joining_date: new Date(offerDraft.joining_date).toISOString(),
        expiry_date: new Date(offerDraft.expiry_date).toISOString(),
        department: offerDraft.department,
        employment_type: offerDraft.employment_type,
        work_location: offerDraft.work_location,
        reporting_manager: offerDraft.reporting_manager,
        probation_period: offerDraft.probation_period,
        signatory_name: offerDraft.signatory_name,
        signatory_title: offerDraft.signatory_title,
        terms: offerDraft.terms,
        benefits: offerDraft.benefits,
      });
      onFeedback?.("Formal draft offer created successfully!");
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to create offer", true);
    } finally {
      setCreatingOffer(false);
    }
  };

  const handleSendOffer = async (offerId) => {
    try {
      await api.post(`/api/offers/${offerId}/send`);
      onFeedback?.("Offer sent to candidate!");
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to send offer", true);
    }
  };

  const handleDownloadOfferPdf = async (offerId, jobTitle) => {
    try {
      setDownloadingOfferId(offerId);
      const res = await api.get(`/api/offers/${offerId}/export-pdf`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Offer_Letter_${offerId}_${(jobTitle || "Job").replace(/\s+/g, "_")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      onFeedback?.("Offer letter PDF downloaded successfully!");
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to download offer letter PDF", true);
    } finally {
      setDownloadingOfferId(null);
    }
  };

  const handleCandidateRespondOffer = async (offerId, action, extraPayload = {}) => {
    try {
      const payload = {
        action,
        decline_reason: action === "decline" ? (extraPayload.decline_reason || declineReason) : undefined,
        negotiation_notes: (action === "negotiate" || action === "change_joining_date") ? (extraPayload.negotiation_notes || (action === "negotiate" ? negotiationNotes : dateChangeNotes)) : undefined,
        requested_salary: action === "negotiate" && (extraPayload.requested_salary || requestedSalary) ? Number(extraPayload.requested_salary || requestedSalary) : undefined,
        requested_joining_date: action === "change_joining_date" && (extraPayload.requested_joining_date || requestedJoiningDate) ? new Date(extraPayload.requested_joining_date || requestedJoiningDate).toISOString() : undefined,
      };
      await api.post(`/api/offers/${offerId}/respond`, payload);
      onFeedback?.(`Offer response (${action}) submitted successfully!`);
      setDecliningId(null);
      setNegotiateId(null);
      setDateChangeId(null);
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || `Failed to submit offer response (${action})`, true);
    }
  };

  const handleFileUpload = async (docId, file) => {
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    try {
      await api.post(`/api/onboarding/documents/${docId}/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onFeedback?.("Document uploaded successfully and submitted for verification!");
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to upload document", true);
    }
  };

  const handleReviewDocument = async (docId, status, rejectionReason) => {
    try {
      await api.patch(`/api/onboarding/documents/${docId}/review`, {
        status,
        rejection_reason: rejectionReason,
      });
      onFeedback?.(`Document marked as ${status}`);
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to review document", true);
    }
  };

  const handleScheduleJoining = async (e) => {
    e.preventDefault();
    if (!applicationId) return;
    try {
      setSchedulingJoining(true);
      await api.post("/api/joining/schedule", {
        application_id: Number(applicationId),
        scheduled_joining_date: new Date(joiningDraft.scheduled_joining_date).toISOString(),
        reporting_manager: joiningDraft.reporting_manager,
        work_location: joiningDraft.work_location,
        onboarding_notes: joiningDraft.onboarding_notes,
      });
      onFeedback?.("Candidate joining date officially scheduled!");
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to schedule joining", true);
    } finally {
      setSchedulingJoining(false);
    }
  };

  const handleConfirmJoined = async (recordId) => {
    if (!window.confirm("Confirm that this candidate has officially joined the company? This will advance their status to Hired.")) {
      return;
    }
    try {
      await api.patch(`/api/joining/records/${recordId}/confirm`, {
        actual_joining_date: new Date().toISOString(),
      });
      onFeedback?.("Candidate onboarding confirmed! Status updated to Hired.");
      await fetchData();
      onUpdated?.();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to confirm joining", true);
    }
  };

  return (
    <section className="panel offers-joining-panel" id={role === "candidate" ? "candidate-offers" : "recruiter-offers"}>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Recruitment Lifecycle</span>
          <h2>{role === "candidate" ? "My Offers & Onboarding" : "Offers, Onboarding & Joining"}</h2>
          <p className="small-meta">
            {role === "candidate"
              ? "Review job offers, submit required onboarding documents, and track joining instructions."
              : "Extend formal compensation packages, verify candidate onboarding credentials, and confirm joining."}
          </p>
        </div>
      </div>

      <div className="studio-tabs-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === "offers" ? "active" : ""}`}
          onClick={() => setActiveTab("offers")}
        >
          Job Offers ({offers.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "documents" ? "active" : ""}`}
          onClick={() => setActiveTab("documents")}
        >
          Onboarding Documents ({documents.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "joining" ? "active" : ""}`}
          onClick={() => setActiveTab("joining")}
        >
          Joining & Onboarding ({joiningRecords.length})
        </button>
      </div>

      {loading ? (
        <p className="loading-message">Loading lifecycle records...</p>
      ) : (
        <>
          {/* TAB 1: OFFERS */}
          {activeTab === "offers" && (
            <div className="tab-pane">
              {role === "recruiter" && applicationId && (
                <div className="editor-subpanel" style={{ marginBottom: "24px" }}>
                  <h3>Generate New Formal Offer for Candidate</h3>
                  <form onSubmit={handleCreateOffer}>
                    <div className="form-grid-2">
                      <input
                        type="number"
                        required
                        placeholder="Annual Compensation (e.g. 120000)"
                        value={offerDraft.salary_offered}
                        onChange={(e) => setOfferDraft({ ...offerDraft, salary_offered: e.target.value })}
                      />
                      <input
                        placeholder="Currency (e.g. USD, INR, EUR)"
                        value={offerDraft.salary_currency}
                        onChange={(e) => setOfferDraft({ ...offerDraft, salary_currency: e.target.value.toUpperCase() })}
                      />
                      <div>
                        <label className="field-label">Expected Joining Date</label>
                        <input
                          type="date"
                          required
                          value={offerDraft.joining_date}
                          onChange={(e) => setOfferDraft({ ...offerDraft, joining_date: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Offer Expiration Date</label>
                        <input
                          type="date"
                          required
                          value={offerDraft.expiry_date}
                          onChange={(e) => setOfferDraft({ ...offerDraft, expiry_date: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Department / Division</label>
                        <input
                          placeholder="e.g. Engineering & Technology"
                          value={offerDraft.department}
                          onChange={(e) => setOfferDraft({ ...offerDraft, department: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Employment Type</label>
                        <select
                          value={offerDraft.employment_type}
                          onChange={(e) => setOfferDraft({ ...offerDraft, employment_type: e.target.value })}
                        >
                          <option value="Full-time">Full-time (Regular)</option>
                          <option value="Part-time">Part-time</option>
                          <option value="Contract">Contract / Consultant</option>
                          <option value="Internship">Internship</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">Work Location / Mode</label>
                        <input
                          placeholder="e.g. Headquarters / Hybrid (NYC)"
                          value={offerDraft.work_location}
                          onChange={(e) => setOfferDraft({ ...offerDraft, work_location: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Reporting Manager</label>
                        <input
                          placeholder="e.g. VP of Engineering"
                          value={offerDraft.reporting_manager}
                          onChange={(e) => setOfferDraft({ ...offerDraft, reporting_manager: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Authorized Signatory Name</label>
                        <input
                          placeholder="e.g. Alex Vance"
                          value={offerDraft.signatory_name}
                          onChange={(e) => setOfferDraft({ ...offerDraft, signatory_name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Signatory Title</label>
                        <input
                          placeholder="e.g. Head of Talent Acquisition"
                          value={offerDraft.signatory_title}
                          onChange={(e) => setOfferDraft({ ...offerDraft, signatory_title: e.target.value })}
                        />
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Employment terms & notice period..."
                      value={offerDraft.terms}
                      onChange={(e) => setOfferDraft({ ...offerDraft, terms: e.target.value })}
                      style={{ marginTop: "10px" }}
                    />
                    <textarea
                      rows={2}
                      placeholder="Key benefits and perks..."
                      value={offerDraft.benefits}
                      onChange={(e) => setOfferDraft({ ...offerDraft, benefits: e.target.value })}
                      style={{ marginTop: "10px" }}
                    />
                    <button type="submit" className="button button-small" disabled={creatingOffer} style={{ marginTop: "12px" }}>
                      {creatingOffer ? "Generating Offer..." : "Save Formal Draft Offer"}
                    </button>
                  </form>
                </div>
              )}

              {!offers.length ? (
                <div className="studio-empty-state">
                  <div className="empty-icon">💼</div>
                  <h4>No Active Offers Found</h4>
                  <p>{role === "candidate" ? "You have no pending job offers at this time." : "Select a candidate to generate a formal offer."}</p>
                </div>
              ) : (
                <div className="offers-grid">
                  {(Array.isArray(offers) ? offers : []).map((offer) => (
                    <div className={`offer-card status-${offer.status}`} key={offer.id}>
                      <div className="offer-header">
                        <div>
                          <h3>{offer.job_title}</h3>
                          <span className="small-meta">Candidate: {offer.candidate_name} ({offer.candidate_email})</span>
                          {offer.department && <span className="small-meta" style={{ display: "block" }}>Dept: {offer.department} · {offer.work_location || "Hybrid"}</span>}
                        </div>
                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                          {offer.version && <span className="status-pill pill-secondary">v{offer.version}</span>}
                          <span className={`status-pill pill-${offer.status}`}>{offer.status.toUpperCase()}</span>
                        </div>
                      </div>

                      <div className="offer-salary-tag">
                        <strong>Compensation:</strong> {offer.salary_currency} {Number(offer.salary_offered).toLocaleString()} / year
                      </div>

                      <div className="offer-dates-row">
                        <span>📅 <strong>Start Date:</strong> {new Date(offer.joining_date).toLocaleDateString()}</span>
                        <span>⏳ <strong>Valid Until:</strong> {new Date(offer.expiry_date).toLocaleDateString()}</span>
                      </div>

                      {offer.benefits && <p className="offer-benefits"><strong>Perks:</strong> {offer.benefits}</p>}

                      {offer.status === "negotiation_requested" && (
                        <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: "6px", padding: "8px 12px", marginTop: "10px", fontSize: "13px", color: "#92400e" }}>
                          <strong>💬 Negotiation Request:</strong> {offer.candidate_decline_reason || "Candidate requested compensation / terms adjustment."}
                        </div>
                      )}

                      {offer.status === "declined" && (
                        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", padding: "8px 12px", marginTop: "10px", fontSize: "13px", color: "#991b1b" }}>
                          <strong>Decline Reason:</strong> {offer.candidate_decline_reason || "Candidate declined offer."}
                        </div>
                      )}

                      <div className="card-actions" style={{ marginTop: "14px", flexWrap: "wrap", gap: "8px" }}>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          disabled={downloadingOfferId === offer.id}
                          onClick={() => handleDownloadOfferPdf(offer.id, offer.job_title)}
                        >
                          {downloadingOfferId === offer.id ? "Downloading..." : "📄 Download PDF"}
                        </button>

                        {role === "recruiter" && offer.status === "draft" && (
                          <button type="button" className="button button-small" onClick={() => handleSendOffer(offer.id)}>
                            Send Offer to Candidate
                          </button>
                        )}

                        {role === "candidate" && offer.status === "sent" && (
                          <>
                            <button
                              type="button"
                              className="button button-small"
                              onClick={() => handleCandidateRespondOffer(offer.id, "accept")}
                            >
                              ✓ Accept Offer
                            </button>
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              onClick={() => {
                                setNegotiateId(negotiateId === offer.id ? null : offer.id);
                                setDateChangeId(null);
                                setDecliningId(null);
                              }}
                            >
                              💬 Negotiate Terms
                            </button>
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              onClick={() => {
                                setDateChangeId(dateChangeId === offer.id ? null : offer.id);
                                setNegotiateId(null);
                                setDecliningId(null);
                              }}
                            >
                              📅 Change Start Date
                            </button>
                            <button
                              type="button"
                              className="button button-danger button-small"
                              onClick={() => {
                                setDecliningId(decliningId === offer.id ? null : offer.id);
                                setNegotiateId(null);
                                setDateChangeId(null);
                              }}
                            >
                              Decline Offer
                            </button>
                          </>
                        )}
                      </div>

                      {/* INLINE NEGOTIATION FORM */}
                      {negotiateId === offer.id && (
                        <div style={{ background: "var(--surface-alt, #f8fafc)", border: "1px solid var(--border)", borderRadius: "8px", padding: "12px", marginTop: "12px" }}>
                          <h4 style={{ margin: "0 0 8px", fontSize: "14px" }}>Propose Counter-Offer or Clarification</h4>
                          <input
                            type="number"
                            placeholder={`Desired Annual Salary in ${offer.salary_currency} (Optional)`}
                            value={requestedSalary}
                            onChange={(e) => setRequestedSalary(e.target.value)}
                            style={{ marginBottom: "8px", width: "100%" }}
                          />
                          <textarea
                            rows={2}
                            placeholder="State your counter-proposal, justification, or clarification notes..."
                            value={negotiationNotes}
                            onChange={(e) => setNegotiationNotes(e.target.value)}
                            style={{ width: "100%" }}
                          />
                          <div className="card-actions" style={{ marginTop: "8px" }}>
                            <button
                              type="button"
                              className="button button-small"
                              onClick={() => handleCandidateRespondOffer(offer.id, "negotiate")}
                            >
                              Submit Counter-Proposal
                            </button>
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              onClick={() => setNegotiateId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* INLINE DATE CHANGE FORM */}
                      {dateChangeId === offer.id && (
                        <div style={{ background: "var(--surface-alt, #f8fafc)", border: "1px solid var(--border)", borderRadius: "8px", padding: "12px", marginTop: "12px" }}>
                          <h4 style={{ margin: "0 0 8px", fontSize: "14px" }}>Request Start Date Adjustment</h4>
                          <label className="field-label" style={{ display: "block", marginBottom: "4px" }}>Proposed New Start Date</label>
                          <input
                            type="date"
                            value={requestedJoiningDate}
                            onChange={(e) => setRequestedJoiningDate(e.target.value)}
                            style={{ marginBottom: "8px", width: "100%" }}
                          />
                          <textarea
                            rows={2}
                            placeholder="Reason for date adjustment (notice period, relocation, personal)..."
                            value={dateChangeNotes}
                            onChange={(e) => setDateChangeNotes(e.target.value)}
                            style={{ width: "100%" }}
                          />
                          <div className="card-actions" style={{ marginTop: "8px" }}>
                            <button
                              type="button"
                              className="button button-small"
                              onClick={() => handleCandidateRespondOffer(offer.id, "change_joining_date", { requested_joining_date: requestedJoiningDate, negotiation_notes: dateChangeNotes })}
                            >
                              Submit Date Change Request
                            </button>
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              onClick={() => setDateChangeId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* INLINE DECLINE FORM */}
                      {decliningId === offer.id && (
                        <div className="decline-box" style={{ marginTop: "12px" }}>
                          <input
                            placeholder="Reason for declining (optional)..."
                            value={declineReason}
                            onChange={(e) => setDeclineReason(e.target.value)}
                            className="small-input"
                          />
                          <div className="card-actions" style={{ marginTop: "6px" }}>
                            <button
                              type="button"
                              className="button button-danger button-small"
                              onClick={() => handleCandidateRespondOffer(offer.id, "decline")}
                            >
                              Confirm Decline
                            </button>
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              onClick={() => setDecliningId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ONBOARDING DOCUMENTS */}
          {activeTab === "documents" && (
            <div className="tab-pane">
              {!documents.length ? (
                <div className="studio-empty-state">
                  <div className="empty-icon">📁</div>
                  <h4>No Onboarding Document Checklists Generated</h4>
                  <p>Checklists are automatically generated once a candidate accepts a formal job offer.</p>
                </div>
              ) : (
                <div className="docs-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Document Requirement</th>
                        <th>Mandatory</th>
                        <th>Status</th>
                        <th>File</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(Array.isArray(documents) ? documents : []).map((doc) => (
                        <tr key={doc.id}>
                          <td>
                            <strong>{doc.document_type}</strong>
                            <p className="small-meta">{doc.document_name}</p>
                            {doc.rejection_reason && (
                              <p className="resume-error small-meta">Feedback: {doc.rejection_reason}</p>
                            )}
                          </td>
                          <td>{doc.is_mandatory ? "Yes" : "Optional"}</td>
                          <td>
                            <span className={`status-pill pill-${doc.status}`}>{doc.status.replace("_", " ")}</span>
                          </td>
                          <td>
                            {doc.original_filename ? (
                              <a
                                href={`${api.defaults.baseURL || ""}${doc.file_path}`}
                                target="_blank"
                                rel="noreferrer"
                                className="doc-download-link"
                              >
                                📄 {doc.original_filename}
                              </a>
                            ) : (
                              <span className="small-meta">Not uploaded</span>
                            )}
                          </td>
                          <td>
                            {role === "candidate" && (
                              <label className="upload-btn-label">
                                {doc.file_path ? "Replace File" : "Upload File"}
                                <input
                                  type="file"
                                  style={{ display: "none" }}
                                  onChange={(e) => handleFileUpload(doc.id, e.target.files?.[0])}
                                />
                              </label>
                            )}

                            {role === "recruiter" && doc.status === "under_review" && (
                              <div className="card-actions">
                                <button
                                  type="button"
                                  className="button button-small"
                                  onClick={() => handleReviewDocument(doc.id, "approved")}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="button button-danger button-small"
                                  onClick={() => {
                                    const reason = prompt("Enter reason for rejection / resubmission request:");
                                    if (reason) handleReviewDocument(doc.id, "resubmission_required", reason);
                                  }}
                                >
                                  Reject / Resubmit
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: JOINING MANAGEMENT */}
          {activeTab === "joining" && (
            <div className="tab-pane">
              {role === "recruiter" && applicationId && (
                <div className="editor-subpanel" style={{ marginBottom: "24px" }}>
                  <h3>Schedule Official Candidate Joining</h3>
                  <form onSubmit={handleScheduleJoining}>
                    <div className="form-grid-2">
                      <div>
                        <label className="field-label">Scheduled Joining Date</label>
                        <input
                          type="date"
                          required
                          value={joiningDraft.scheduled_joining_date}
                          onChange={(e) => setJoiningDraft({ ...joiningDraft, scheduled_joining_date: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Reporting Manager</label>
                        <input
                          placeholder="e.g. Engineering Director"
                          value={joiningDraft.reporting_manager}
                          onChange={(e) => setJoiningDraft({ ...joiningDraft, reporting_manager: e.target.value })}
                        />
                      </div>
                      <input
                        className="full-width"
                        placeholder="Work Location / Remote Address"
                        value={joiningDraft.work_location}
                        onChange={(e) => setJoiningDraft({ ...joiningDraft, work_location: e.target.value })}
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Onboarding instructions and equipment details..."
                      value={joiningDraft.onboarding_notes}
                      onChange={(e) => setJoiningDraft({ ...joiningDraft, onboarding_notes: e.target.value })}
                      style={{ marginTop: "10px" }}
                    />
                    <button type="submit" className="button button-small" disabled={schedulingJoining} style={{ marginTop: "12px" }}>
                      {schedulingJoining ? "Scheduling..." : "Schedule Official Joining"}
                    </button>
                  </form>
                </div>
              )}

              {!joiningRecords.length ? (
                <div className="studio-empty-state">
                  <div className="empty-icon">🗓️</div>
                  <h4>No Joining Schedules Found</h4>
                  <p>Joining schedules will appear here once official dates are set by HR.</p>
                </div>
              ) : (
                <div className="joining-records-list">
                  {joiningRecords.map((jr) => (
                    <div className="joining-card" key={jr.id}>
                      <div className="joining-header">
                        <div>
                          <h3>{jr.job_title}</h3>
                          <span className="small-meta">Candidate: {jr.candidate_name} ({jr.candidate_email})</span>
                        </div>
                        <span className={`status-pill pill-${jr.status}`}>{jr.status.replace("_", " ").toUpperCase()}</span>
                      </div>

                      <div className="joining-details-grid">
                        <div>📅 <strong>Scheduled Date:</strong> {new Date(jr.scheduled_joining_date).toLocaleDateString()}</div>
                        {jr.actual_joining_date && (
                          <div>✅ <strong>Confirmed On:</strong> {new Date(jr.actual_joining_date).toLocaleDateString()}</div>
                        )}
                        <div>👤 <strong>Reporting To:</strong> {jr.reporting_manager || "Engineering Lead"}</div>
                        <div>📍 <strong>Location:</strong> {jr.work_location || "Headquarters"}</div>
                      </div>

                      {jr.onboarding_notes && (
                        <p className="small-meta" style={{ marginTop: "10px" }}>
                          <strong>Notes:</strong> {jr.onboarding_notes}
                        </p>
                      )}

                      {role === "recruiter" && jr.status !== "joined" && (
                        <div className="card-actions" style={{ marginTop: "14px" }}>
                          <button
                            type="button"
                            className="button button-small"
                            onClick={() => handleConfirmJoined(jr.id)}
                          >
                            ✓ Confirm Candidate Joined (Mark Hired)
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
