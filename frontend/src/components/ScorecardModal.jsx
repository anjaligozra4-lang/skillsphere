import { useState } from "react";
import api from "../api";

export default function ScorecardModal({
  open,
  onClose,
  interview,
  onDecisionCompleted,
  onFeedback,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    technical_score: 4,
    problem_solving_score: 4,
    communication_score: 4,
    experience_fit_score: 4,
    strengths: "",
    areas_for_evidence: "",
    detailed_feedback: "",
    recommendation: "hire",
  });
  const [decisionAction, setDecisionAction] = useState("pass_next_round"); // 'pass_next_round', 'pass_final_select', 'fail'
  const [candidateMessage, setCandidateMessage] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [aiSummary, setAiSummary] = useState(null);
  const [loadingAiSummary, setLoadingAiSummary] = useState(false);

  const handleFetchAiSummary = async () => {
    try {
      setLoadingAiSummary(true);
      const res = await api.get(`/api/scorecards/${interview.id}/ai-summary`);
      setAiSummary(res.data);
    } catch {
      onFeedback?.("Could not generate AI evaluation summary.", true);
    } finally {
      setLoadingAiSummary(false);
    }
  };

  if (!open || !interview) return null;

  const overall = (
    (Number(form.technical_score) +
      Number(form.problem_solving_score) +
      Number(form.communication_score) +
      Number(form.experience_fit_score)) /
    4
  ).toFixed(1);

  const handleSubmitScorecardAndDecision = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);

      // 1. Submit scorecard
      await api.post(`/api/interviews/${interview.id}/scorecard`, {
        technical_score: Number(form.technical_score),
        problem_solving_score: Number(form.problem_solving_score),
        communication_score: Number(form.communication_score),
        experience_fit_score: Number(form.experience_fit_score),
        strengths: form.strengths,
        areas_for_evidence: form.areas_for_evidence,
        detailed_feedback: form.detailed_feedback,
        recommendation: form.recommendation,
      });

      // 2. Submit stage decision
      const res = await api.post(`/api/interviews/${interview.id}/decision`, {
        action: decisionAction,
        notes: internalNotes || form.detailed_feedback,
        feedback_for_candidate: candidateMessage || undefined,
      });

      onFeedback?.(`Evaluation submitted! Candidate stage updated to '${res.data.new_status}'.`);
      onDecisionCompleted?.();
      onClose();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to submit interview evaluation", true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card scorecard-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Interview Evaluation Scorecard</h3>
            <p className="small-meta">
              Round {interview.round_number}: {interview.round_name} · Candidate: {interview.candidate_name || "Applicant"}
            </p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close modal">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmitScorecardAndDecision}>
          <div className="modal-body">
            <div className="scorecard-grid">
              <div className="rating-row">
                <label>Technical Competency (1-5)</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={form.technical_score}
                  onChange={(e) => setForm({ ...form, technical_score: e.target.value })}
                />
                <span className="rating-val">{form.technical_score} / 5</span>
              </div>

              <div className="rating-row">
                <label>Problem Solving & System Design (1-5)</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={form.problem_solving_score}
                  onChange={(e) => setForm({ ...form, problem_solving_score: e.target.value })}
                />
                <span className="rating-val">{form.problem_solving_score} / 5</span>
              </div>

              <div className="rating-row">
                <label>Communication & Articulation (1-5)</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={form.communication_score}
                  onChange={(e) => setForm({ ...form, communication_score: e.target.value })}
                />
                <span className="rating-val">{form.communication_score} / 5</span>
              </div>

              <div className="rating-row">
                <label>Role & Experience Alignment (1-5)</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={form.experience_fit_score}
                  onChange={(e) => setForm({ ...form, experience_fit_score: e.target.value })}
                />
                <span className="rating-val">{form.experience_fit_score} / 5</span>
              </div>
            </div>

            <div className="overall-score-pill" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
              <div><strong>Calculated Average Score:</strong> {overall} / 5.0</div>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleFetchAiSummary}
                disabled={loadingAiSummary}
              >
                {loadingAiSummary ? "Analyzing..." : "✨ AI Interview Summary"}
              </button>
            </div>

            {aiSummary && (
              <div style={{ background: "var(--surface-alt, #f8fafc)", border: "1px solid var(--border)", borderRadius: "8px", padding: "12px", marginTop: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                  <strong>🤖 AI Grounded Evaluation Summary</strong>
                  <span className="status-pill pill-selected">{aiSummary.recommendation}</span>
                </div>
                <p style={{ margin: "4px 0 8px", fontSize: "13px", color: "var(--text)" }}>{aiSummary.summary}</p>
                {aiSummary.strengths?.length > 0 && (
                  <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                    <strong>Key Observed Strengths:</strong> {aiSummary.strengths.join("; ")}
                  </div>
                )}
                {aiSummary.skill_gaps?.length > 0 && (
                  <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
                    <strong>Competency Focus / Gaps:</strong> {aiSummary.skill_gaps.join("; ")}
                  </div>
                )}
              </div>
            )}

            <div className="form-group" style={{ marginTop: "14px" }}>
              <label>Key Strengths Observed</label>
              <textarea
                rows={2}
                placeholder="What did the candidate execute particularly well?"
                value={form.strengths}
                onChange={(e) => setForm({ ...form, strengths: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Areas Requiring Further Evidence</label>
              <textarea
                rows={2}
                placeholder="Any gaps or competencies to verify in subsequent rounds..."
                value={form.areas_for_evidence}
                onChange={(e) => setForm({ ...form, areas_for_evidence: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Detailed Feedback & Summary</label>
              <textarea
                rows={3}
                placeholder="Comprehensive interview feedback summary..."
                value={form.detailed_feedback}
                onChange={(e) => setForm({ ...form, detailed_feedback: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Interviewer Hiring Recommendation</label>
              <div className="recommendation-radio-group">
                {[
                  ["strong_hire", "Strong Hire"],
                  ["hire", "Hire"],
                  ["hold", "Hold / On Fence"],
                  ["no_hire", "No Hire"],
                ].map(([val, label]) => (
                  <label key={val} className={`radio-pill ${form.recommendation === val ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="recommendation"
                      value={val}
                      checked={form.recommendation === val}
                      onChange={(e) => setForm({ ...form, recommendation: e.target.value })}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <hr style={{ margin: "20px 0", borderColor: "var(--border)" }} />

            <div className="decision-section">
              <h4>Candidate Progression Decision</h4>
              <p className="small-meta">Select the recruitment lifecycle action to execute in the pipeline:</p>

              <div className="decision-choices-grid">
                <label className={`decision-card ${decisionAction === "pass_next_round" ? "active" : ""}`}>
                  <input
                    type="radio"
                    name="decisionAction"
                    value="pass_next_round"
                    checked={decisionAction === "pass_next_round"}
                    onChange={(e) => setDecisionAction(e.target.value)}
                  />
                  <div>
                    <strong>Pass → Move to Next Round</strong>
                    <small>Unlocks scheduling for Round {interview.round_number + 1} and notifies candidate.</small>
                  </div>
                </label>

                <label className={`decision-card ${decisionAction === "pass_final_select" ? "active" : ""}`}>
                  <input
                    type="radio"
                    name="decisionAction"
                    value="pass_final_select"
                    checked={decisionAction === "pass_final_select"}
                    onChange={(e) => setDecisionAction(e.target.value)}
                  />
                  <div>
                    <strong>Final Pass → Mark Selected</strong>
                    <small>Final interview passed. Moves candidate to Selected stage and unlocks offer generation.</small>
                  </div>
                </label>

                <label className={`decision-card reject-card ${decisionAction === "fail" ? "active" : ""}`}>
                  <input
                    type="radio"
                    name="decisionAction"
                    value="fail"
                    checked={decisionAction === "fail"}
                    onChange={(e) => setDecisionAction(e.target.value)}
                  />
                  <div>
                    <strong>Conclude / Reject</strong>
                    <small>Rejects candidate respectfully without exposing internal scorecards.</small>
                  </div>
                </label>
              </div>

              {decisionAction === "fail" && (
                <div className="form-group" style={{ marginTop: "12px" }}>
                  <label>Respectful Message for Candidate (Optional override)</label>
                  <textarea
                    rows={2}
                    placeholder="Candidate-facing feedback note (leave blank for standard courteous message)..."
                    value={candidateMessage}
                    onChange={(e) => setCandidateMessage(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="button button-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="button" disabled={submitting}>
              {submitting ? "Submitting Decision..." : "Submit Scorecard & Decision"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
