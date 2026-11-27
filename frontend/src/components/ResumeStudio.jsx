import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";
import CandidateResumeSync, { studioValues } from "./CandidateResumeSync";

const DEFAULT_TEMPLATES = [
  {
    id: "modern",
    name: "Modern Minimal",
    description: "Clean layout with subtle indigo headings and high ATS readability.",
    accent_color: "#4f46e5",
  },
  {
    id: "minimal",
    name: "Minimalist Classic",
    description: "Timeless slate styling, clean dividers, and balanced white space.",
    accent_color: "#1e293b",
  },
  {
    id: "professional",
    name: "Corporate Executive",
    description: "Deep navy styling with structured leadership summaries and key competencies.",
    accent_color: "#1e3a8a",
  },
  {
    id: "technical",
    name: "Tech Specialist",
    description: "Emphasizes technical stack, project contributions, and systems links.",
    accent_color: "#0d9488",
  },
  {
    id: "executive",
    name: "Senior Executive",
    description: "Designed for management with prominent metrics, milestones, and strategic results.",
    accent_color: "#7c3aed",
  },
];

const createEmptyResumeDraft = () => ({
  id: null,
  title: "My Professional Resume",
  selected_template: "modern",
  content: {
    personal_info: {
      full_name: "",
      email: "",
      phone: "",
      location: "",
      headline: "",
    },
    summary: "",
    skills: [],
    experience: [
      {
        company: "",
        title: "",
        start_date: "",
        end_date: "",
        description: "",
      },
    ],
    education: [
      {
        institution: "",
        degree: "",
        year: "",
        details: "",
      },
    ],
    projects: [
      {
        name: "",
        description: "",
        technologies: [],
      },
    ],
    certifications: [],
    achievements: [],
  },
  suggestions: [],
  current_version: 1,
});

