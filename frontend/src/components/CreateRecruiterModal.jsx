import { useState } from "react";
import api from "../api";
import { parseApiError } from "../utils/profileUtils";

export default function CreateRecruiterModal({
  open,
  onClose,
  onCreated,
  companies = [],
}) {
  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    company_id: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!open) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    const fullNameTrimmed = formData.full_name.trim();
    if (fullNameTrimmed.length < 2) {
      setError("Full name must contain at least 2 characters.");
      return;
    }

    if (!formData.email || !formData.email.includes("@")) {
      setError("Please provide a valid email address.");
      return;
    }

    if (!formData.password || formData.password.length < 8) {
      setError("Temporary password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        full_name: fullNameTrimmed,
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        role: "recruiter",
        company_id: formData.company_id ? Number(formData.company_id) : null,
      };

      const response = await api.post("/api/admin/users", payload);
      setSuccess(`Recruiter account for ${response.data.full_name} created successfully!`);
      if (onCreated) {
        onCreated(response.data);
      }
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err) {
      const msg = await parseApiError(err, "Failed to create recruiter account.");
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Recruiter Account">
      <div className="modal-panel panel" style={{ maxWidth: "520px" }}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">Access control</span>
            <h2>Add Recruiter Account</h2>
          </div>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close dialog"
          >
            Close ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {error && <p className="error" role="alert">{error}</p>}
          {success && <p className="success-banner" role="status">{success}</p>}

          <div className="form-group">
            <label htmlFor="recruiter-fullname">Full Name *</label>
            <input
              id="recruiter-fullname"
              name="full_name"
              type="text"
              required
              placeholder="e.g. Manjot Kaur"
              value={formData.full_name}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-group">
            <label htmlFor="recruiter-email">Email Address *</label>
            <input
              id="recruiter-email"
              name="email"
              type="email"
              required
              placeholder="e.g. manjotkaurmehmi@gmail.com"
              value={formData.email}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-group">
            <label htmlFor="recruiter-password">Temporary Password *</label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <input
                id="recruiter-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                placeholder="At least 8 characters"
                value={formData.password}
                onChange={handleChange}
                disabled={submitting}
                style={{ width: "100%", paddingRight: "4.5rem" }}
              />
              <button
                type="button"
                className="button button-secondary button-small"
                style={{ position: "absolute", right: "0.5rem", padding: "0.2rem 0.5rem", fontSize: "0.75rem" }}
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={submitting}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <span className="small-meta" style={{ marginTop: "0.25rem", display: "block" }}>
              Must be at least 8 characters. The recruiter can change this upon login.
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="recruiter-role">Role</label>
            <input
              id="recruiter-role"
              name="role"
              type="text"
              value="Recruiter"
              disabled
              readOnly
              style={{ opacity: 0.85, cursor: "not-allowed" }}
            />
            <span className="small-meta" style={{ marginTop: "0.25rem", display: "block" }}>
              Account role is fixed to Recruiter.
            </span>
          </div>

          {companies && companies.length > 0 && (
            <div className="form-group">
              <label htmlFor="recruiter-company">Company (Optional)</label>
              <select
                id="recruiter-company"
                name="company_id"
                value={formData.company_id}
                onChange={handleChange}
                disabled={submitting}
              >
                <option value="">No company assigned yet</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="card-actions" style={{ marginTop: "0.5rem" }}>
            <button
              type="submit"
              className="button"
              disabled={submitting}
            >
              {submitting ? "Creating Recruiter..." : "Create Recruiter Account"}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
