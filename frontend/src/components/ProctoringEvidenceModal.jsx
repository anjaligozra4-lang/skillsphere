import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function ProctoringEvidenceModal({
  open,
  onClose,
  assignmentId,
  interviewId,
  candidateName,
  onFeedback,
}) {
  const [evidenceList, setEvidenceList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeSnapshot, setActiveSnapshot] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [notesDraft, setNotesDraft] = useState({});
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  const fetchEvidence = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (assignmentId) params.append("assignment_id", assignmentId);
      if (interviewId) params.append("interview_id", interviewId);

      const res = await api.get(`/api/proctoring/evidence?${params.toString()}`);
      setEvidenceList(Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.items) ? res.data.items : []);
    } catch (err) {
      setEvidenceList([]);
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load proctoring evidence", true);
    } finally {
      setLoading(false);
    }
  }, [assignmentId, interviewId]);

  useEffect(() => {
    if (open) fetchEvidence();
  }, [open, fetchEvidence]);

  if (!open) return null;

  const handleUpdateStatus = async (id, status) => {
    try {
      setUpdatingId(id);
      await api.patch(`/api/proctoring/evidence/${id}`, {
        review_status: status,
        recruiter_notes: notesDraft[id] || undefined,
      });
      setEvidenceList((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, review_status: status, recruiter_notes: notesDraft[id] || item.recruiter_notes } : item
        )
      );
      onFeedback?.(`Evidence marked as ${status}`);
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to update review status", true);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card proctoring-evidence-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Proctoring & Camera Evidence Review</h3>
            <p className="small-meta">
              Event timeline and snapshots for {candidateName || "Candidate"}. Alerts are for human review only.
            </p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close modal">
            &times;
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <p className="loading-message">Loading event timeline...</p>
          ) : !evidenceList.length ? (
            <div className="studio-empty-state">
              <div className="empty-icon">✅</div>
              <h4>No Suspicious Activity Detected</h4>
              <p>The candidate completed the session without triggering browser tab or focus events.</p>
            </div>
          ) : (
            <div className="evidence-timeline">
              {evidenceList.map((item) => (
                <div className={`evidence-card status-${item.review_status}`} key={item.id}>
                  <div className="evidence-header">
                    <div>
                      <strong className="event-type-badge">{item.event_type.replace("_", " ").toUpperCase()}</strong>
                      <span className="small-meta"> · {new Date(item.created_at).toLocaleString()}</span>
                    </div>
                    <span className={`status-pill pill-${item.review_status}`}>{item.review_status}</span>
                  </div>

                  <div className="evidence-body">
                    {item.snapshot_data_url || item.snapshot_file_path ? (
                      <div className="snapshot-preview-box">
                        <img
                          src={item.snapshot_data_url || `${api.defaults.baseURL || ""}${item.snapshot_file_path}`}
                          alt="Proctoring Snapshot"
                          className="snapshot-thumb"
                          onClick={() => setActiveSnapshot(item.snapshot_data_url || `${api.defaults.baseURL || ""}${item.snapshot_file_path}`)}
                        />
                        <span className="snapshot-zoom-hint">Click image to expand</span>
                      </div>
                    ) : (
                      <div className="no-snapshot-box">No camera snapshot recorded for this signal.</div>
                    )}

                    <div className="evidence-action-col">
                      <input
                        placeholder="Add recruiter review notes..."
                        value={notesDraft[item.id] !== undefined ? notesDraft[item.id] : item.recruiter_notes || ""}
                        onChange={(e) => setNotesDraft({ ...notesDraft, [item.id]: e.target.value })}
                        className="small-input"
                      />
                      <div className="card-actions">
                        <button
                          type="button"
                          className="button button-small"
                          disabled={updatingId === item.id || item.review_status === "reviewed"}
                          onClick={() => handleUpdateStatus(item.id, "reviewed")}
                        >
                          Mark Reviewed
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          disabled={updatingId === item.id || item.review_status === "dismissed"}
                          onClick={() => handleUpdateStatus(item.id, "dismissed")}
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          className="button button-danger button-small"
                          disabled={updatingId === item.id || item.review_status === "flagged"}
                          onClick={() => handleUpdateStatus(item.id, "flagged")}
                        >
                          Flag
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {activeSnapshot && (
          <div className="snapshot-lightbox" onClick={() => setActiveSnapshot(null)}>
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              <img src={activeSnapshot} alt="Enlarged snapshot" />
              <button type="button" className="button button-small" onClick={() => setActiveSnapshot(null)}>
                Close Preview
              </button>
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