export default function ResumeStudio({ onFeedback, allowProfileSync = false, lastProfileSyncedAt, onProfileSynced }) {
  const [documents, setDocuments] = useState([]);
  const [templates, setTemplates] = useState(DEFAULT_TEMPLATES);
  const [loading, setLoading] = useState(true);
  const [activeDoc, setActiveDoc] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [activeTab, setActiveTab] = useState("content"); // 'content', 'preview', 'template', 'ai'
  const [generatingAi, setGeneratingAi] = useState(false);
  const [toast, setToast] = useState(null); // { message, type: 'success' | 'error' }

  const showToast = (message, isError = false) => {
    setToast({ message, type: isError ? "error" : "success" });
    onFeedback?.(message, isError);
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  });

  const fetchDocumentsAndTemplates = useCallback(async () => {
    try {
      setLoading(true);
      const [docsRes, tmplRes] = await Promise.all([
        api.get("/api/resume-studio/documents").catch(() => ({ data: [] })),
        api.get("/api/resume-studio/templates").catch(() => ({ data: DEFAULT_TEMPLATES })),
      ]);
      const docList = Array.isArray(docsRes?.data) ? docsRes.data : Array.isArray(docsRes?.data?.items) ? docsRes.data.items : [];
      const tmplList = Array.isArray(tmplRes?.data) && tmplRes.data.length > 0 ? tmplRes.data : DEFAULT_TEMPLATES;
      setDocuments(docList);
      setTemplates(tmplList);
    } catch (err) {
      setDocuments([]);
      setTemplates(DEFAULT_TEMPLATES);
      showToastRef.current?.(err?.response?.data?.detail || "Failed to load Resume Studio documents", true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocumentsAndTemplates();
  }, [fetchDocumentsAndTemplates]);

  const openDocument = async (id) => {
    try {
      setLoading(true);
      const res = await api.get(`/api/resume-studio/documents/${id}`);
      const doc = res.data;
      if (!doc.content) doc.content = {};
      if (!doc.content.personal_info) doc.content.personal_info = {};
      if (!Array.isArray(doc.content.skills)) doc.content.skills = [];
      if (!Array.isArray(doc.content.experience)) doc.content.experience = [];
      if (!Array.isArray(doc.content.education)) doc.content.education = [];
      if (!Array.isArray(doc.content.projects)) doc.content.projects = [];
      if (!Array.isArray(doc.content.certifications)) doc.content.certifications = [];
      if (!Array.isArray(doc.content.achievements)) doc.content.achievements = [];
      setActiveDoc(doc);
      setActiveTab("content");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to open resume document", true);
    } finally {
      setLoading(false);
    }
  };

  const handleStartCreateFromScratch = () => {
    setActiveDoc(createEmptyResumeDraft());
    setActiveTab("content");
    setToast(null);
  };

  const handleCancelEditor = () => {
    setActiveDoc(null);
    setActiveTab("content");
  };

  const saveDocument = async () => {
    if (!activeDoc) return;
    if (!activeDoc.title || !activeDoc.title.trim()) {
      showToast("Please provide a resume document title.", true);
      return;
    }

    try {
      setSaving(true);
      let savedDoc;
      if (activeDoc.id) {
        // Update existing resume
        const res = await api.put(`/api/resume-studio/documents/${activeDoc.id}`, {
          title: activeDoc.title.trim(),
          selected_template: activeDoc.selected_template || "modern",
          content: activeDoc.content || {},
        });
        savedDoc = res.data;
        showToast("Resume updated successfully!");
      } else {
        // Create new resume in database
        const res = await api.post("/api/resume-studio/documents", {
          title: activeDoc.title.trim(),
          selected_template: activeDoc.selected_template || "modern",
          content: activeDoc.content || {},
        });
        savedDoc = res.data;
        showToast("Resume created and saved successfully!");
      }

      if (savedDoc) {
        setActiveDoc((prev) => ({
          ...prev,
          ...savedDoc,
          id: savedDoc.id,
          content: savedDoc.content || activeDoc.content,
        }));
      }
      await fetchDocumentsAndTemplates();
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to save resume", true);
    } finally {
      setSaving(false);
    }
  };

  const deleteDocument = async (id) => {
    if (!window.confirm("Are you sure you want to delete this resume document?")) return;
    try {
      await api.delete(`/api/resume-studio/documents/${id}`);
      if (activeDoc?.id === id) setActiveDoc(null);
      await fetchDocumentsAndTemplates();
      showToast("Resume document deleted.");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to delete resume", true);
    }
  };

  const generateAiSuggestions = async () => {
    if (!activeDoc?.id) {
      showToast("Please save your resume first before generating AI suggestions.", true);
      return;
    }
    try {
      setGeneratingAi(true);
      await api.post(`/api/resume-studio/documents/${activeDoc.id}/suggestions/generate`);
      const refreshed = await api.get(`/api/resume-studio/documents/${activeDoc.id}`);
      setActiveDoc(refreshed.data);
      setActiveTab("ai");
      showToast("AI improvement suggestions generated!");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to generate suggestions", true);
    } finally {
      setGeneratingAi(false);
    }
  };

  const acceptSuggestion = async (sugId) => {
    try {
      await api.post(`/api/resume-studio/suggestions/${sugId}/accept`);
      const refreshed = await api.get(`/api/resume-studio/documents/${activeDoc.id}`);
      setActiveDoc(refreshed.data);
      showToast("Suggestion accepted and applied to resume content!");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to accept suggestion", true);
    }
  };

  const rejectSuggestion = async (sugId) => {
    try {
      await api.post(`/api/resume-studio/suggestions/${sugId}/reject`);
      const refreshed = await api.get(`/api/resume-studio/documents/${activeDoc.id}`);
      setActiveDoc(refreshed.data);
      showToast("Suggestion rejected.");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to reject suggestion", true);
    }
  };

  const updateContentField = (section, field, value) => {
    setActiveDoc((prev) => {
      const updatedContent = { ...(prev?.content || {}) };
      if (section === "personal_info") {
        updatedContent.personal_info = {
          ...(updatedContent.personal_info || {}),
          [field]: value,
        };
      } else {
        updatedContent[section] = value;
      }
      return { ...prev, content: updatedContent };
    });
  };

  // Repeatable Experience Handlers
  const handleAddExperience = () => {
    const list = [...(activeDoc?.content?.experience || [])];
    list.push({ company: "", title: "", start_date: "", end_date: "", description: "" });
    updateContentField("experience", null, list);
  };

  const handleUpdateExperience = (idx, field, val) => {
    const list = [...(activeDoc?.content?.experience || [])];
    list[idx] = { ...list[idx], [field]: val };
    updateContentField("experience", null, list);
  };

  const handleRemoveExperience = (idx) => {
    const list = (activeDoc?.content?.experience || []).filter((_, i) => i !== idx);
    updateContentField("experience", null, list);
  };

  // Repeatable Education Handlers
  const handleAddEducation = () => {
    const list = [...(activeDoc?.content?.education || [])];
    list.push({ institution: "", degree: "", year: "", details: "" });
    updateContentField("education", null, list);
  };

  const handleUpdateEducation = (idx, field, val) => {
    const list = [...(activeDoc?.content?.education || [])];
    list[idx] = { ...list[idx], [field]: val };
    updateContentField("education", null, list);
  };

  const handleRemoveEducation = (idx) => {
    const list = (activeDoc?.content?.education || []).filter((_, i) => i !== idx);
    updateContentField("education", null, list);
  };

  // Repeatable Projects Handlers
  const handleAddProject = () => {
    const list = [...(activeDoc?.content?.projects || [])];
    list.push({ name: "", description: "", technologies: [] });
    updateContentField("projects", null, list);
  };

  const handleUpdateProject = (idx, field, val) => {
    const list = [...(activeDoc?.content?.projects || [])];
    list[idx] = { ...list[idx], [field]: val };
    updateContentField("projects", null, list);
  };

  const handleRemoveProject = (idx) => {
    const list = (activeDoc?.content?.projects || []).filter((_, i) => i !== idx);
    updateContentField("projects", null, list);
  };

  // Repeatable Certifications Handlers
  const handleAddCertification = () => {
    const list = [...(activeDoc?.content?.certifications || [])];
    list.push("");
    updateContentField("certifications", null, list);
  };

  const handleUpdateCertification = (idx, val) => {
    const list = [...(activeDoc?.content?.certifications || [])];
    list[idx] = val;
    updateContentField("certifications", null, list);
  };

  const handleRemoveCertification = (idx) => {
    const list = (activeDoc?.content?.certifications || []).filter((_, i) => i !== idx);
    updateContentField("certifications", null, list);
  };

  // Repeatable Achievements Handlers
  const handleAddAchievement = () => {
    const list = [...(activeDoc?.content?.achievements || [])];
    list.push("");
    updateContentField("achievements", null, list);
  };

  const handleUpdateAchievement = (idx, val) => {
    const list = [...(activeDoc?.content?.achievements || [])];
    list[idx] = val;
    updateContentField("achievements", null, list);
  };

  const handleRemoveAchievement = (idx) => {
    const list = (activeDoc?.content?.achievements || []).filter((_, i) => i !== idx);
    updateContentField("achievements", null, list);
  };

  const handleExportPdf = async () => {
    if (!activeDoc?.id) {
      showToast("Please save your resume first before printing or exporting.", true);
      return;
    }
    try {
      setExportingPdf(true);
      const res = await api.get(`/api/resume-studio/documents/${activeDoc.id}/export-pdf`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      const safeTitle = (activeDoc.title || "Resume").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
      link.download = `${safeTitle}.pdf`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
      showToast("Resume PDF exported successfully!");
    } catch (err) {
      let errorMsg = "Failed to export PDF";
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          errorMsg = parsed.detail || errorMsg;
        } catch {
          // ignore parsing error
        }
      } else if (err?.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      } else if (err?.message) {
        errorMsg = err.message;
      }
      showToast(errorMsg, true);
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintHtml = async () => {
    if (!activeDoc?.id) {
      showToast("Please save your resume first before printing.", true);
      return;
    }
    try {
      const res = await api.get(`/api/resume-studio/documents/${activeDoc.id}/export-html`);
      const printWindow = window.open("", "_blank");
      if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(res.data);
        printWindow.document.close();
      }
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to load printable resume", true);
    }
  };

  // =========================================================================
  // VIEW 1: Document Library (When no active document / editor open)
  // =========================================================================
  if (!activeDoc) {
    return (
      <section className="panel resume-studio-container" id="candidate-resume-studio" data-testid="resume-studio-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Smart Career Tools</span>
            <h2>AI Resume Studio</h2>
            <p className="section-subtext">Build, edit, and optimize ATS-friendly resumes with intelligent career enhancement suggestions.</p>
          </div>
          <button
            type="button"
            className="button"
            onClick={handleStartCreateFromScratch}
            data-testid="create-resume-from-scratch-btn"
          >
            + Create Resume from Scratch
          </button>
        </div>

        {toast && (
          <div className={`status-banner ${toast.type === "error" ? "error" : "success"}`} style={{ marginBottom: "16px" }}>
            {toast.message}
          </div>
        )}

        {loading ? (
          <p className="loading-message">Loading Resume Studio...</p>
        ) : documents.length > 0 ? (
          <div className="studio-documents-grid" data-testid="studio-documents-grid">
            {(Array.isArray(documents) ? documents : []).map((doc) => (
              <div className="studio-doc-card" key={doc.id} data-testid={`studio-doc-${doc.id}`}>
                <div className="doc-card-badge">Template: {doc.selected_template || "modern"}</div>
                <h3 className="doc-card-title">{doc.title}</h3>
                <p className="small-meta">Version {doc.current_version || 1} · Updated {new Date(doc.updated_at || Date.now()).toLocaleDateString()}</p>
                <div className="doc-card-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => openDocument(doc.id)}
                    data-testid={`open-doc-btn-${doc.id}`}
                  >
                    Open Studio Editor
                  </button>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => deleteDocument(doc.id)}
                    data-testid={`delete-doc-btn-${doc.id}`}
                  >
                    Delete
                  </button>
                </div>
                {allowProfileSync && doc.id && (
                  <div style={{ marginTop: "10px", borderTop: "1px solid var(--border, #e2e8f0)", paddingTop: "8px" }}>
                    <CandidateResumeSync
                      sourceType="studio"
                      sourceId={doc.id}
                      extractedValues={studioValues(doc.content)}
                      lastSyncedAt={lastProfileSyncedAt}
                      onFeedback={onFeedback}
                      onSynced={onProfileSynced}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="studio-empty-state" data-testid="studio-empty-state">
            <div className="empty-icon">📄</div>
            <h3>No Resumes Created in Studio Yet</h3>
            <p>You can create a tailored resume using our executive templates or optimize your existing profile.</p>
            <button
              type="button"
              className="button"
              onClick={handleStartCreateFromScratch}
              data-testid="create-first-resume-btn"
            >
              + Create Resume from Scratch
            </button>
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // VIEW 2: Active Resume Editor (Modal / Full Editor Workspace)
  // =========================================================================
  const content = activeDoc.content || {};
  const personal = content.personal_info || {};
  const experienceList = Array.isArray(content.experience) ? content.experience : [];
  const educationList = Array.isArray(content.education) ? content.education : [];
  const projectList = Array.isArray(content.projects) ? content.projects : [];
  const skillList = Array.isArray(content.skills) ? content.skills : [];
  const certificationList = Array.isArray(content.certifications) ? content.certifications : [];
  const achievementList = Array.isArray(content.achievements) ? content.achievements : [];
  const pendingSuggestions = (activeDoc.suggestions || []).filter((s) => s.status === "pending");

  const selectedTemplate = templates.find((t) => t.id === activeDoc.selected_template) || templates[0] || DEFAULT_TEMPLATES[0];

  return (
    <section className="panel resume-studio-editor-panel" id="candidate-resume-studio-editor" data-testid="resume-studio-editor">
      {/* Top Header Bar */}
      <div className="studio-editor-header">
        <div style={{ flex: "1 1 300px" }}>
          <button type="button" className="text-back-btn" onClick={handleCancelEditor} data-testid="back-to-documents-btn">
            ← Back to Documents
          </button>
          <input
            className="doc-title-input"
            value={activeDoc.title || ""}
            onChange={(e) => setActiveDoc({ ...activeDoc, title: e.target.value })}
            placeholder="Resume Document Title"
            aria-label="Resume Document Title"
            data-testid="resume-title-input"
          />
        </div>

        <div className="card-actions" style={{ alignItems: "center" }}>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={handleCancelEditor}
            data-testid="cancel-resume-btn"
          >
            Cancel
          </button>
          <button
            type="button"
            className={`button button-small ${activeTab === "preview" ? "button-primary" : "button-secondary"}`}
            onClick={() => setActiveTab(activeTab === "preview" ? "content" : "preview")}
            data-testid="preview-resume-toggle-btn"
          >
            {activeTab === "preview" ? "Edit Resume" : "Preview Resume"}
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={generateAiSuggestions}
            disabled={generatingAi || !activeDoc.id}
            title={!activeDoc.id ? "Save resume first to generate suggestions" : ""}
            data-testid="ai-suggestions-btn"
          >
            {generatingAi ? "Analyzing..." : "✨ AI Suggestions"}
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={handleExportPdf}
            disabled={exportingPdf || !activeDoc.id}
            data-testid="export-pdf-btn"
          >
            {exportingPdf ? "Exporting..." : "🖨️ Export PDF"}
          </button>
          <button
            type="button"
            className="button button-small"
            onClick={saveDocument}
            disabled={saving || !activeDoc.title?.trim()}
            data-testid="save-resume-btn"
          >
            {saving ? "Saving..." : activeDoc.id ? "Save Changes" : "Save Resume"}
          </button>
        </div>
      </div>

      {allowProfileSync && activeDoc.id && (
        <CandidateResumeSync
          sourceType="studio"
          sourceId={activeDoc.id}
          extractedValues={studioValues(content)}
          lastSyncedAt={lastProfileSyncedAt}
          onFeedback={onFeedback}
          onSynced={onProfileSynced}
        />
      )}

      {toast && (
        <div
          className={`status-banner ${toast.type === "error" ? "error" : "success"}`}
          style={{ marginBottom: "16px" }}
          data-testid="studio-feedback-banner"
        >
          {toast.message}
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="studio-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "content"}
          className={`tab-btn ${activeTab === "content" ? "active" : ""}`}
          onClick={() => setActiveTab("content")}
          data-testid="tab-content-btn"
        >
          Resume Sections
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "preview"}
          className={`tab-btn ${activeTab === "preview" ? "active" : ""}`}
          onClick={() => setActiveTab("preview")}
          data-testid="tab-preview-btn"
        >
          Preview Resume
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "template"}
          className={`tab-btn ${activeTab === "template" ? "active" : ""}`}
          onClick={() => setActiveTab("template")}
          data-testid="tab-template-btn"
        >
          Template & Design ({selectedTemplate.name})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ai"}
          className={`tab-btn ${activeTab === "ai" ? "active" : ""}`}
          onClick={() => setActiveTab("ai")}
          data-testid="tab-ai-btn"
        >
          AI Suggestions ({pendingSuggestions.length})
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: FORM SECTIONS */}
      {/* =================================================================== */}
      {activeTab === "content" && (
        <div className="studio-editor-form" data-testid="studio-editor-form">
          {/* Quick Template Picker Bar */}
          <div className="editor-subpanel" style={{ background: "var(--surface-alt)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <strong style={{ fontSize: "14px" }}>Selected Template: </strong>
              <span style={{ color: selectedTemplate.accent_color, fontWeight: 700 }}>{selectedTemplate.name}</span>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {templates.map((tmpl) => (
                <button
                  key={tmpl.id}
                  type="button"
                  className={`pill-action-btn ${activeDoc.selected_template === tmpl.id ? "active" : ""}`}
                  style={activeDoc.selected_template === tmpl.id ? { borderColor: tmpl.accent_color, background: "white", color: tmpl.accent_color } : {}}
                  onClick={() => setActiveDoc({ ...activeDoc, selected_template: tmpl.id })}
                >
                  {tmpl.name}
                </button>
              ))}
            </div>
          </div>

          {/* Section 1: Personal Information */}
          <div className="editor-subpanel" data-testid="section-personal-info">
            <h3>1. Personal & Contact Information</h3>
            <div className="form-grid-2">
              <input
                placeholder="Full Name *"
                aria-label="Full Name"
                value={personal.full_name || ""}
                onChange={(e) => updateContentField("personal_info", "full_name", e.target.value)}
                data-testid="input-full-name"
              />
              <input
                placeholder="Professional Headline (e.g. Senior Full-Stack Engineer)"
                aria-label="Professional Headline"
                value={personal.headline || ""}
                onChange={(e) => updateContentField("personal_info", "headline", e.target.value)}
                data-testid="input-headline"
              />
              <input
                placeholder="Email Address *"
                type="email"
                aria-label="Email Address"
                value={personal.email || ""}
                onChange={(e) => updateContentField("personal_info", "email", e.target.value)}
                data-testid="input-email"
              />
              <input
                placeholder="Phone Number"
                aria-label="Phone Number"
                value={personal.phone || ""}
                onChange={(e) => updateContentField("personal_info", "phone", e.target.value)}
                data-testid="input-phone"
              />
              <input
                className="full-width"
                placeholder="Location (City, State / Remote)"
                aria-label="Location"
                value={personal.location || ""}
                onChange={(e) => updateContentField("personal_info", "location", e.target.value)}
                data-testid="input-location"
              />
            </div>
          </div>

          {/* Section 2: Professional Summary */}
          <div className="editor-subpanel" data-testid="section-summary">
            <div className="subpanel-title-row">
              <h3>2. Professional Summary</h3>
              {activeDoc.id && (
                <button
                  type="button"
                  className="pill-action-btn"
                  onClick={generateAiSuggestions}
                  disabled={generatingAi}
                >
                  Improve with AI
                </button>
              )}
            </div>
            <textarea
              className="full-width"
              rows={4}
              placeholder="Concise overview of your professional career, key strengths, domain specializations, and leadership accomplishments."
              aria-label="Professional Summary"
              value={content.summary || ""}
              onChange={(e) => updateContentField("summary", null, e.target.value)}
              data-testid="input-summary"
            />
          </div>

          {/* Section 3: Work Experience */}
          <div className="editor-subpanel" data-testid="section-experience">
            <div className="subpanel-title-row">
              <h3>3. Work Experience</h3>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleAddExperience}
                data-testid="add-experience-btn"
              >
                + Add Experience
              </button>
            </div>

            {experienceList.length === 0 ? (
              <p className="small-meta" style={{ fontStyle: "italic", marginBottom: "12px" }}>
                No experience entries added yet. Click "+ Add Experience" to insert your work history.
              </p>
            ) : (
              experienceList.map((exp, idx) => (
                <div className="item-card-row" key={idx} data-testid={`experience-row-${idx}`}>
                  <div className="form-grid-2">
                    <input
                      placeholder="Company Name *"
                      aria-label={`Company Name ${idx + 1}`}
                      value={exp.company || ""}
                      onChange={(e) => handleUpdateExperience(idx, "company", e.target.value)}
                      data-testid={`exp-company-${idx}`}
                    />
                    <input
                      placeholder="Job Title *"
                      aria-label={`Job Title ${idx + 1}`}
                      value={exp.title || ""}
                      onChange={(e) => handleUpdateExperience(idx, "title", e.target.value)}
                      data-testid={`exp-title-${idx}`}
                    />
                    <input
                      placeholder="Start Date (e.g. 2021 / Jan 2021)"
                      aria-label={`Start Date ${idx + 1}`}
                      value={exp.start_date || ""}
                      onChange={(e) => handleUpdateExperience(idx, "start_date", e.target.value)}
                      data-testid={`exp-start-${idx}`}
                    />
                    <input
                      placeholder="End Date (e.g. Present / Dec 2023)"
                      aria-label={`End Date ${idx + 1}`}
                      value={exp.end_date || ""}
                      onChange={(e) => handleUpdateExperience(idx, "end_date", e.target.value)}
                      data-testid={`exp-end-${idx}`}
                    />
                  </div>
                  <textarea
                    className="full-width"
                    rows={3}
                    style={{ marginTop: "10px" }}
                    placeholder="Key responsibilities, quantifiable achievements, and tools utilized."
                    aria-label={`Experience Description ${idx + 1}`}
                    value={exp.description || ""}
                    onChange={(e) => handleUpdateExperience(idx, "description", e.target.value)}
                    data-testid={`exp-desc-${idx}`}
                  />
                  <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="button button-danger button-small"
                      onClick={() => handleRemoveExperience(idx)}
                      data-testid={`remove-experience-btn-${idx}`}
                    >
                      Remove Experience
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Section 4: Education */}
          <div className="editor-subpanel" data-testid="section-education">
            <div className="subpanel-title-row">
              <h3>4. Education</h3>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleAddEducation}
                data-testid="add-education-btn"
              >
                + Add Education
              </button>
            </div>

            {educationList.length === 0 ? (
              <p className="small-meta" style={{ fontStyle: "italic", marginBottom: "12px" }}>
                No education records added yet. Click "+ Add Education" to add your degrees.
              </p>
            ) : (
              educationList.map((edu, idx) => (
                <div className="item-card-row" key={idx} data-testid={`education-row-${idx}`}>
                  <div className="form-grid-2">
                    <input
                      placeholder="Institution / University *"
                      aria-label={`Institution ${idx + 1}`}
                      value={edu.institution || ""}
                      onChange={(e) => handleUpdateEducation(idx, "institution", e.target.value)}
                      data-testid={`edu-institution-${idx}`}
                    />
                    <input
                      placeholder="Degree / Field of Study *"
                      aria-label={`Degree ${idx + 1}`}
                      value={edu.degree || ""}
                      onChange={(e) => handleUpdateEducation(idx, "degree", e.target.value)}
                      data-testid={`edu-degree-${idx}`}
                    />
                    <input
                      placeholder="Graduation Year (e.g. 2022)"
                      aria-label={`Graduation Year ${idx + 1}`}
                      value={edu.year || ""}
                      onChange={(e) => handleUpdateEducation(idx, "year", e.target.value)}
                      data-testid={`edu-year-${idx}`}
                    />
                    <input
                      placeholder="GPA / Honors / Activities"
                      aria-label={`Education Details ${idx + 1}`}
                      value={edu.details || ""}
                      onChange={(e) => handleUpdateEducation(idx, "details", e.target.value)}
                      data-testid={`edu-details-${idx}`}
                    />
                  </div>
                  <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="button button-danger button-small"
                      onClick={() => handleRemoveEducation(idx)}
                      data-testid={`remove-education-btn-${idx}`}
                    >
                      Remove Education
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Section 5: Technical Skills */}
          <div className="editor-subpanel" data-testid="section-skills">
            <h3>5. Technical & Core Skills</h3>
            <p className="small-meta" style={{ marginBottom: "8px" }}>
              Enter your core technical skills, frameworks, and proficiencies (comma separated).
            </p>
            <input
              className="full-width"
              placeholder="e.g. React, Node.js, Python, PostgreSQL, AWS, Docker, CI/CD, TypeScript"
              aria-label="Technical Skills"
              value={skillList.join(", ")}
              onChange={(e) =>
                updateContentField(
                  "skills",
                  null,
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              data-testid="input-skills"
            />
            {skillList.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                {skillList.map((skill, sIdx) => (
                  <span
                    key={sIdx}
                    className="doc-card-badge"
                    style={{ background: "rgba(79, 70, 229, 0.1)", color: "#4f46e5", border: "1px solid rgba(79, 70, 229, 0.2)" }}
                  >
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Section 6: Projects */}
          <div className="editor-subpanel" data-testid="section-projects">
            <div className="subpanel-title-row">
              <h3>6. Featured Projects</h3>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleAddProject}
                data-testid="add-project-btn"
              >
                + Add Project
              </button>
            </div>

            {projectList.length === 0 ? (
              <p className="small-meta" style={{ fontStyle: "italic", marginBottom: "12px" }}>
                No projects added yet. Click "+ Add Project" to highlight your portfolio or applications.
              </p>
            ) : (
              projectList.map((proj, idx) => (
                <div className="item-card-row" key={idx} data-testid={`project-row-${idx}`}>
                  <div className="form-grid-2">
                    <input
                      placeholder="Project Name *"
                      aria-label={`Project Name ${idx + 1}`}
                      value={proj.name || ""}
                      onChange={(e) => handleUpdateProject(idx, "name", e.target.value)}
                      data-testid={`proj-name-${idx}`}
                    />
                    <input
                      placeholder="Technologies (comma separated e.g. React, FastAPI, Docker)"
                      aria-label={`Project Technologies ${idx + 1}`}
                      value={Array.isArray(proj.technologies) ? proj.technologies.join(", ") : proj.technologies || ""}
                      onChange={(e) =>
                        handleUpdateProject(
                          idx,
                          "technologies",
                          e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
                        )
                      }
                      data-testid={`proj-tech-${idx}`}
                    />
                  </div>
                  <textarea
                    className="full-width"
                    rows={3}
                    style={{ marginTop: "10px" }}
                    placeholder="Project description, architecture decisions, and business impact."
                    aria-label={`Project Description ${idx + 1}`}
                    value={proj.description || ""}
                    onChange={(e) => handleUpdateProject(idx, "description", e.target.value)}
                    data-testid={`proj-desc-${idx}`}
                  />
                  <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="button button-danger button-small"
                      onClick={() => handleRemoveProject(idx)}
                      data-testid={`remove-project-btn-${idx}`}
                    >
                      Remove Project
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Section 7: Certifications */}
          <div className="editor-subpanel" data-testid="section-certifications">
            <div className="subpanel-title-row">
              <h3>7. Certifications & Licenses</h3>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleAddCertification}
                data-testid="add-certification-btn"
              >
                + Add Certification
              </button>
            </div>
            {certificationList.length === 0 ? (
              <p className="small-meta" style={{ fontStyle: "italic", marginBottom: "12px" }}>
                No certifications added yet. Click "+ Add Certification" to record professional credentials.
              </p>
            ) : (
              certificationList.map((cert, idx) => (
                <div key={idx} style={{ display: "flex", gap: "10px", marginBottom: "8px" }}>
                  <input
                    style={{ flex: 1 }}
                    placeholder="e.g. AWS Certified Solutions Architect, PMP, CKAD"
                    aria-label={`Certification ${idx + 1}`}
                    value={cert || ""}
                    onChange={(e) => handleUpdateCertification(idx, e.target.value)}
                    data-testid={`cert-input-${idx}`}
                  />
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => handleRemoveCertification(idx)}
                    data-testid={`remove-cert-btn-${idx}`}
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Section 8: Achievements */}
          <div className="editor-subpanel" data-testid="section-achievements">
            <div className="subpanel-title-row">
              <h3>8. Key Honors & Achievements</h3>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleAddAchievement}
                data-testid="add-achievement-btn"
              >
                + Add Achievement
              </button>
            </div>
            {achievementList.length === 0 ? (
              <p className="small-meta" style={{ fontStyle: "italic", marginBottom: "12px" }}>
                No honors or awards recorded yet. Click "+ Add Achievement" to showcase recognitions.
              </p>
            ) : (
              achievementList.map((ach, idx) => (
                <div key={idx} style={{ display: "flex", gap: "10px", marginBottom: "8px" }}>
                  <input
                    style={{ flex: 1 }}
                    placeholder="e.g. Hackathon Winner 2024, Published 2 Research Papers in IEEE"
                    aria-label={`Achievement ${idx + 1}`}
                    value={ach || ""}
                    onChange={(e) => handleUpdateAchievement(idx, e.target.value)}
                    data-testid={`ach-input-${idx}`}
                  />
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => handleRemoveAchievement(idx)}
                    data-testid={`remove-ach-btn-${idx}`}
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Bottom Action Footer */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
            <button type="button" className="button button-secondary" onClick={handleCancelEditor} data-testid="bottom-cancel-btn">
              Cancel
            </button>
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setActiveTab("preview")}
                data-testid="bottom-preview-btn"
              >
                Preview Resume
              </button>
              <button
                type="button"
                className="button"
                onClick={saveDocument}
                disabled={saving || !activeDoc.title?.trim()}
                data-testid="bottom-save-btn"
              >
                {saving ? "Saving..." : activeDoc.id ? "Save Changes" : "Save Resume"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: LIVE RESUME PREVIEW */}
      {/* =================================================================== */}
      {activeTab === "preview" && (
        <div className="studio-preview-container" data-testid="studio-preview-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
            <div>
              <h3>Resume Preview ({selectedTemplate.name})</h3>
              <p className="small-meta">This is a live formatted render of your resume according to the selected styling.</p>
            </div>
            <div style={{ display: "flex", gap: "10px" }}>
              <button type="button" className="button button-secondary button-small" onClick={() => setActiveTab("content")}>
                ✏️ Edit Content
              </button>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={handleExportPdf}
                disabled={exportingPdf || !activeDoc.id}
                data-testid="preview-export-pdf-btn"
              >
                {exportingPdf ? "Exporting..." : "🖨️ Export PDF"}
              </button>
              <button type="button" className="button button-small" onClick={saveDocument} disabled={saving}>
                {saving ? "Saving..." : "Save Resume"}
              </button>
            </div>
          </div>

          {/* Formatted Resume Paper View */}
          <div
            className="resume-preview-sheet"
            data-testid="resume-preview-sheet"
            style={{
              background: "#ffffff",
              border: `2px solid ${selectedTemplate.accent_color}33`,
              borderRadius: "12px",
              padding: "40px",
              boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
              maxWidth: "850px",
              margin: "0 auto",
              color: "#1e293b",
              fontFamily: "inherit",
            }}
          >
            {/* Header */}
            <div style={{ borderBottom: `2px solid ${selectedTemplate.accent_color}`, paddingBottom: "20px", marginBottom: "24px" }}>
              <h1 style={{ margin: "0 0 6px 0", fontSize: "28px", color: selectedTemplate.accent_color }}>
                {personal.full_name || "Your Name"}
              </h1>
              {personal.headline && (
                <div style={{ fontSize: "16px", fontWeight: 600, color: "#64748b", marginBottom: "8px" }}>
                  {personal.headline}
                </div>
              )}
              <div style={{ fontSize: "13px", color: "#64748b", display: "flex", flexWrap: "wrap", gap: "16px" }}>
                {personal.email && <span>📧 {personal.email}</span>}
                {personal.phone && <span>📞 {personal.phone}</span>}
                {personal.location && <span>📍 {personal.location}</span>}
              </div>
            </div>

            {/* Summary */}
            {content.summary && (
              <div style={{ marginBottom: "24px" }}>
                <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "14px", letterSpacing: "1px", marginBottom: "8px" }}>
                  Professional Summary
                </h4>
                <p style={{ lineHeight: "1.6", margin: 0, fontSize: "14px", color: "#334155" }}>{content.summary}</p>
              </div>
            )}

            {/* Skills */}
            {skillList.length > 0 && (
              <div style={{ marginBottom: "24px" }}>
                <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "14px", letterSpacing: "1px", marginBottom: "8px" }}>
                  Technical Skills
                </h4>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {skillList.map((s, idx) => (
                    <span
                      key={idx}
                      style={{
                        background: "#f1f5f9",
                        padding: "3px 10px",
                        borderRadius: "4px",
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#334155",
                      }}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Experience */}
            {experienceList.length > 0 && (
              <div style={{ marginBottom: "24px" }}>
                <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "14px", letterSpacing: "1px", marginBottom: "12px" }}>
                  Work Experience
                </h4>
                {experienceList.map((exp, idx) => (
                  <div key={idx} style={{ marginBottom: "16px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                      <strong>{exp.title || "Job Title"}</strong>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>
                        {exp.start_date || "Start"} - {exp.end_date || "Present"}
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: selectedTemplate.accent_color, fontWeight: 500, marginBottom: "4px" }}>
                      {exp.company || "Company Name"}
                    </div>
                    {exp.description && (
                      <p style={{ margin: 0, fontSize: "13px", lineHeight: "1.5", color: "#475569" }}>{exp.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Projects */}
            {projectList.length > 0 && (
              <div style={{ marginBottom: "24px" }}>
                <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "14px", letterSpacing: "1px", marginBottom: "12px" }}>
                  Featured Projects
                </h4>
                {projectList.map((proj, idx) => (
                  <div key={idx} style={{ marginBottom: "14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <strong>{proj.name || "Project Name"}</strong>
                      {proj.technologies && (
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          {Array.isArray(proj.technologies) ? proj.technologies.join(", ") : proj.technologies}
                        </span>
                      )}
                    </div>
                    {proj.description && (
                      <p style={{ margin: "4px 0 0 0", fontSize: "13px", lineHeight: "1.5", color: "#475569" }}>{proj.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Education */}
            {educationList.length > 0 && (
              <div style={{ marginBottom: "24px" }}>
                <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "14px", letterSpacing: "1px", marginBottom: "12px" }}>
                  Education
                </h4>
                {educationList.map((edu, idx) => (
                  <div key={idx} style={{ marginBottom: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <strong>{edu.degree || "Degree"}</strong>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>{edu.year}</span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#475569" }}>{edu.institution}</div>
                    {edu.details && <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>{edu.details}</div>}
                  </div>
                ))}
              </div>
            )}

            {/* Certifications & Achievements */}
            {(certificationList.length > 0 || achievementList.length > 0) && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
                {certificationList.length > 0 && (
                  <div>
                    <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "13px", letterSpacing: "1px", marginBottom: "8px" }}>
                      Certifications
                    </h4>
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#475569" }}>
                      {certificationList.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {achievementList.length > 0 && (
                  <div>
                    <h4 style={{ color: selectedTemplate.accent_color, textTransform: "uppercase", fontSize: "13px", letterSpacing: "1px", marginBottom: "8px" }}>
                      Achievements
                    </h4>
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#475569" }}>
                      {achievementList.map((a, idx) => (
                        <li key={idx}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: TEMPLATES & DESIGN */}
      {/* =================================================================== */}
      {activeTab === "template" && (
        <div className="studio-template-panel" data-testid="studio-template-panel">
          <h3>Select Resume Style & Theme</h3>
          <p className="small-meta">Choose an ATS-optimized typography and layout style for your resume.</p>
          <div className="templates-selector-grid">
            {(Array.isArray(templates) ? templates : []).map((tmpl) => (
              <div
                key={tmpl.id}
                className={`template-option-card ${activeDoc.selected_template === tmpl.id ? "selected" : ""}`}
                onClick={() => setActiveDoc({ ...activeDoc, selected_template: tmpl.id })}
                role="button"
                tabIndex={0}
                data-testid={`template-card-${tmpl.id}`}
              >
                <div className="tmpl-accent-stripe" style={{ background: tmpl.accent_color }} />
                <h4>{tmpl.name}</h4>
                <p>{tmpl.description}</p>
                {activeDoc.selected_template === tmpl.id && <span className="active-tag">Active Template</span>}
              </div>
            ))}
          </div>
          <div className="card-actions" style={{ marginTop: "24px", display: "flex", gap: "10px" }}>
            <button type="button" className="button button-secondary" onClick={() => setActiveTab("preview")}>
              Preview with Selected Style
            </button>
            <button
              type="button"
              className="button"
              onClick={handleExportPdf}
              disabled={exportingPdf || !activeDoc.id}
              data-testid="template-export-pdf-btn"
            >
              {exportingPdf ? "Exporting..." : "🖨️ Export PDF with Selected Style"}
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: AI SUGGESTIONS */}
      {/* =================================================================== */}
      {activeTab === "ai" && (
        <div className="studio-ai-panel" data-testid="studio-ai-panel">
          <div className="section-heading">
            <div>
              <h3>AI Optimization & ATS Alignment</h3>
              <p className="small-meta">Grounded suggestions tailored to highlight impact, metrics, and recruiter keywords.</p>
            </div>
            <button
              type="button"
              className="button button-small"
              onClick={generateAiSuggestions}
              disabled={generatingAi || !activeDoc.id}
            >
              {generatingAi ? "Analyzing..." : "Generate Fresh Suggestions"}
            </button>
          </div>

          {!pendingSuggestions.length ? (
            <div className="studio-empty-state">
              <div className="empty-icon">💡</div>
              <h4>No pending suggestions</h4>
              <p>Click "Generate Fresh Suggestions" to evaluate your resume wording against ATS guidelines.</p>
            </div>
          ) : (
            <div className="suggestions-list">
              {pendingSuggestions.map((sug) => (
                <div className="suggestion-card" key={sug.id}>
                  <div className="suggestion-header">
                    <span className="section-pill">{sug.section.toUpperCase()}</span>
                    <span className="reason-text">{sug.explanation}</span>
                  </div>
                  <div className="suggestion-comparison">
                    <div className="comp-col original">
                      <strong>Current content:</strong>
                      <p>{sug.original_text || "Empty"}</p>
                    </div>
                    <div className="comp-col suggested">
                      <strong>AI suggested enhancement:</strong>
                      <p>{sug.suggested_text}</p>
                    </div>
                  </div>
                  <div className="card-actions">
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => acceptSuggestion(sug.id)}
                    >
                      ✓ Accept & Apply
                    </button>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => rejectSuggestion(sug.id)}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
