import { useState } from "react";
import api from "../api";

const LABELS = {
  full_name: "Full name",
  contact_email: "Email",
  phone: "Phone",
  headline: "Headline",
  location: "Location",
  summary: "Professional summary",
  education: "Education",
  experience: "Work experience",
  projects: "Projects",
  certifications: "Certifications",
  skills: "Technical skills",
  languages: "Languages",
  linkedin_url: "LinkedIn URL",
  portfolio_url: "Portfolio URL",
};

const clean = (value) => (typeof value === "string" ? value.trim() : "");
const listText = (value) => Array.isArray(value) ? value.join(", ") : clean(value);
const sectionText = (value, fields) => {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return "";
  return value.map((entry) => {
    if (typeof entry === "string") return entry.trim();
    if (!entry || typeof entry !== "object") return "";
    return fields.map((field) => Array.isArray(entry[field])
      ? entry[field].map(clean).filter(Boolean).join(", ")
      : clean(entry[field])).filter(Boolean).join(" · ");
  }).filter(Boolean).join("\n");
};

export function studioValues(content = {}) {
  const personal = content.personal_info || {};
  return {
    full_name: clean(personal.full_name),
    contact_email: clean(personal.email),
    phone: clean(personal.phone),
    headline: clean(personal.headline),
    location: clean(personal.location),
    summary: clean(content.summary),
    education: sectionText(content.education, ["degree", "institution", "year", "details"]),
    experience: sectionText(content.experience, ["title", "company", "start_date", "end_date", "description"]),
    projects: sectionText(content.projects, ["name", "description", "technologies"]),
    certifications: sectionText(content.certifications, ["name", "issuer", "date"]),
    skills: listText(content.skills),
    languages: listText(content.languages),
    linkedin_url: clean(personal.linkedin_url || content.linkedin_url),
    portfolio_url: clean(personal.portfolio_url || content.portfolio_url),
  };
}

export function uploadValues(extracted = {}) {
  return {
    full_name: clean(extracted.full_name),
    contact_email: clean(extracted.email || extracted.contact_email),
    phone: clean(extracted.phone),
    headline: clean(extracted.headline),
    location: clean(extracted.location),
    summary: clean(extracted.summary),
    education: clean(extracted.education),
    experience: clean(extracted.experience),
    projects: clean(extracted.projects),
    certifications: clean(extracted.certifications),
    skills: listText(extracted.skills),
    languages: listText(extracted.languages),
    linkedin_url: clean(extracted.linkedin_url),
    portfolio_url: clean(extracted.portfolio_url),
  };
}

const profileValue = (profile, field) => {
  if (field === "contact_email") return profile.contact_email || profile.email || "";
  if (field === "full_name") return profile.full_name || "";
  return profile[field] ?? "";
};

export default function CandidateResumeSync({
  sourceType,
  sourceId,
  extractedValues,
  onFeedback,
  onSynced,
  lastSyncedAt,
}) {
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const beginPreview = async () => {
    setLoading(true);
    try {
      const response = await api.get("/api/candidates/me");
      const normalizedSource = { ...(extractedValues || {}) };
      if (normalizedSource.email && !normalizedSource.contact_email) {
        normalizedSource.contact_email = normalizedSource.email;
      }
      const values = Object.fromEntries(
        Object.entries(normalizedSource).filter(([, value]) => Array.isArray(value) ? value.length : clean(value))
      );
      if (!Object.keys(values).length) {
        onFeedback?.("This resume does not contain profile information that can be synced.", true);
        return;
      }
      setPreview({ values, profile: response.data });
      setSelected({});
    } catch (error) {
      onFeedback?.(error?.response?.data?.detail || "Unable to load your current profile for review.", true);
    } finally {
      setLoading(false);
    }
  };

  const updateValue = (field, value) => setPreview((current) => ({
    ...current,
    values: { ...current.values, [field]: ["skills", "languages"].includes(field)
      ? value.split(",").map((item) => item.trim()).filter(Boolean)
      : value },
  }));

  const submitSync = async () => {
    const approvedFields = Object.keys(selected).filter((field) => selected[field]);
    if (!approvedFields.length) {
      onFeedback?.("Select at least one profile change to approve.", true);
      return;
    }
    setSaving(true);
    try {
      const result = await api.post("/api/resume-studio/profile-sync", {
        source_type: sourceType,
        source_id: sourceId,
        approved_fields: approvedFields,
        values: preview.values,
      });
      setPreview(null);
      onFeedback?.(result.data.already_synced
        ? "These resume details were already synced to your profile."
        : "Approved resume details synced to your profile and ATS matches refreshed.");
      try {
        const currentProfile = await api.get("/api/candidates/me");
        onSynced?.(currentProfile.data);
      } catch {
        onFeedback?.("Resume sync was saved. Reload your profile to refresh the displayed values.", true);
      }
    } catch (error) {
      onFeedback?.(error?.response?.data?.detail || "Profile sync failed. No success was reported.", true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="candidate-resume-sync">
      <p className="small-meta" data-testid="resume-sync-status">
        {lastSyncedAt ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}` : "Resume not synced to profile yet"}
      </p>
      {!preview ? (
        <button type="button" className="button button-secondary button-small" onClick={beginPreview} disabled={loading || saving}>
          {loading ? "Preparing preview..." : "Sync Resume to My Profile"}
        </button>
      ) : (
        <div className="resume-sync-preview" aria-label="Resume profile sync preview">
          <h3>Review profile changes</h3>
          <p className="small-meta">Edit extracted values if needed, then approve each field you want to save.</p>
          {Object.entries(preview.values).map(([field, value]) => {
            const currentValue = profileValue(preview.profile, field);
            const listField = ["skills", "languages"].includes(field);
            const displayVal = listField
              ? (Array.isArray(value) ? value.join(", ") : (value ?? ""))
              : (value ?? "");
            return (
              <div className="resume-sync-row" key={field}>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(selected[field])}
                    onChange={(event) => setSelected((current) => ({ ...current, [field]: event.target.checked }))}
                    aria-label={`Approve ${LABELS[field]} update`}
                  />
                  Approve {LABELS[field]}
                </label>
                <div className="resume-sync-comparison">
                  <span><strong>Current:</strong> {Array.isArray(currentValue) ? currentValue.join(", ") : currentValue || "Not provided"}</span>
                  <label>
                    <span><strong>From resume:</strong></span>
                    {field === "summary" || ["education", "experience", "projects", "certifications"].includes(field) ? (
                      <textarea rows={field === "summary" ? 3 : 2} value={displayVal} onChange={(event) => updateValue(field, event.target.value)} />
                    ) : (
                      <input value={displayVal} onChange={(event) => updateValue(field, event.target.value)} />
                    )}
                  </label>
                </div>
              </div>
            );
          })}
          <div className="card-actions">
            <button type="button" className="button" onClick={submitSync} disabled={saving}>
              {saving ? "Saving profile..." : "Confirm Approved Changes"}
            </button>
            <button type="button" className="button button-secondary" onClick={() => setPreview(null)} disabled={saving}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
