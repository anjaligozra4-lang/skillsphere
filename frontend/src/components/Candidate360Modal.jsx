import { useEffect, useRef, useState } from "react";
import api from "../api";

export default function Candidate360Modal({
  open,
  onClose,
  candidateId,
  onFeedback,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview"); // overview, applications, assessments, interviews, offers, talent

  // Talent pool quick-save state
  const [tpTags, setTpTags] = useState("");
  const [tpNotes, setTpNotes] = useState("");
  const [tpRating, setTpRating] = useState(5);
  const [savingTp, setSavingTp] = useState(false);
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  useEffect(() => {
    if (!open || !candidateId) return;

    const fetch360 = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/api/candidate-360/${candidateId}`);
        setData(res.data);
        if (res.data.talent_pool) {
          setTpTags(res.data.talent_pool.tags || "");
          setTpNotes(res.data.talent_pool.notes || "");
          setTpRating(res.data.talent_pool.rating || 5);
        }
      } catch (err) {
        onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load Candidate 360 profile", true);
      } finally {
        setLoading(false);
      }
    };

    fetch360();
  }, [open, candidateId]);

  if (!open) return null;

  const handleSaveTalentPool = async () => {
    try {
      setSavingTp(true);
      await api.post("/api/talent-pool", {
        candidate_id: candidateId,
        tags: tpTags,
        notes: tpNotes,
        rating: Number(tpRating),
      });
      onFeedback?.("Candidate saved to Talent Pool!");
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to save to talent pool", true);
    } finally {
      setSavingTp(false);
    }
  };

  const cand = data?.candidate || {};

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card candidate-360-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="candidate-360-title-row">
              <h3>{cand.full_name || "Candidate Profile"}</h3>
              {cand.headline && <span className="headline-badge">{cand.headline}</span>}
            </div>
            <p className="small-meta">
              📧 {cand.contact_email || cand.email} · 📞 {cand.phone || "No phone"} · 📍 {cand.location || "Remote"}
            </p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close modal">
            &times;
          </button>
        </div>

        <div className="studio-tabs-bar" style={{ padding: "0 24px" }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            Overview & Skills
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "applications" ? "active" : ""}`}
            onClick={() => setActiveTab("applications")}
          >
            Applications ({data?.applications?.length || 0})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "assessments" ? "active" : ""}`}
            onClick={() => setActiveTab("assessments")}
          >
            Assessments ({data?.assessments?.length || 0})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "interviews" ? "active" : ""}`}
            onClick={() => setActiveTab("interviews")}
          >
            Interviews ({data?.interviews?.length || 0})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "offers" ? "active" : ""}`}
            onClick={() => setActiveTab("offers")}
          >
            Offers & Documents
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "talent" ? "active" : ""}`}
            onClick={() => setActiveTab("talent")}
          >
            Talent Pool
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: "68vh", overflowY: "auto" }}>
          {loading ? (
            <p className="loading-message">Loading Candidate 360 profile...</p>
          ) : (
            <>
              {activeTab === "overview" && (
                <div className="c360-pane">
                  {cand.summary && (
                    <div className="c360-section">
                      <h4>Professional Summary</h4>
                      <p>{cand.summary}</p>
                    </div>
                  )}

                  <div className="c360-section">
                    <h4>Technical & Domain Skills</h4>
                    <div className="skills-tags-wrap">
                      {(cand.skills || []).map((s) => (
                        <span className="skill-pill" key={s}>
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {cand.experience && (
                    <div className="c360-section">
                      <h4>Work Experience</h4>
                      <p>{cand.experience}</p>
                    </div>
                  )}

                  {cand.education && (
                    <div className="c360-section">
                      <h4>Education</h4>
                      <p>{cand.education}</p>
                    </div>
                  )}

                  {cand.projects && (
                    <div className="c360-section">
                      <h4>Projects</h4>
                      <p>{cand.projects}</p>
                    </div>
                  )}

                  {cand.certifications && (
                    <div className="c360-section">
                      <h4>Certifications</h4>
                      <p>{cand.certifications}</p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "applications" && (
                <div className="c360-pane">
                  {!data?.applications?.length ? (
                    <p className="small-meta">No applications submitted yet.</p>
                  ) : (
                    data.applications.map((app) => (
                      <div className="c360-app-card" key={app.id}>
                        <div className="app-card-head">
                          <div>
                            <strong>{app.job_title}</strong>
                            <span className="small-meta"> · Applied {new Date(app.applied_at).toLocaleDateString()}</span>
                          </div>
                          <span className={`status-pill pill-${app.status}`}>{app.status.replace("_", " ").toUpperCase()}</span>
                        </div>

                        {app.match_score != null && (
                          <div className="small-meta" style={{ marginTop: "6px" }}>
                            ATS Match Score: <strong>{Number(app.match_score).toFixed(1)}%</strong>
                          </div>
                        )}

                        <div className="timeline-wrap" style={{ marginTop: "12px" }}>
                          <strong>Stage History Timeline:</strong>
                          <div className="history-entries">
                            {(app.history || []).map((h, i) => (
                              <div className="timeline-node" key={i}>
                                <div className="timeline-dot" />
                                <div className="timeline-text">
                                  <span>{h.previous_status || "Initiated"} → <strong>{h.new_status}</strong></span>
                                  <small>By {h.actor_name} on {new Date(h.created_at).toLocaleString()}</small>
                                  {h.note && <p className="timeline-note">{h.note}</p>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "assessments" && (
                <div className="c360-pane">
                  {!data?.assessments?.length ? (
                    <p className="small-meta">No assessment assignments found.</p>
                  ) : (
                    data.assessments.map((asg) => (
                      <div className="c360-card" key={asg.id}>
                        <div className="app-card-head">
                          <strong>{asg.assessment_title}</strong>
                          <span className={`status-pill ${asg.is_passed ? "pill-approved" : "pill-pending"}`}>
                            {asg.is_passed ? "PASSED" : asg.test_status.toUpperCase()}
                          </span>
                        </div>
                        <div className="small-meta" style={{ marginTop: "6px" }}>
                          Score: <strong>{asg.score ?? "—"} / {asg.total_marks ?? "—"}</strong> ({asg.percentage != null ? `${Number(asg.percentage).toFixed(1)}%` : "Not graded"})
                        </div>
                        {asg.submitted_at && (
                          <small>Submitted on {new Date(asg.submitted_at).toLocaleString()}</small>
                        )}
                      </div>
                    ))
                  )}

                  {data?.proctoring_alerts?.length > 0 && (
                    <div style={{ marginTop: "18px" }}>
                      <h4>Proctoring Alerts Timeline ({data.proctoring_alerts.length})</h4>
                      {data.proctoring_alerts.map((pa) => (
                        <div className="proctoring-mini-alert" key={pa.id}>
                          <span>⚠️ {pa.event_type.replace("_", " ").toUpperCase()}</span>
                          <small>{new Date(pa.created_at).toLocaleString()} · Status: {pa.review_status}</small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "interviews" && (
                <div className="c360-pane">
                  {!data?.interviews?.length ? (
                    <p className="small-meta">No interviews scheduled yet.</p>
                  ) : (
                    data.interviews.map((iv) => (
                      <div className="c360-card" key={iv.id}>
                        <div className="app-card-head">
                          <div>
                            <strong>Round {iv.round_number}: {iv.round_name}</strong>
                            <p className="small-meta">Scheduled for {new Date(iv.scheduled_at).toLocaleString()}</p>
                          </div>
                          <span className={`status-pill pill-${iv.status}`}>{iv.status.toUpperCase()}</span>
                        </div>
                        {iv.recommendation && (
                          <div className="small-meta" style={{ marginTop: "6px" }}>
                            Recommendation: <strong>{iv.recommendation.toUpperCase()}</strong> · Rating: {iv.rating}/5
                          </div>
                        )}
                        {iv.feedback && <p className="small-meta" style={{ marginTop: "6px" }}><strong>Feedback:</strong> {iv.feedback}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "offers" && (
                <div className="c360-pane">
                  <h4>Offers Extended</h4>
                  {!data?.offers?.length ? (
                    <p className="small-meta">No offers extended.</p>
                  ) : (
                    data.offers.map((of) => (
                      <div className="c360-card" key={of.id}>
                        <div className="app-card-head">
                          <strong>{of.job_title}</strong>
                          <span className={`status-pill pill-${of.status}`}>{of.status.toUpperCase()}</span>
                        </div>
                        <p className="small-meta">Compensation: {of.salary} · Expected Joining: {new Date(of.joining_date).toLocaleDateString()}</p>
                      </div>
                    ))
                  )}

                  <h4 style={{ marginTop: "18px" }}>Onboarding Documents</h4>
                  {!data?.documents?.length ? (
                    <p className="small-meta">No onboarding documents requested.</p>
                  ) : (
                    data.documents.map((d) => (
                      <div className="c360-card" key={d.id}>
                        <div className="app-card-head">
                          <strong>{d.type}: {d.name}</strong>
                          <span className={`status-pill pill-${d.status}`}>{d.status}</span>
                        </div>
                        {d.uploaded_at && <small>Uploaded on {new Date(d.uploaded_at).toLocaleDateString()}</small>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "talent" && (
                <div className="c360-pane">
                  <h4>Add to Talent Pool for Future Roles</h4>
                  <p className="small-meta">Tag candidate skills and store private recruiter notes for re-engagement.</p>

                  <div className="form-group" style={{ marginTop: "12px" }}>
                    <label>Skill Tags (comma separated)</label>
                    <input
                      placeholder="e.g. Distributed Systems, Kubernetes, Team Lead"
                      value={tpTags}
                      onChange={(e) => setTpTags(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label>Candidate Rating (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={tpRating}
                      onChange={(e) => setTpRating(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label>Internal Talent Notes</label>
                    <textarea
                      rows={3}
                      placeholder="Private recruiter impressions and potential future team fit..."
                      value={tpNotes}
                      onChange={(e) => setTpNotes(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="button button-small"
                    disabled={savingTp}
                    onClick={handleSaveTalentPool}
                  >
                    {savingTp ? "Saving..." : "Save to Talent Pool"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
