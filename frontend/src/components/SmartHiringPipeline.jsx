import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

const DRAGGABLE_STAGES = new Set([
  "applied",
  "under_review",
  "screening",
  "shortlisted",
  "interview",
  "selected",
  "hired",
]);

// Helper for stage color indicators using SkillSphere's signature palette
const STAGE_COLORS = {
  applied: "#e11d48",
  under_review: "#be123c",
  screening: "#9f1239",
  shortlisted: "#881337",
  interview: "#e11d48",
  technical_round: "#be123c",
  interview_passed: "#0d9488",
  selected: "#10b981",
  offer_extended: "#059669",
  offer_accepted: "#047857",
  hired: "#047857",
  rejected: "#806b70",
  withdrawn: "#9ca3af",
};

export default function SmartHiringPipeline({
  jobs = [],
  onSelectCandidate,
  onFeedback,
}) {
  const [boardData, setBoardData] = useState({ stages: [] });
  const [selectedJobId, setSelectedJobId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [movingId, setMovingId] = useState(null);
  const movingIds = useRef(new Set());
  const [draggedCard, setDraggedCard] = useState(null);
  const [dropStage, setDropStage] = useState(null);

  const onFeedbackRef = useRef(onFeedback);
  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  const fetchBoard = useCallback(async ({ quiet = false } = {}) => {
    try {
      if (!quiet) setLoading(true);
      const url = selectedJobId ? `/api/pipeline/board?job_id=${selectedJobId}` : "/api/pipeline/board";
      const res = await api.get(url);
      const stages = Array.isArray(res?.data?.stages) ? res.data.stages : [];
      setBoardData({ stages });
    } catch (err) {
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load hiring pipeline board", true);
      setBoardData({ stages: [] });
    } finally {
      setLoading(false);
    }
  }, [selectedJobId]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const handleStageTransition = async (applicationId, targetStage) => {
    if (movingId !== null || movingIds.current.size > 0 || movingIds.current.has(applicationId)) return;
    const previousBoard = boardData;
    const source = boardData.stages.find((stage) => stage.cards?.some((card) => card.id === applicationId));
    const movingCard = source?.cards?.find((card) => card.id === applicationId);
    if (!movingCard || source.id === targetStage) return;
    setBoardData((current) => ({
      stages: current.stages.map((stage) => {
        if (stage.id === source.id) {
          const cards = stage.cards.filter((card) => card.id !== applicationId);
          return { ...stage, cards, count: cards.length };
        }
        if (stage.id === targetStage) {
          const cards = [...stage.cards, { ...movingCard, status: targetStage }];
          return { ...stage, cards, count: cards.length };
        }
        return stage;
      }),
    }));
    try {
      movingIds.current.add(applicationId);
      setMovingId(applicationId);
      await api.post("/api/pipeline/transition", {
        application_id: applicationId,
        target_stage: targetStage,
        expected_status: movingCard.status || source.id,
      });
      onFeedback?.(`Candidate moved to ${targetStage.replace("_", " ")}`);
      await fetchBoard({ quiet: true });
    } catch (err) {
      setBoardData(previousBoard);
      onFeedback?.(err?.response?.data?.detail || "Stage transition failed", true);
    } finally {
      movingIds.current.delete(applicationId);
      setMovingId(null);
    }
  };

  const stagesList = Array.isArray(boardData?.stages) ? boardData.stages : [];

  // Summary Metrics computed from actual stages data
  const totalInPipeline = stagesList.reduce((acc, s) => acc + (s.cards?.length || 0), 0);
  const inReviewCount = stagesList
    .filter((s) => ["applied", "under_review", "screening"].includes(s.id))
    .reduce((acc, s) => acc + (s.cards?.length || 0), 0);
  const inInterviewCount = stagesList
    .filter((s) => ["shortlisted", "interview", "technical_round", "interview_passed"].includes(s.id))
    .reduce((acc, s) => acc + (s.cards?.length || 0), 0);
  const hiredCount = stagesList
    .filter((s) => ["selected", "offer_extended", "offer_accepted", "hired"].includes(s.id))
    .reduce((acc, s) => acc + (s.cards?.length || 0), 0);

  const handleDrop = (event, stageId) => {
    event.preventDefault();
    setDropStage(null);
    if (!DRAGGABLE_STAGES.has(stageId) || !draggedCard || movingId !== null) return;
    handleStageTransition(draggedCard.id, stageId);
    setDraggedCard(null);
  };

  return (
    <section className="panel pipeline-section-panel" id="recruiter-smart-pipeline">
      <div className="section-heading pipeline-section-header">
        <div>
          <span className="eyebrow">Visual Applicant Tracking System</span>
          <h2>Smart Hiring Pipeline</h2>
          <p className="small-meta">
            Track candidates through recruitment stages from initial application to interviews, offers, and official joining.
          </p>
        </div>

        <div className="pipeline-controls-bar">
          <div className="pipeline-search-wrap">
            <svg
              className="pipeline-search-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidates or jobs..."
              className="job-filter-select pipeline-search-input"
              aria-label="Filter pipeline candidates"
            />
            {searchQuery && (
              <button
                type="button"
                className="pipeline-clear-search"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <div className="pipeline-select-wrap">
            <select
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="job-filter-select pipeline-job-select"
              aria-label="Filter by job opening"
            >
              <option value="">All Job Postings</option>
              {Array.isArray(jobs) &&
                jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.applications_count || 0})
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            className="button button-secondary button-small pipeline-refresh-btn"
            onClick={fetchBoard}
            title="Refresh Kanban Pipeline"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="23 4 23 10 17 10"></polyline>
              <polyline points="1 20 1 14 7 14"></polyline>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            <span>Refresh Board</span>
          </button>
        </div>
      </div>

      {/* Pipeline Summary Cards */}
      <div className="pipeline-summary-grid">
        <div className="stat-card pipeline-stat-card">
          <div className="stat-card-header">
            <span className="stat-card-label">Total in Pipeline</span>
            <span className="stat-card-icon-pill" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            </span>
          </div>
          <strong className="stat-value">{totalInPipeline}</strong>
          <span className="stat-card-hint">All active candidates</span>
        </div>

        <div className="stat-card pipeline-stat-card">
          <div className="stat-card-header">
            <span className="stat-card-label">Review &amp; Screening</span>
            <span className="stat-card-icon-pill" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
            </span>
          </div>
          <strong className="stat-value">{inReviewCount}</strong>
          <span className="stat-card-hint">Initial qualification</span>
        </div>

        <div className="stat-card pipeline-stat-card">
          <div className="stat-card-header">
            <span className="stat-card-label">In Interviews</span>
            <span className="stat-card-icon-pill" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            </span>
          </div>
          <strong className="stat-value">{inInterviewCount}</strong>
          <span className="stat-card-hint">Active evaluations</span>
        </div>

        <div className="stat-card pipeline-stat-card">
          <div className="stat-card-header">
            <span className="stat-card-label">Selected &amp; Hired</span>
            <span className="stat-card-icon-pill" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
            </span>
          </div>
          <strong className="stat-value">{hiredCount}</strong>
          <span className="stat-card-hint">Successful matches</span>
        </div>
      </div>

      {loading ? (
        <div className="pipeline-loading-container">
          <div className="pipeline-loading-spinner" aria-hidden="true" />
          <p className="loading-message">Loading Kanban Pipeline...</p>
        </div>
      ) : (
        <div className="kanban-board-container">
          {!stagesList.length ? (
            <div className="kanban-empty-board">
              <p className="small-meta">No pipeline stages available.</p>
            </div>
          ) : (
            stagesList.map((stage) => {
              const allCards = Array.isArray(stage?.cards) ? stage.cards : [];
              const cards = allCards.filter((card) => {
                if (!searchQuery.trim()) return true;
                const q = searchQuery.toLowerCase();
                return (
                  (card.candidate_name && card.candidate_name.toLowerCase().includes(q)) ||
                  (card.candidate_email && card.candidate_email.toLowerCase().includes(q)) ||
                  (card.job_title && card.job_title.toLowerCase().includes(q))
                );
              });
              const acceptsDrop = DRAGGABLE_STAGES.has(stage.id);
              const stageColor = STAGE_COLORS[stage.id] || "#881337";

              return (
                <div
                  className={`kanban-column${dropStage === stage.id ? " kanban-column-drop-target" : ""}`}
                  key={stage.id}
                  onDragOver={(event) => {
                    if (acceptsDrop && draggedCard && movingId === null) {
                      event.preventDefault();
                      setDropStage(stage.id);
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setDropStage(null);
                  }}
                  onDrop={(event) => handleDrop(event, stage.id)}
                >
                  <div className="kanban-column-header">
                    <div className="kanban-stage-title-wrap">
                      <span
                        className="kanban-stage-dot"
                        style={{ backgroundColor: stageColor }}
                        aria-hidden="true"
                      />
                      <strong>{stage.label}</strong>
                    </div>
                    <span className="kanban-count-pill">
                      {searchQuery.trim()
                        ? `${cards.length}/${stage.count ?? allCards.length}`
                        : (stage.count ?? allCards.length)}
                    </span>
                  </div>

                  <div className="kanban-cards-wrap">
                    {!cards.length ? (
                      <div className="kanban-empty-slot">
                        <span className="empty-slot-icon" aria-hidden="true">
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>
                        </span>
                        <span>{allCards.length ? "No matching candidates" : "No candidates"}</span>
                      </div>
                    ) : (
                      cards.map((card) => (
                        <div
                          className={`kanban-card${movingId === card.id ? " kanban-card-moving" : ""}`}
                          key={card.id}
                          draggable={movingId === null}
                          onDragStart={(event) => {
                            if (!DRAGGABLE_STAGES.has(stage.id)) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", String(card.id));
                            setDraggedCard({ id: card.id, status: card.status || stage.id });
                          }}
                          onDragEnd={() => {
                            setDraggedCard(null);
                            setDropStage(null);
                          }}
                          aria-busy={movingId === card.id}
                        >
                          <div className="kanban-card-top">
                            <div className="kanban-candidate-identity">
                              <span className="candidate-card-avatar" aria-hidden="true">
                                {(card.candidate_name || "C").slice(0, 1).toUpperCase()}
                              </span>
                              <strong className="card-name">{card.candidate_name}</strong>
                            </div>

                            {card.match_score != null && (
                              <span
                                className={`score-pill ${
                                  card.match_score >= 70
                                    ? "score-high"
                                    : card.match_score >= 45
                                    ? "score-mid"
                                    : "score-low"
                                }`}
                                title={`ATS Match: ${Number(card.match_score).toFixed(0)}%`}
                              >
                                {Number(card.match_score).toFixed(0)}%
                              </span>
                            )}
                          </div>

                          <div className="card-sub">{card.candidate_email}</div>

                          <div className="card-job-tag">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
                            </svg>
                            <span>{card.job_title}</span>
                          </div>

                          {card.applied_at && (
                            <div className="card-meta-date">
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                                <line x1="16" y1="2" x2="16" y2="6"></line>
                                <line x1="8" y1="2" x2="8" y2="6"></line>
                                <line x1="3" y1="10" x2="21" y2="10"></line>
                              </svg>
                              <span>Applied {new Date(card.applied_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                            </div>
                          )}

                          {card.interview_round && (
                            <div className="card-round-badge">Round {card.interview_round} Interview</div>
                          )}

                          {card.offer_status && (
                            <div className="card-offer-badge">Offer: {card.offer_status.toUpperCase()}</div>
                          )}

                          {movingId === card.id && (
                            <div className="card-moving-indicator small-meta" role="status">
                              <span className="moving-pulse-dot" aria-hidden="true" />
                              Updating status...
                            </div>
                          )}

                          <div className="kanban-card-footer">
                            <select
                              className="stage-select-compact"
                              value={stage.id}
                              disabled={movingId === card.id}
                              onChange={(e) => handleStageTransition(card.id, e.target.value)}
                              aria-label={`Move ${card.candidate_name} to stage`}
                            >
                              {stagesList.map((s) => (
                                <option key={s.id} value={s.id}>
                                  Move to: {s.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              className="button button-secondary button-small icon-btn pipeline-360-btn"
                              title="View Candidate 360"
                              onClick={() => onSelectCandidate?.(card.candidate_id)}
                            >
                              360°
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
