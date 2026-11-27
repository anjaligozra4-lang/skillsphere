import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function RecruiterTasks({ onFeedback }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [taskDraft, setTaskDraft] = useState({
    title: "",
    description: "",
    category: "general",
    priority: "medium",
    due_date: "",
  });
  const [creating, setCreating] = useState(false);
  const onFeedbackRef = useRef(onFeedback);

  useEffect(() => {
    onFeedbackRef.current = onFeedback;
  }, [onFeedback]);

  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== "all") params.append("status", statusFilter);
      if (priorityFilter) params.append("priority", priorityFilter);

      const res = await api.get(`/api/tasks?${params.toString()}`);
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.items) ? res.data.items : [];
      setTasks(list);
    } catch (err) {
      setTasks([]);
      onFeedbackRef.current?.(err?.response?.data?.detail || "Failed to load tasks", true);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleToggleTaskStatus = async (task) => {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    try {
      await api.patch(`/api/tasks/${task.id}`, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
      );
      onFeedback?.(`Task marked as ${nextStatus}`);
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to update task", true);
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    try {
      setCreating(true);
      await api.post("/api/tasks", {
        title: taskDraft.title,
        description: taskDraft.description,
        category: taskDraft.category,
        priority: taskDraft.priority,
        due_date: taskDraft.due_date ? new Date(taskDraft.due_date).toISOString() : null,
      });
      onFeedback?.("New task created!");
      setIsModalOpen(false);
      setTaskDraft({ title: "", description: "", category: "general", priority: "medium", due_date: "" });
      fetchTasks();
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to create task", true);
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm("Are you sure you want to delete this task?")) return;
    try {
      await api.delete(`/api/tasks/${taskId}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      onFeedback?.("Task deleted.");
    } catch (err) {
      onFeedback?.(err?.response?.data?.detail || "Failed to delete task", true);
    }
  };

  return (
    <section className="panel recruiter-tasks-panel" id="recruiter-tasks">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Recruiter Operations</span>
          <h2>Task Management</h2>
          <p className="small-meta">Track resume reviews, interview follow-ups, offer tracking, and onboarding tasks.</p>
        </div>
        <button type="button" className="button button-small" onClick={() => setIsModalOpen(true)}>
          + New Task
        </button>
      </div>

      <div className="tasks-filters-bar">
        <div className="filter-pills-group">
          {["pending", "completed", "all"].map((st) => (
            <button
              type="button"
              key={st}
              className={`filter-pill-btn ${statusFilter === st ? "active" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="priority-filter-select"
        >
          <option value="">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {loading ? (
        <p className="loading-message">Loading tasks...</p>
      ) : !tasks.length ? (
        <div className="studio-empty-state">
          <div className="empty-icon">✅</div>
          <h4>No Tasks Found</h4>
          <p>You have no pending tasks matching these filters.</p>
        </div>
      ) : (
        <div className="tasks-list">
          {(Array.isArray(tasks) ? tasks : []).map((task) => (
            <div className={`task-card status-${task.status}`} key={task.id}>
              <div className="task-checkbox-col">
                <input
                  type="checkbox"
                  checked={task.status === "completed"}
                  onChange={() => handleToggleTaskStatus(task)}
                  aria-label={`Mark ${task.title} completed`}
                />
              </div>

              <div className="task-info-col">
                <div className="task-title-line">
                  <span className={`task-title ${task.status === "completed" ? "strike" : ""}`}>
                    {task.title}
                  </span>
                  <span className={`priority-pill pill-${task.priority}`}>{task.priority.toUpperCase()}</span>
                  <span className="category-pill">{task.category.replace("_", " ")}</span>
                </div>

                {task.description && <p className="task-desc">{task.description}</p>}

                <div className="task-meta-line">
                  {task.due_date && (
                    <span>📅 Due: {new Date(task.due_date).toLocaleDateString()}</span>
                  )}
                  {task.candidate_name && <span>👤 Candidate: {task.candidate_name}</span>}
                  {task.job_title && <span>💼 Role: {task.job_title}</span>}
                </div>
              </div>

              <div className="task-actions-col">
                <button
                  type="button"
                  className="icon-delete-btn"
                  onClick={() => handleDeleteTask(task.id)}
                  title="Delete task"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create Recruiter Action Task</h3>
              <button type="button" className="close-btn" onClick={() => setIsModalOpen(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateTask}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Task Title</label>
                  <input
                    required
                    placeholder="e.g. Follow up on candidate offer response"
                    value={taskDraft.title}
                    onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                  />
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label>Category</label>
                    <select
                      value={taskDraft.category}
                      onChange={(e) => setTaskDraft({ ...taskDraft, category: e.target.value })}
                    >
                      <option value="general">General</option>
                      <option value="resume_review">Resume Review</option>
                      <option value="assessment_eval">Assessment Evaluation</option>
                      <option value="interview_schedule">Interview Scheduling</option>
                      <option value="feedback_submission">Scorecard Feedback</option>
                      <option value="offer_review">Offer Review</option>
                      <option value="document_verify">Document Verification</option>
                      <option value="joining_confirm">Joining Confirmation</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Priority</label>
                    <select
                      value={taskDraft.priority}
                      onChange={(e) => setTaskDraft({ ...taskDraft, priority: e.target.value })}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Due Date</label>
                  <input
                    type="date"
                    value={taskDraft.due_date}
                    onChange={(e) => setTaskDraft({ ...taskDraft, due_date: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Description / Context</label>
                  <textarea
                    rows={3}
                    placeholder="Provide additional details or links..."
                    value={taskDraft.description}
                    onChange={(e) => setTaskDraft({ ...taskDraft, description: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="button button-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="button" disabled={creating}>
                  {creating ? "Creating..." : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
