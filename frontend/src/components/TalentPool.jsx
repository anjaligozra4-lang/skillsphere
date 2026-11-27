import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function TalentPool({ onFeedback, onSelectCandidate }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  const fetchTalentPool = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (searchTerm) params.append("search", searchTerm);
      if (tagFilter) params.append("tag", tagFilter);

      const res = await api.get(`/api/talent-pool?${params.toString()}`);
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.items) ? res.data.items : [];
      setRecords(list);
    } catch (err) {
      setRecords([]);
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load talent pool", true);
    } finally {
      setLoading(false);
    }
  }, [searchTerm, tagFilter]);

  useEffect(() => {
    fetchTalentPool();
  }, [fetchTalentPool]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchTalentPool();
  };

  const handleRemove = async (id) => {
    if (!window.confirm("Remove candidate from talent pool?")) return;
    try {
      await api.delete(`/api/talent-pool/${id}`);
      setRecords((prev) => prev.filter((r) => r.id !== id));
      onFeedback?.("Candidate removed from talent pool.");
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to remove candidate", true);
    }
  };

  return (
    <section className="panel talent-pool-panel" id="recruiter-talent-pool">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Strategic Sourcing</span>
          <h2>Candidate Talent Pool</h2>
          <p className="small-meta">Preserve high-potential talent with custom competency tags and private recruiter notes.</p>
        </div>
      </div>

      <form className="applicant-filters-grid" onSubmit={handleSearch}>
        <input
          placeholder="Search by name, email, or skills..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <input
          placeholder="Filter by custom tag (e.g. Architect, Kubernetes)..."
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
        />
        <div className="card-actions">
          <button type="submit" className="button button-small">Search Talent</button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => {
              setSearchTerm("");
              setTagFilter("");
              fetchTalentPool();
            }}
          >
            Reset
          </button>
        </div>
      </form>

      {loading ? (
        <p className="loading-message">Loading talent pool...</p>
      ) : !records.length ? (
        <div className="studio-empty-state">
          <div className="empty-icon">👥</div>
          <h4>No Candidates in Talent Pool</h4>
          <p>You can add candidates directly from the applicant cards or Candidate 360 profile.</p>
        </div>
      ) : (
        <div className="talent-pool-grid">
          {(Array.isArray(records) ? records : []).map((r) => (
            <div className="talent-card" key={r.id}>
              <div className="talent-card-header">
                <div>
                  <h3>{r.full_name || r.candidate_name}</h3>
                  <p className="small-meta">{r.email || r.candidate_email} · {r.location || "Location not specified"}</p>
                </div>
                {r.rating && (
                  <div className="rating-stars" title={`${r.rating} / 5 Rating`}>
                    {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}
                  </div>
                )}
              </div>

              {r.headline && <p className="talent-headline">{r.headline}</p>}

              {r.tags && (
                <div className="talent-tags-row">
                  {r.tags.split(",").map((t, idx) => (
                    <span className="talent-tag-pill" key={idx}>
                      🏷️ {t.trim()}
                    </span>
                  ))}
                </div>
              )}

              {r.skills && r.skills.length > 0 && (
                <div className="talent-skills-row">
                  <strong>Skills:</strong> {r.skills.slice(0, 6).join(", ")}
                </div>
              )}

              {r.notes && (
                <div className="talent-notes-box">
                  <strong>Notes:</strong> {r.notes}
                </div>
              )}

              <div className="card-actions" style={{ marginTop: "14px" }}>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => onSelectCandidate?.(r.candidate_id)}
                >
                  View 360° Profile
                </button>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={() => handleRemove(r.id)}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
