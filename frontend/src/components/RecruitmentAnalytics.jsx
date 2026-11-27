import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function RecruitmentAnalytics({ onFeedback }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  const fetchAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get("/api/analytics/overview");
      setData(res.data);
    } catch (err) {
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load recruitment analytics", true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExportCsv = async () => {
    try {
      const res = await api.get("/api/analytics/export-csv", { responseType: "blob" });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `skillsphere_recruitment_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      onFeedback?.("CSV Report downloaded successfully!");
    } catch {
      onFeedback?.("Failed to download CSV report", true);
    }
  };

  if (loading) {
    return (
      <section className="panel" id="recruiter-analytics">
        <p className="loading-message">Loading recruitment analytics...</p>
      </section>
    );
  }

  const funnel = data?.funnel || {};
  const metrics = data?.metrics || {};

  return (
    <section className="panel analytics-dashboard-panel" id="recruiter-analytics">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Data Intelligence</span>
          <h2>Recruitment Analytics & Funnel</h2>
          <p className="small-meta">Real-time metrics computed directly from candidate evaluations, assessments, and offer data.</p>
        </div>
        <button type="button" className="button button-small" onClick={handleExportCsv}>
          📥 Export CSV Report
        </button>
      </div>

      <div className="stats-grid">
        <div className="stat-card stat-card-1">
          <span className="stat-number">{data?.total_jobs ?? 0}</span>
          <span className="stat-label">Total Jobs ({data?.active_jobs ?? 0} active)</span>
        </div>
        <div className="stat-card stat-card-2">
          <span className="stat-number">{data?.total_applications ?? 0}</span>
          <span className="stat-label">Total Applications</span>
        </div>
        <div className="stat-card stat-card-3">
          <span className="stat-number">{metrics.avg_time_to_hire_days ?? 0}d</span>
          <span className="stat-label">Avg. Time-to-Hire</span>
        </div>
        <div className="stat-card stat-card-4">
          <span className="stat-number">{funnel.hired ?? 0}</span>
          <span className="stat-label">Candidates Joined</span>
        </div>
      </div>

      <div className="metrics-cards-row">
        <div className="metric-box">
          <div className="metric-rate">{metrics.assessment_pass_rate ?? 0}%</div>
          <div className="metric-title">Assessment Pass Rate</div>
          <small>Candidates meeting scoring threshold</small>
        </div>
        <div className="metric-box">
          <div className="metric-rate">{metrics.interview_pass_rate ?? 0}%</div>
          <div className="metric-title">Interview Pass Rate</div>
          <small>Recommendations to next round / hire</small>
        </div>
        <div className="metric-box">
          <div className="metric-rate">{metrics.offer_acceptance_rate ?? 0}%</div>
          <div className="metric-title">Offer Acceptance Rate</div>
          <small>Candidates accepting formal packages</small>
        </div>
      </div>

      <div className="funnel-container">
        <h3>Hiring Funnel Progression</h3>
        <div className="funnel-bars-wrap">
          {[
            ["Applied", funnel.applied ?? 0, "#4f46e5"],
            ["Shortlisted", funnel.shortlisted ?? 0, "#6366f1"],
            ["Assessed", funnel.assessed ?? 0, "#0d9488"],
            ["Interviewed", funnel.interviewed ?? 0, "#0284c7"],
            ["Selected", funnel.selected ?? 0, "#7c3aed"],
            ["Offered", funnel.offered ?? 0, "#d97706"],
            ["Joined", funnel.hired ?? 0, "#10b981"],
          ].map(([label, count, color]) => {
            const max = Math.max(funnel.applied || 1, 1);
            const pct = Math.max(10, Math.round((count / max) * 100));
            return (
              <div className="funnel-step-row" key={label}>
                <div className="funnel-label-col">
                  <strong>{label}</strong>
                  <span>{count} candidates</span>
                </div>
                <div className="funnel-bar-track">
                  <div
                    className="funnel-bar-fill"
                    style={{ width: `${pct}%`, background: color }}
                  >
                    <span>{pct}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {data?.jobs_breakdown?.length > 0 && (
        <div className="jobs-analytics-table-wrap">
          <h3>Applications Distribution by Posting</h3>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Job Title</th>
                <th>Posting Status</th>
                <th>Total Applicants</th>
              </tr>
            </thead>
            <tbody>
              {data.jobs_breakdown.map((j) => (
                <tr key={j.job_id}>
                  <td><strong>{j.title}</strong></td>
                  <td>
                    <span className={`table-status status-${j.status}`}>{j.status}</span>
                  </td>
                  <td><strong>{j.applicants_count}</strong> applicants</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
