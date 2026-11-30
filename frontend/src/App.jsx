import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "./api";
import { useAuth } from "./AuthContext";
import AdminInterviewsAndNotifications from "./components/AdminInterviewsAndNotifications";
import AdminQuestionBank from "./components/AdminQuestionBank";
import ApplicantProfileModal from "./components/ApplicantProfileModal";
import AssessmentPortal from "./components/AssessmentPortal";
import AssignAssessmentModal from "./components/AssignAssessmentModal";
import CandidateChatbot from "./components/CandidateChatbot";
import DecisionActionModal from "./components/DecisionActionModal";
import InterviewModal from "./components/InterviewModal";
import LiveInterviewRoom from "./components/LiveInterviewRoom";
import RecruiterAssessmentResults from "./components/RecruiterAssessmentResults";
import RecruiterAssessments from "./components/RecruiterAssessments";
import RecruiterInterviews from "./components/RecruiterInterviews";
import VideoAssessmentPortal from "./components/VideoAssessmentPortal";
import SupportCenter from "./components/SupportCenter";
import AdminSupportManagement from "./components/AdminSupportManagement";
import NotificationCenter from "./components/NotificationCenter";
import ResumeStudio from "./components/ResumeStudio";
import CandidateResumeSync, { uploadValues } from "./components/CandidateResumeSync";
import CameraProctoringModal from "./components/CameraProctoringModal";
import ProctoringEvidenceModal from "./components/ProctoringEvidenceModal";
import ScorecardModal from "./components/ScorecardModal";
import OffersAndJoiningModal from "./components/OffersAndJoiningModal";
import SmartHiringPipeline from "./components/SmartHiringPipeline";
import Candidate360Modal from "./components/Candidate360Modal";
import AiHiringCopilot from "./components/AiHiringCopilot";
import RecruiterTasks from "./components/RecruiterTasks";
import TalentPool from "./components/TalentPool";
import RecruitmentAnalytics from "./components/RecruitmentAnalytics";
import DemoDataManagement from "./components/DemoDataManagement";
import QAScreenRecorder from "./components/QAScreenRecorder";
import DataClassificationAnalyzer from "./components/DataClassificationAnalyzer";
import CreateRecruiterModal from "./components/CreateRecruiterModal";
import LandingPage from "./components/LandingPage";
import MetricCard from "./components/dashboard/MetricCard";
import FunnelVisualizer from "./components/dashboard/FunnelVisualizer";
import ActivityFeed from "./components/dashboard/ActivityFeed";
import {
  APPLICATION_STATUS_OPTIONS,
  displayValue,
  formatAssessmentStatus,
  formatInterviewMode,
  formatInterviewStatus,
  formatInvitationStatus,
  formatNotificationType,
  formatStatusLabel,
  getStatusBadgeClass,
  parseApiError,
  sanitizeDisplayText,
} from "./utils/profileUtils";

const ALLOWED_RESUME_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);

function Navbar() {
  const { token, role, fullName, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [theme, setTheme] = useState(() => localStorage.getItem("skillsphere_theme") || "light");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("skillsphere_theme", theme);
  }, [theme]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash]);

  const handleSectionClick = (e, sectionId) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    if (location.pathname === "/") {
      const elem = document.getElementById(sectionId);
      if (elem) {
        elem.scrollIntoView({ behavior: "smooth" });
        window.history.pushState(null, "", `#${sectionId}`);
      }
    } else {
      navigate(`/#${sectionId}`);
    }
  };

  return (
    <nav className="navbar">
      <div className="navbar-brand-group">
        <Link className="brand" to="/">SkillSphere</Link>
        {token && role === "recruiter" && (
          <span className="navbar-workspace-badge">
            <span className="workspace-badge-dot" aria-hidden="true" />
            Recruiter Workspace
          </span>
        )}
      </div>

      {/* Section Navigation Links for Landing Page Sections */}
      <div className="navbar-section-links" aria-label="Page sections">
        <a
          href="#how-it-works"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "how-it-works")}
        >
          How It Works
        </a>
        <a
          href="#job-seekers"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "job-seekers")}
        >
          Job Seekers
        </a>
        <a
          href="#employers"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "employers")}
        >
          Employers
        </a>
        <a
          href="#smart-matching"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "smart-matching")}
        >
          Smart Matching
        </a>
        <a
          href="#assessments-interviews"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "assessments-interviews")}
        >
          Assessments
        </a>
        <a
          href="#why-skillsphere"
          className="navbar-section-link"
          onClick={(e) => handleSectionClick(e, "why-skillsphere")}
        >
          Why SkillSphere
        </a>
      </div>

      <div className="nav-links">
        <Link to="/jobs" className="nav-link-desktop">Find Jobs</Link>
        {!token && <Link to="/recruiter/login" className="nav-link-desktop">For Employers</Link>}
        {!token && <Link to="/login" className="nav-link-desktop">Log In</Link>}
        {!token && <Link className="button button-small nav-link-desktop" to="/register">Create Account</Link>}
        {token && <Link to={`/${role}`} className="nav-link-desktop">Dashboard</Link>}
        {token && <Link to="/support" className="nav-link-desktop">Support</Link>}
        {token && <NotificationCenter onNavigate={(link) => {
          if (link.startsWith("/")) navigate(link);
          else window.location.hash = link;
        }} />}
        {token && role === "recruiter" && (
          <div className="navbar-user-chip" title={fullName || "Recruiter"}>
            <span className="user-chip-avatar" aria-hidden="true">
              {(fullName || "R").slice(0, 1).toUpperCase()}
            </span>
            <span className="user-chip-name">{fullName || "Recruiter"}</span>
          </div>
        )}
        <button
          className="theme-toggle"
          type="button"
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
        >
          {theme === "light" ? "\u263E" : "\u2600"}
        </button>
        {token && <button className="button button-small nav-link-desktop" onClick={logout}>Log Out</button>}

        {/* Mobile menu toggle */}
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            {mobileMenuOpen ? (
              <>
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </>
            ) : (
              <>
                <line x1="3" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <line x1="3" y1="18" x2="21" y2="18"/>
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Mobile menu dropdown */}
      {mobileMenuOpen && (
        <div className="mobile-menu-dropdown">
          {token && (
            <div className="mobile-menu-user-row">
              <span className="user-chip-avatar">{(fullName || "U").slice(0, 1).toUpperCase()}</span>
              <div className="mobile-user-details">
                <strong>{fullName || "Account"}</strong>
                <span>{role === "recruiter" ? "Recruiter Workspace" : role === "admin" ? "Platform Admin" : "Candidate"}</span>
              </div>
            </div>
          )}
          <a
            href="#how-it-works"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "how-it-works")}
          >
            How It Works
          </a>
          <a
            href="#job-seekers"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "job-seekers")}
          >
            For Job Seekers
          </a>
          <a
            href="#employers"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "employers")}
          >
            For Employers
          </a>
          <a
            href="#smart-matching"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "smart-matching")}
          >
            Smart Skill Matching
          </a>
          <a
            href="#assessments-interviews"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "assessments-interviews")}
          >
            Assessments & Interviews
          </a>
          <a
            href="#why-skillsphere"
            className="mobile-nav-link"
            onClick={(e) => handleSectionClick(e, "why-skillsphere")}
          >
            Why SkillSphere
          </a>
          <div className="mobile-menu-divider" />
          <Link to="/jobs" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Find Jobs
          </Link>
          {!token && (
            <>
              <Link to="/recruiter/login" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
                For Employers (Login)
              </Link>
              <Link to="/login" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
                Candidate Sign In
              </Link>
              <Link to="/register" className="button button-small" onClick={() => setMobileMenuOpen(false)}>
                Create Account
              </Link>
            </>
          )}
          {token && (
            <>
              <Link to={`/${role}`} className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
                Dashboard
              </Link>
              <Link to="/support" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
                Support
              </Link>
              <button
                type="button"
                className="button button-small"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
              >
                Log Out
              </button>
            </>
          )}
        </div>
      )}
    </nav>
  );
}

function AuthPage({ register = false, adminLogin = false, recruiterLogin = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get("next");
  const urlRole = searchParams.get("role");
  const initialRole = adminLogin
    ? "admin"
    : recruiterLogin
    ? "recruiter"
    : urlRole === "recruiter"
    ? "recruiter"
    : urlRole === "admin"
    ? "admin"
    : "candidate";
  const { loginSession, logout } = useAuth();
  const [selectedRoleTab, setSelectedRoleTab] = useState(initialRole);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: initialRole === "recruiter" ? "recruiter" : "candidate",
  });
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forgot Password & Email OTP flow states
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState(1); // 1: Email, 2: OTP, 3: New Password
  const [forgotEmail, setForgotEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState("");
  const [loginSuccessMessage, setLoginSuccessMessage] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleStartForgotPassword = () => {
    setForgotMode(true);
    setForgotStep(1);
    setForgotEmail(form.email || "");
    setOtpCode("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
    setForgotError("");
    setForgotSuccess("");
    setError("");
    setLoginSuccessMessage("");
  };

  const handleCancelForgotPassword = () => {
    setForgotMode(false);
    setForgotStep(1);
    setForgotError("");
    setForgotSuccess("");
  };

  const handleRequestOtp = async (e) => {
    e?.preventDefault();
    const cleanEmail = (forgotEmail || "").trim().toLowerCase();
    if (!cleanEmail) {
      setForgotError("Please enter your registered email address.");
      return;
    }
    setForgotError("");
    setForgotSuccess("");
    setForgotSubmitting(true);
    try {
      const res = await api.post("/api/auth/forgot-password/request-otp", { email: cleanEmail });
      setForgotSuccess(res.data?.message || "A verification code has been sent to your email.");
      setResendCooldown(res.data?.cooldown_seconds || 30);
      setForgotStep(2);
    } catch (err) {
      setForgotError(await parseApiError(err, "Failed to send verification code. Please try again."));
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || forgotSubmitting) return;
    const cleanEmail = (forgotEmail || "").trim().toLowerCase();
    setForgotError("");
    setForgotSuccess("");
    setForgotSubmitting(true);
    try {
      const res = await api.post("/api/auth/forgot-password/request-otp", { email: cleanEmail });
      setForgotSuccess("New verification code sent! Please check your email inbox.");
      setResendCooldown(res.data?.cooldown_seconds || 30);
    } catch (err) {
      setForgotError(await parseApiError(err, "Failed to resend code. Please wait before trying again."));
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e?.preventDefault();
    const cleanOtp = (otpCode || "").trim();
    if (cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
      setForgotError("Please enter the complete 6-digit verification code.");
      return;
    }
    setForgotError("");
    setForgotSuccess("");
    setForgotSubmitting(true);
    try {
      const res = await api.post("/api/auth/forgot-password/verify-otp", {
        email: (forgotEmail || "").trim().toLowerCase(),
        otp: cleanOtp,
      });
      setResetToken(res.data?.reset_token || "");
      setForgotSuccess("Code verified successfully! Now create your new password.");
      setForgotStep(3);
    } catch (err) {
      setForgotError(await parseApiError(err, "Invalid or expired verification code."));
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e?.preventDefault();
    if (newPassword.length < 8) {
      setForgotError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setForgotError("Passwords do not match. Please verify both passwords.");
      return;
    }
    setForgotError("");
    setForgotSuccess("");
    setForgotSubmitting(true);
    try {
      const res = await api.post("/api/auth/forgot-password/reset-password", {
        email: (forgotEmail || "").trim().toLowerCase(),
        reset_token: resetToken,
        new_password: newPassword,
      });
      setForm((prev) => ({ ...prev, email: (forgotEmail || "").trim().toLowerCase(), password: "" }));
      setLoginSuccessMessage(res.data?.message || "Password reset successful! Please log in with your new password.");
      setForgotMode(false);
      setForgotStep(1);
      setResetToken("");
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setForgotError(await parseApiError(err, "Unable to reset password. Please request a new verification code."));
    } finally {
      setForgotSubmitting(false);
    }
  };

  useEffect(() => {
    if (adminLogin) {
      setSelectedRoleTab("admin");
    } else if (recruiterLogin) {
      setSelectedRoleTab("recruiter");
      if (register) {
        setForm((prev) => ({ ...prev, role: "recruiter" }));
      }
    } else if (urlRole === "recruiter") {
      setSelectedRoleTab("recruiter");
      if (register) {
        setForm((prev) => ({ ...prev, role: "recruiter" }));
      }
    } else if (urlRole === "admin") {
      setSelectedRoleTab("admin");
    }
  }, [adminLogin, recruiterLogin, urlRole, register]);

  const handleRoleSelect = (roleKey) => {
    setSelectedRoleTab(roleKey);
    setError("");
    if (register) {
      if (roleKey === "candidate" || roleKey === "recruiter") {
        setForm((prev) => ({ ...prev, role: roleKey }));
      }
    }
  };

  const completeSession = async (data) => {
    if (selectedRoleTab === "admin" && data.role !== "admin") {
      logout();
      setError("This account does not have administrator access.");
      return;
    }
    if (selectedRoleTab === "recruiter" && data.role !== "recruiter") {
      logout();
      setError("This account does not have recruiter access. Please sign in via the standard login.");
      return;
    }
    if (selectedRoleTab === "candidate" && data.role !== "candidate") {
      logout();
      if (data.role === "recruiter") {
        setError("This account does not have candidate access. Please sign in via the recruiter login.");
      } else {
        setError("This account does not have candidate access. Please sign in via the administrator login.");
      }
      return;
    }
    loginSession(data);
    if (nextPath && nextPath.startsWith("/")) {
      navigate(nextPath);
    } else {
      navigate(`/${data.role}`);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (register && selectedRoleTab === "admin") {
      setError("Administrator access is restricted. Public admin registration is disabled.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      if (register) {
        const payload = {
          ...form,
          role: form.role === "recruiter" ? "recruiter" : "candidate",
        };
        await api.post("/api/auth/register", payload);
      }
      const response = await api.post("/api/auth/login", { email: form.email, password: form.password });
      await completeSession(response.data);
    } catch (requestError) {
      setError(await parseApiError(requestError, "Unable to complete the request."));
    } finally {
      setSubmitting(false);
    }
  };

  const isRecruiterContext = selectedRoleTab === "recruiter";
  const isAdminContext = selectedRoleTab === "admin";

  const brandHeadline = register
    ? selectedRoleTab === "admin"
      ? "Restricted platform administration."
      : selectedRoleTab === "recruiter"
      ? "Hire top talent with transparent AI skill verification."
      : "Build the profile recruiters remember."
    : selectedRoleTab === "admin"
    ? "Manage the SkillSphere platform."
    : selectedRoleTab === "recruiter"
    ? "Hire top talent with transparent AI skill verification."
    : "Turn your skills into opportunities.";

  const brandDescription = register
    ? selectedRoleTab === "admin"
      ? "Platform administrator accounts are managed by system administrators. Public self-registration is strictly disabled."
      : selectedRoleTab === "recruiter"
      ? "Create your employer account to post openings, review AI-matched candidates, evaluate assessments, and schedule interviews."
      : "Create your career profile, upload a resume, and discover roles tailored to your strengths."
    : selectedRoleTab === "admin"
    ? "Sign in with the administrator account configured for this platform."
    : selectedRoleTab === "recruiter"
    ? "Sign in to manage job postings, review applicants, evaluate AI skill matches, and schedule candidate interviews."
    : "Sign in to manage applications, explore matching jobs, and move your career forward.";

  const eyebrowText = register
    ? selectedRoleTab === "admin"
      ? "Access control"
      : selectedRoleTab === "recruiter"
      ? "Employer registration"
      : "Create your profile"
    : selectedRoleTab === "admin"
    ? "Platform administration"
    : selectedRoleTab === "recruiter"
    ? "Employer & recruiter portal"
    : "Job seeker portal";

  const formTitle = register
    ? selectedRoleTab === "admin"
      ? "Administrator Access"
      : selectedRoleTab === "recruiter"
      ? "Create Employer Account"
      : "Join SkillSphere"
    : selectedRoleTab === "admin"
    ? "Administrator Login"
    : selectedRoleTab === "recruiter"
    ? "Welcome back, Recruiter"
    : "Welcome back";

  const submitButtonText = submitting
    ? "Please wait..."
    : register
    ? selectedRoleTab === "recruiter"
      ? "Create Employer Account"
      : "Create Account"
    : selectedRoleTab === "admin"
    ? "Log in as Administrator"
    : selectedRoleTab === "recruiter"
    ? "Log in as Recruiter"
    : "Log in as Candidate";

  return (
    <main className="auth-page">
      <section className="auth-shell">
        <div className="auth-brand-panel">
          <Link className="auth-brand" to="/">SkillSphere</Link>
          <div>
            <span className="auth-kicker">
              {isAdminContext ? "Platform governance" : isRecruiterContext ? "Skill-first hiring platform" : "Your career, clearly mapped"}
            </span>
            <h2>{brandHeadline}</h2>
            <p>{brandDescription}</p>
          </div>
          <div className="auth-trust">
            <span><strong>10k+</strong> opportunities explored</span>
            <span><strong>Smart</strong> skill matching</span>
          </div>
        </div>
        {forgotMode ? (
          <form
            className="auth-card"
            onSubmit={
              forgotStep === 1
                ? handleRequestOtp
                : forgotStep === 2
                ? handleVerifyOtp
                : handleResetPassword
            }
          >
            <span className="eyebrow">
              {forgotStep === 1
                ? "Account recovery"
                : forgotStep === 2
                ? "Email verification"
                : "New credentials"}
            </span>
            <h1>
              {forgotStep === 1
                ? "Reset your password"
                : forgotStep === 2
                ? "Enter verification code"
                : "Set new password"}
            </h1>
            <p className="auth-subtitle">
              {forgotStep === 1
                ? "Enter your registered email address to receive a 6-digit verification code."
                : forgotStep === 2
                ? `We sent a 6-digit verification code to ${forgotEmail || "your email"}. Please enter it below.`
                : `Create a strong new password for ${forgotEmail || "your account"} (minimum 8 characters).`}
            </p>

            {forgotError && <p className="error" role="alert">{forgotError}</p>}
            {forgotSuccess && <p className="auth-success-banner" role="status">{forgotSuccess}</p>}

            {forgotStep === 1 && (
              <>
                <label htmlFor="forgot-email" className="sr-only">Registered email address</label>
                <input
                  id="forgot-email"
                  required
                  type="email"
                  placeholder="Registered email address"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  autoFocus
                />
                <button className="button" type="submit" disabled={forgotSubmitting}>
                  {forgotSubmitting ? "Sending code..." : "Send Verification Code"}
                </button>
              </>
            )}

            {forgotStep === 2 && (
              <>
                <div className="otp-input-wrapper">
                  <label htmlFor="otp-input" className="sr-only">6-digit verification code</label>
                  <input
                    id="otp-input"
                    required
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    className="otp-input"
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    autoFocus
                  />
                </div>

                <div className="otp-resend-row">
                  {resendCooldown > 0 ? (
                    <span className="resend-countdown">Resend code in {resendCooldown}s</span>
                  ) : (
                    <button
                      type="button"
                      className="text-button"
                      disabled={forgotSubmitting}
                      onClick={handleResendOtp}
                    >
                      Resend code
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-button text-muted-button"
                    onClick={() => {
                      setForgotStep(1);
                      setForgotError("");
                      setForgotSuccess("");
                    }}
                  >
                    Change email
                  </button>
                </div>

                <button
                  className="button"
                  type="submit"
                  disabled={forgotSubmitting || otpCode.trim().length !== 6}
                >
                  {forgotSubmitting ? "Verifying..." : "Verify Code"}
                </button>
              </>
            )}

            {forgotStep === 3 && (
              <>
                <div className="password-field">
                  <input
                    required
                    minLength="8"
                    type={showNewPassword ? "text" : "password"}
                    placeholder="New password (min. 8 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoFocus
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowNewPassword((v) => !v)}
                  >
                    {showNewPassword ? "Hide" : "Show"}
                  </button>
                </div>

                <div className="password-field">
                  <input
                    required
                    minLength="8"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowConfirmPassword((v) => !v)}
                  >
                    {showConfirmPassword ? "Hide" : "Show"}
                  </button>
                </div>

                <button
                  className="button"
                  type="submit"
                  disabled={forgotSubmitting || newPassword.length < 8 || newPassword !== confirmPassword}
                >
                  {forgotSubmitting ? "Updating password..." : "Reset Password"}
                </button>
              </>
            )}

            <div className="auth-alternate-links">
              <button
                type="button"
                className="text-button"
                onClick={handleCancelForgotPassword}
              >
                &larr; Back to login
              </button>
            </div>
          </form>
        ) : (
          <form className="auth-card" onSubmit={submit}>
          <span className="eyebrow">{eyebrowText}</span>
          <h1>{formTitle}</h1>
          {!register && selectedRoleTab === "recruiter" && (
            <h2 className="sr-only">Recruiter Login</h2>
          )}
          <p className="auth-subtitle">
            {register
              ? selectedRoleTab === "admin"
                ? "Administrative access is restricted to verified platform operators."
                : selectedRoleTab === "recruiter"
                ? "Register your organization to post positions and connect with top candidates."
                : "Create your career profile and discover roles tailored to your strengths."
              : selectedRoleTab === "admin"
              ? "Sign in to platform governance."
              : selectedRoleTab === "recruiter"
              ? "Sign in to your employer portal."
              : "Sign in to your candidate account."}
          </p>

          {register ? (
            <div
              className="registration-role-selector"
              role="tablist"
              aria-label="Select registration role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "candidate"}
                className={`role-select-card ${selectedRoleTab === "candidate" ? "is-active" : ""}`}
                onClick={() => handleRoleSelect("candidate")}
              >
                <div className="role-card-top">
                  <span className="role-card-icon candidate-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                  {selectedRoleTab === "candidate" && <span className="role-active-badge">Active</span>}
                </div>
                <span className="role-card-title">Candidate / Job Seeker</span>
                <span className="role-card-desc">Find matched jobs & AI insights</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "recruiter"}
                className={`role-select-card ${selectedRoleTab === "recruiter" ? "is-active" : ""}`}
                onClick={() => handleRoleSelect("recruiter")}
              >
                <div className="role-card-top">
                  <span className="role-card-icon recruiter-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                    </svg>
                  </span>
                  {selectedRoleTab === "recruiter" && <span className="role-active-badge">Active</span>}
                </div>
                <span className="role-card-title">Recruiter / Employer</span>
                <span className="role-card-desc">Post jobs & evaluate talent</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "admin"}
                className={`role-select-card role-select-card-admin ${selectedRoleTab === "admin" ? "is-active" : ""}`}
                onClick={() => handleRoleSelect("admin")}
              >
                <div className="role-card-top">
                  <span className="role-card-icon admin-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                  </span>
                  <span className="role-restricted-badge">Restricted</span>
                </div>
                <span className="role-card-title">Administrator</span>
                <span className="role-card-desc">Restricted platform control</span>
              </button>
            </div>
          ) : (
            <div
              className="login-segmented-selector"
              role="tablist"
              aria-label="Select login role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "candidate"}
                className={`segmented-tab-btn ${selectedRoleTab === "candidate" ? "is-selected" : ""}`}
                onClick={() => handleRoleSelect("candidate")}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>Candidate</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "recruiter"}
                className={`segmented-tab-btn ${selectedRoleTab === "recruiter" ? "is-selected" : ""}`}
                onClick={() => handleRoleSelect("recruiter")}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                  <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                </svg>
                <span>Recruiter</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedRoleTab === "admin"}
                className={`segmented-tab-btn segmented-tab-admin ${selectedRoleTab === "admin" ? "is-selected" : ""}`}
                onClick={() => handleRoleSelect("admin")}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>Admin</span>
              </button>
            </div>
          )}

          {register && (
            <select
              className="sr-only"
              aria-label="Account role"
              value={form.role}
              onChange={(e) => handleRoleSelect(e.target.value)}
            >
              <option value="candidate">Job Seeker</option>
              <option value="recruiter">Recruiter</option>
            </select>
          )}

          {register && selectedRoleTab === "admin" ? (
            <div className="admin-restricted-panel" role="region" aria-label="Administrator access restricted">
              <div className="admin-restricted-icon-box" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <h2 className="admin-restricted-heading">Administrator access is restricted.</h2>
              <p className="admin-restricted-sub">Admin accounts are provisioned securely by the platform operator.</p>
              <p className="admin-restricted-notice">
                Public registration for administrator accounts is disabled to safeguard system integrity and candidate privacy. If you have been provisioned administrative access, please proceed directly to the administrator sign-in portal.
              </p>
              <div className="admin-restricted-actions">
                <Link to="/admin/login" className="button button-admin-login">
                  Proceed to Administrator Login &rarr;
                </Link>
                <div className="restricted-back-links">
                  <span>Need a public account?</span>
                  <button type="button" onClick={() => handleRoleSelect("candidate")}>Candidate / Job Seeker</button>
                  <span>&bull;</span>
                  <button type="button" onClick={() => handleRoleSelect("recruiter")}>Recruiter / Employer</button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {register && (
                <input
                  required
                  minLength="2"
                  placeholder="Full name"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              )}
              <input
                required
                type="email"
                placeholder="Email address"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <div className="password-field">
                <input
                  required
                  minLength="8"
                  type={showPassword ? "text" : "password"}
                  placeholder="Password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {loginSuccessMessage && (
                <div className="auth-success-banner" role="status">
                  {loginSuccessMessage}
                </div>
              )}

              {error && <p className="error" role="alert">{error}</p>}

              {!register && (
                <div className="forgot-password-row">
                  <button className="text-button" type="button" onClick={handleStartForgotPassword}>
                    Forgot password?
                  </button>
                </div>
              )}
              {showResetHelp && (
                <p className="reset-help">
                  Contact your SkillSphere administrator with your registered email address to reset your password securely.
                </p>
              )}

              <button
                className={`button ${!register && selectedRoleTab === "admin" ? "button-admin-theme" : ""}`}
                type="submit"
                disabled={submitting}
              >
                {submitButtonText}
              </button>
            </>
          )}

          {register ? (
            <>
              <Link to="/login">Already have an account? Log in</Link>
              {selectedRoleTab === "recruiter" && (
                <p className="reset-help">Recruiters can create and post jobs once their company profile is registered.</p>
              )}
              {selectedRoleTab === "candidate" && (
                <p className="reset-help">Administrator accounts are provisioned by the platform operator; public admin signup is disabled.</p>
              )}
            </>
          ) : (
            <>
              {selectedRoleTab === "candidate" && (
                <Link to="/register">New here? Create an account</Link>
              )}
              {selectedRoleTab === "recruiter" && (
                <>
                  <Link to="/register?role=recruiter">New employer? Create a recruiter account</Link>
                  <div className="auth-alternate-links">
                    <Link to="/login" onClick={(e) => { e.preventDefault(); handleRoleSelect("candidate"); }}>
                      Job seeker login
                    </Link>
                  </div>
                </>
              )}
              {selectedRoleTab === "admin" && (
                <>
                  <div className="auth-alternate-links">
                    <Link to="/login" onClick={(e) => { e.preventDefault(); handleRoleSelect("candidate"); }}>
                      Return to job seeker login
                    </Link>
                  </div>
                  <p className="reset-help">
                    Administrator accounts are provisioned securely by the platform operator; public admin registration is disabled.
                  </p>
                </>
              )}
            </>
          )}
        </form>
      )}
      </section>
    </main>
  );
}

function JobsPage() {
  const [jobsPage, setJobsPage] = useState({ items: [], total: 0, page: 1, pages: 0 });
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [experience, setExperience] = useState("");
  const [experienceMin, setExperienceMin] = useState("");
  const [experienceMax, setExperienceMax] = useState("");
  const [requiredSkill, setRequiredSkill] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [message, setMessage] = useState("");
  const [existingApplication, setExistingApplication] = useState(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [matchResult, setMatchResult] = useState(null);
  const [matchHistory, setMatchHistory] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [savedJobIds, setSavedJobIds] = useState([]);
  const { token, role } = useAuth();
  const navigate = useNavigate();
  const processedResumes = resumes.filter((resume) => resume.processing_status === "processed");

  const loadJobs = useCallback(async (page = 1) => {
    if (experienceMin !== "" && experienceMax !== "" && Number(experienceMin) > Number(experienceMax)) {
      setJobsPage({ items: [], total: 0, page: 1, pages: 0 });
      setMessage("Minimum experience cannot exceed maximum experience.");
      setLoadingJobs(false);
      return;
    }
    setLoadingJobs(true);
    try {
      const response = await api.get("/api/jobs", {
        params: {
          q: query || undefined,
          location: location || undefined,
          employment_type: employmentType || undefined,
          experience: experience || undefined,
          skill: requiredSkill || undefined,
          experience_min: experienceMin === "" ? undefined : Number(experienceMin),
          experience_max: experienceMax === "" ? undefined : Number(experienceMax),
          sort_by: sortBy,
          page,
          page_size: 9,
        },
      });
      setJobsPage(response.data);
      setMessage("");
    } catch (requestError) {
      setJobsPage({ items: [], total: 0, page: 1, pages: 0 });
      setMessage(requestError.response?.data?.detail || "Jobs are unavailable until the backend is running and the database is connected.");
    } finally {
      setLoadingJobs(false);
    }
  }, [query, location, employmentType, experience, experienceMin, experienceMax, requiredSkill, sortBy]);
  useEffect(() => { loadJobs(1); }, [loadJobs]);
  useEffect(() => {
    if (!token || role !== "candidate") return;
    api.get("/api/resumes/me")
      .then((response) => {
        setResumes(response.data);
        const processed = response.data.find((resume) => resume.processing_status === "processed");
        if (processed) setSelectedResumeId(String(processed.id));
      })
      .catch(() => setMessage("Unable to load your resumes. Please refresh or open your dashboard."));
  }, [token, role]);
  useEffect(() => {
    if (!token || role !== "candidate") {
      setSavedJobIds([]);
      return;
    }
    api.get("/api/candidates/saved-jobs")
      .then((response) => setSavedJobIds(response.data.map((job) => job.id)))
      .catch((requestError) => setMessage(requestError.response?.data?.detail || "Unable to load saved jobs."));
  }, [token, role]);
  useEffect(() => {
    if (!selectedResumeId) {
      setMatchHistory([]);
      return;
    }
    api.get(`/api/matches/resume/${selectedResumeId}`)
      .then((response) => setMatchHistory(response.data))
      .catch((requestError) => {
        setMatchHistory([]);
        setMessage(requestError.response?.data?.detail || "Unable to load previous resume match analyses.");
      });
  }, [selectedResumeId]);

  const apply = async (job) => {
    if (!token) {
      navigate("/login");
      return;
    }
    try {
      const response = await api.post("/api/applications", null, {
        params: {
          job_id: job.id,
          resume_id: selectedResumeId ? Number(selectedResumeId) : undefined,
        },
      });
      const scoreText = response.data?.match_score != null ? ` AI match: ${Number(response.data.match_score).toFixed(1)}%.` : "";
      const statusText = response.data?.status === "shortlisted" ? "You have been automatically shortlisted." : "";
      setMessage(`Application submitted for ${job.title}.${scoreText}${statusText}`);
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || "Unable to submit the application.");
    }
  };

  const analyzeJob = async (job) => {
    if (!token) {
      navigate("/login");
      return;
    }
    try {
      if (!selectedResumeId) {
        setMessage("Upload a resume before analyzing a job match.");
        return;
      }
      const response = await api.post(`/api/matches/resume/${selectedResumeId}/job/${job.id}`);
      setMatchResult({ jobTitle: job.title, ...response.data });
      setMatchHistory((await api.get(`/api/matches/resume/${selectedResumeId}`)).data);
      setMessage("");
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || "Unable to analyze this job.");
    }
  };

  const toggleSavedJob = async (job) => {
    if (!token) {
      navigate("/login");
      return;
    }
    if (role !== "candidate") return;
    const isSaved = savedJobIds.includes(job.id);
    try {
      if (isSaved) {
        await api.delete(`/api/candidates/saved-jobs/${job.id}`);
        setSavedJobIds((current) => current.filter((id) => id !== job.id));
        setMessage("Job removed from saved jobs.");
      } else {
        await api.put(`/api/candidates/saved-jobs/${job.id}`);
        setSavedJobIds((current) => [...current, job.id]);
        setMessage("Job saved to your list.");
      }
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || "Unable to update saved jobs.");
    }
  };

  return (
    <main className="page-content jobs-page">
      <div className="page-heading"><div><span className="eyebrow">Opportunities</span><h1>Find your next role</h1></div></div>
      <form className="search-bar" onSubmit={(event) => { event.preventDefault(); loadJobs(1); }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by job title, skill, or location" />
        <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Filter by location" />
        <input value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="Experience keywords" />
        <input type="number" min="0" max="60" value={experienceMin} onChange={(e) => setExperienceMin(e.target.value)} placeholder="Min experience (years)" />
        <input type="number" min="0" max="60" value={experienceMax} onChange={(e) => setExperienceMax(e.target.value)} placeholder="Max experience (years)" />
        <input value={requiredSkill} onChange={(e) => setRequiredSkill(e.target.value)} placeholder="Required skill" />
        <select value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} aria-label="Filter by job type">
          <option value="">All job types</option>
          <option value="full_time">Full Time</option>
          <option value="part_time">Part Time</option>
          <option value="contract">Contract</option>
          <option value="internship">Internship</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort job results">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="salary_desc">Salary: high to low</option>
          <option value="salary_asc">Salary: low to high</option>
          <option value="title_asc">Job title: A to Z</option>
        </select>
        <button className="button" type="submit">Search</button>
      </form>
      {message && <p className="info-message">{message}</p>}
      {token && processedResumes.length > 0 && (
        <label className="resume-selector">
          Resume for applications
          <select value={selectedResumeId} onChange={(event) => setSelectedResumeId(event.target.value)}>
            {processedResumes.map((resume) => (
              <option key={resume.id} value={resume.id}>{resume.original_filename}</option>
            ))}
          </select>
        </label>
      )}
      {matchResult && (
        <div className="panel match-result">
          <strong>{matchResult.jobTitle}: {matchResult.match_percentage}% match</strong>
          <p>Matched: {matchResult.matched_skills.join(", ") || "None"}</p>
          <p>Missing: {matchResult.missing_skills.join(", ") || "None"}</p>
          {matchResult.relevant_experience && <p>Experience fit: {matchResult.relevant_experience}</p>}
          {matchResult.matching_explanation && <p>{matchResult.matching_explanation}</p>}
          <p>Recommendations: {matchResult.recommendations.join(" ")}</p>
        </div>
      )}
      {matchHistory.length > 0 && (
        <section className="panel match-history">
          <h2>Recent resume matches</h2>
          {matchHistory.filter((match, index, matches) => matches.findIndex((item) => String(item.job_id) === String(match.job_id)) === index).map((match, index) => (
            <div className="match-history-row" key={`${match.job_id}-${match.created_at}-${index}`}>
              <Link to={`/jobs/${match.job_id}`}>{match.job_title} Â· {match.company}</Link>
              <strong>{match.match_percentage}%</strong>
              <span>Matched: {match.matched_skills.join(", ") || "None"}</span>
              <span>Missing: {match.missing_skills.join(", ") || "None"}</span>
            </div>
          ))}
        </section>
      )}
      <div className="job-grid">
        {jobsPage.items.map((job) => (
          <article className="panel job-card" key={job.id}>
            <span className="status">{job.employment_type.replaceAll("_", " ")}</span>
            <h2><Link to={`/jobs/${job.id}`}>{job.title}</Link></h2>
            <div className="job-company"><span className="company-avatar">{job.company.slice(0, 1).toUpperCase()}</span><div><strong>{job.company}</strong><span>{job.location || "Location not specified"}</span></div></div>
            <p className="job-posted">Posted {new Date(job.created_at).toLocaleDateString()}</p>
            <p>{formatExperience(job)} Â· {formatSalary(job)}</p>
            <p>{job.description}</p>
            <div className="chips">{job.skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
            <div className="card-actions">
              <Link className="button button-secondary" to={`/jobs/${job.id}`}>View Details</Link>
              {(!token || role === "candidate") && (
                <>
                  <button className="button" onClick={() => analyzeJob(job)}>Analyze Match</button>
                  <button className="button button-secondary" onClick={() => apply(job)}>Apply</button>
                  {role === "candidate" && <button className="button button-secondary" onClick={() => toggleSavedJob(job)}>{savedJobIds.includes(job.id) ? "Saved" : "Save job"}</button>}
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {jobsPage.pages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" disabled={jobsPage.page <= 1} onClick={() => loadJobs(jobsPage.page - 1)}>Previous</button>
          <span>Page {jobsPage.page} of {jobsPage.pages} Â· {jobsPage.total} jobs</span>
          <button className="button button-secondary" disabled={jobsPage.page >= jobsPage.pages} onClick={() => loadJobs(jobsPage.page + 1)}>Next</button>
        </div>
      )}
      {loadingJobs && <p className="loading-message" role="status">Loading jobs...</p>}
      {!loadingJobs && !jobsPage.items.length && !message && (
        <div className="panel empty-state">
          <h2>{query ? "No matching jobs found" : "No published jobs yet"}</h2>
          <p>{query
            ? "Try another title, skill, or location."
            : "Recruiters can post jobs after their company is approved. Approved jobs will appear here after admin publication."}</p>
        </div>
      )}
    </main>
  );
}

function formatExperience(job) {
  if (job.experience_min == null && job.experience_max == null) return "Experience not specified";
  if (job.experience_min == null) return `Up to ${job.experience_max} years`;
  if (job.experience_max == null) return `${job.experience_min}+ years`;
  return `${job.experience_min}â€“${job.experience_max} years`;
}

function formatSalary(job) {
  if (job.salary_min == null && job.salary_max == null) return "Salary not specified";
  const currency = job.salary_currency || "USD";
  const minimum = job.salary_min == null ? null : new Intl.NumberFormat(undefined, { style: "currency", currency }).format(job.salary_min);
  const maximum = job.salary_max == null ? null : new Intl.NumberFormat(undefined, { style: "currency", currency }).format(job.salary_max);
  if (!minimum) return `Up to ${maximum}`;
  if (!maximum) return `From ${minimum}`;
  return `${minimum} - ${maximum}`;
}
function AnalyticsChart({ title, data, color }) {
  const maximum = Math.max(1, ...data.map((item) => item.count));
  return (
    <section className="panel analytics-panel">
      <div className="section-heading">
        <div><span className="eyebrow">Last 14 days</span><h2>{title}</h2></div>
        <span className="chart-total">{data.reduce((total, item) => total + item.count, 0)} total</span>
      </div>
      <div className={`chart-bars ${color}`} role="img" aria-label={`${title} over the last 14 days`}>
        {data.map((item) => (
          <div className="chart-bar-group" key={item.date} title={`${item.date}: ${item.count}`}>
            <span className="chart-value">{item.count || ""}</span>
            <span className="chart-bar" style={{ "--bar-height": `${Math.max(4, (item.count / maximum) * 100)}%` }} />
            <span className="chart-date">{item.date.slice(5)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function AnimatedNumber({ value }) {
  const [displayNumber, setDisplayNumber] = useState(0);
  const target = Number(value) || 0;

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplayNumber(target);
      return undefined;
    }
    let frame;
    const startedAt = performance.now();
    const duration = 700;
    const animate = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      setDisplayNumber(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return <strong>{displayNumber}</strong>;
}

function ApplicationProgress({ status }) {
  const stages = [
    ["applied", "Applied"],
    ["under_review", "Under review"],
    ["shortlisted", "Shortlisted"],
    ["interview", "Interview"],
    ["selected", "Selected"],
  ];
  const normalizedStatus = status === "interview_scheduled" ? "interview" : status;
  const completedStage = ["accepted", "hired"].includes(normalizedStatus)
    ? stages.length - 1
    : normalizedStatus === "screening" ? 1 : stages.findIndex(([value]) => value === normalizedStatus);
  const terminalStatus = ["rejected", "withdrawn"].includes(status);

  return (
    <div className={`application-progress${terminalStatus ? " is-terminal" : ""}`} aria-label={`Application progress: ${status.replaceAll("_", " ")}`}>
      {terminalStatus
        ? <span className={`table-status ${status === "rejected" ? "status-rejected" : "status-closed"}`}>{status}</span>
        : stages.map(([value, label], index) => (
          <div className={`progress-step${index <= completedStage ? " is-complete" : ""}`} key={value}>
            <span className="progress-dot" />
            <span>{label}</span>
          </div>
        ))}
      {!terminalStatus && ["accepted", "hired"].includes(status) && (
        <span className="table-status status-active">{status === "hired" ? "Hired (legacy)" : "Accepted"}</span>
      )}
    </div>
  );
}

function JobDetailPage() {
  const { jobId } = useParams();
  const { token, role } = useAuth();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState("");
  const [match, setMatch] = useState(null);
  const [message, setMessage] = useState("");
  const [existingApplication, setExistingApplication] = useState(null);

  useEffect(() => {
    api.get(`/api/jobs/${jobId}`)
      .then((response) => setJob(response.data))
      .catch((requestError) => setMessage(requestError.response?.data?.detail || "Unable to load this job."))
      .finally(() => setLoadingJob(false));
  }, [jobId]);
  useEffect(() => {
    if (!token || role !== "candidate") return;
    api.get("/api/resumes/me")
      .then((response) => {
        const processedResumes = response.data.filter((resume) => resume.processing_status === "processed");
        setResumes(processedResumes);
        if (processedResumes.length) setResumeId(String(processedResumes[0].id));
      })
      .catch((requestError) => setMessage(requestError.response?.data?.detail || "Unable to load your resumes."));
  }, [token, role]);

  useEffect(() => {
    if (!token || role !== "candidate") {
      setExistingApplication(null);
      return;
    }
    api.get("/api/applications/me")
      .then((response) => {
        const found = response.data.find(
          (item) => String(item.job_id) === String(jobId) && item.status !== "withdrawn"
        );
        setExistingApplication(found || null);
      })
      .catch((error) => console.error("Unable to check existing application:", error));
  }, [token, role, jobId]);

  const apply = async () => {
    if (existingApplication) return;
    if (!token) {
      navigate("/login");
      return;
    }
    try {
      const response = await api.post("/api/applications", null, {
        params: { job_id: job.id, resume_id: resumeId ? Number(resumeId) : undefined },
      });
      const scoreInfo = response.data?.match_score != null ? ` AI match score: ${Number(response.data.match_score).toFixed(1)}%.` : "";
      const shortlistInfo = response.data?.status === "shortlisted" ? " Automatically shortlisted!" : "";
      setMessage(`Application submitted successfully.${scoreInfo}${shortlistInfo}`);
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || "Unable to submit the application.");
    }
  };

  const analyze = async () => {
    if (!token) {
      navigate("/login");
      return;
    }
    if (!resumeId) {
      setMessage("Upload and process a resume before analyzing this job.");
      return;
    }
    try {
      const response = await api.post(`/api/matches/resume/${resumeId}/job/${job.id}`);
      setMatch(response.data);
      setMessage("");
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || "Unable to analyze this job.");
    }
  };

  return (
    <main className="page-content">
      <Link to="/jobs" className="back-link">â† Back to Jobs</Link>

      {message && <p className="info-message" role="status">{message}</p>}
      {message && <p className="info-message">{message}</p>}
      {loadingJob && <p className="loading-message" role="status">Loading job details...</p>}
      {job && (
        <article className="panel job-detail">
          <span className="status">{job.employment_type.replaceAll("_", " ")}</span>
          <h1>{job.title}</h1>
          <p className="job-detail-company">{job.company} Â· {job.location || "Location not specified"}</p>
          <div className="job-facts">
            <span>{formatExperience(job)}</span>
            <span>{formatSalary(job)}</span>
            <span>Posted {new Date(job.created_at).toLocaleDateString()}</span>
          </div>
          <h2>About this role</h2>
          <p className="job-description">{job.description}</p>
          <h2>Required skills</h2>
          <div className="chips">{job.skills.length ? job.skills.map((skill) => <span key={skill}>{skill}</span>) : <span>See job description</span>}</div>
          {token && role === "candidate" && resumes.length > 0 && (
            <label className="resume-selector">
              Resume
              <select value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
                {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_filename}</option>)}
              </select>
            </label>
          )}
          {(!token || role === "candidate") && (
            <div className="card-actions">
              <button className="button" onClick={apply} disabled={!!existingApplication}>{existingApplication ? "Already Applied" : "Apply Now"}</button>
              <button className="button button-secondary" onClick={analyze}>Analyze Resume Match</button>
            </div>
          )}
          {match && (
            <section className="match-result">
              <h2>{match.match_percentage}% skills match</h2>
              <p><strong>Matched:</strong> {match.matched_skills.join(", ") || "None"}</p>
              <p><strong>Missing:</strong> {match.missing_skills.join(", ") || "None"}</p>
              {match.relevant_experience && <p><strong>Experience:</strong> {match.relevant_experience}</p>}
              {match.matching_explanation && <p>{match.matching_explanation}</p>}
              <p><strong>Recommendations:</strong> {match.recommendations.join(" ")}</p>
            </section>
          )}
        </article>
      )}
    </main>
  );
}

function Dashboard({ role }) {
  const navigate = useNavigate();
  const { token, role: sessionRole, fullName, userId, logout } = useAuth();
  const [currentUserId, setCurrentUserId] = useState(userId ? Number(userId) : null);
  const [profile, setProfile] = useState(null);
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [openGroups, setOpenGroups] = useState({
    candCareer: true,
    candEvaluations: true,
    candProfile: true,
    candSupport: true,
    recHiring: true,
    recSourcing: true,
    recAssessments: true,
    recTools: true,
    adminOverview: true,
    adminModeration: true,
    adminMonitoring: true,
    adminTools: true,
  });

  const toggleGroup = (key) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [activeRecruiterSection, setActiveRecruiterSection] = useState(() => {
    return typeof window !== "undefined" && window.location.hash ? window.location.hash : "#recruiter-overview";
  });
  const [activeCandidateSection, setActiveCandidateSection] = useState(() => {
    return typeof window !== "undefined" && window.location.hash ? window.location.hash : "#candidate-dashboard";
  });
  const [activeAdminSection, setActiveAdminSection] = useState(() => {
    return typeof window !== "undefined" && window.location.hash ? window.location.hash : "#admin-overview";
  });

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash) {
        setActiveRecruiterSection(window.location.hash);
        setActiveCandidateSection(window.location.hash);
        setActiveAdminSection(window.location.hash);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const [adminJobs, setAdminJobs] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [createRecruiterModalOpen, setCreateRecruiterModalOpen] = useState(false);
  const [adminCompanies, setAdminCompanies] = useState([]);
  const [adminTrends, setAdminTrends] = useState({ registrations: [], applications: [] });
  const [assessmentRecordings, setAssessmentRecordings] = useState([]);
  const [activeRecording, setActiveRecording] = useState(null);
  const [recordingPlaybackLoading, setRecordingPlaybackLoading] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [recruiterStats, setRecruiterStats] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [userPage, setUserPage] = useState(1);
  const [jobSearch, setJobSearch] = useState("");
  const [jobStatusFilter, setJobStatusFilter] = useState("");
  const [jobCompanyFilter, setJobCompanyFilter] = useState("");
  const [jobPage, setJobPage] = useState(1);
  const [message, setMessage] = useState("");
  const [existingApplication, setExistingApplication] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [profileDraft, setProfileDraft] = useState({
    full_name: "", contact_email: "", phone: "", headline: "", education: "", experience: "",
    projects: "", certifications: "", location: "", summary: "", skills: "", languages: "",
    linkedin_url: "", portfolio_url: "",
  });
  const [resumeFile, setResumeFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [companyDraft, setCompanyDraft] = useState({ name: "", description: "", website: "", location: "" });
  const [jobDraft, setJobDraft] = useState({
    title: "", description: "", location: "", employment_type: "full_time",
    experience_min: "", experience_max: "", salary_min: "", salary_max: "",
    salary_currency: "USD", skills: "",
  });
  const [editingJobId, setEditingJobId] = useState(null);

  // Recruiter ATS state
  const [applicants, setApplicants] = useState([]);
  const [applicantsLoading, setApplicantsLoading] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [applicantSkill, setApplicantSkill] = useState("");
  const [applicantExperience, setApplicantExperience] = useState("");
  const [applicantSearch, setApplicantSearch] = useState("");
  const [applicantStatusFilter, setApplicantStatusFilter] = useState("");
  const [applicantSortBy, setApplicantSortBy] = useState("newest");
  const [selectedApplicantDetail, setSelectedApplicantDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [applicantActionBusy, setApplicantActionBusy] = useState(false);
  const [recruiterAssessments, setRecruiterAssessments] = useState([]);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignInitialIds, setAssignInitialIds] = useState([]);
  const [resultsRefreshSignal, setResultsRefreshSignal] = useState(0);
  const [candidateInterviews, setCandidateInterviews] = useState([]);
  const [candidateAssessments, setCandidateAssessments] = useState([]);
  const [decisionModalState, setDecisionModalState] = useState(null);
  const [interviewModalState, setInterviewModalState] = useState(null);
  const [interviewRefreshSignal, setInterviewRefreshSignal] = useState(0);
  const [retryingCardNotifId, setRetryingCardNotifId] = useState(null);

  const [editingResumeId, setEditingResumeId] = useState(null);
  const [resumeDraft, setResumeDraft] = useState({});
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardZoom, setDashboardZoom] = useState(100);
  const [proctoringEvents, setProctoringEvents] = useState([]);
  const [launchingAssessmentId, setLaunchingAssessmentId] = useState(null);

  // Enterprise transformation state
  const [selectedCandidate360Id, setSelectedCandidate360Id] = useState(null);
  const [scorecardModalState, setScorecardModalState] = useState(null);
  const [proctoringEvidenceModalState, setProctoringEvidenceModalState] = useState(null);
  const [selectedApplicationIdForOffers, setSelectedApplicationIdForOffers] = useState(null);

  const clearFeedback = useCallback(() => {
    setMessage("");
    setErrorMessage("");
  }, []);

  const handleCandidateLaunchAssessment = async (item) => {
    const launchToken = item.assessment_token || item.launch_token;
    const type = item.assessment_type || "mcq";
    if (launchToken) {
      if (type === "video") {
        navigate(`/video-assessment/${launchToken}`);
      } else {
        navigate(`/assessment/${launchToken}`);
      }
      return;
    }
    const appId = item.application_id || item.id;
    setLaunchingAssessmentId(item.id || item.assignment_id);
    clearFeedback();
    try {
      const res = await api.get(`/api/assessments/application/${appId}/token`);
      if (res.data?.token) {
        if (res.data.assessment_type === "video") {
          navigate(`/video-assessment/${res.data.token}`);
        } else {
          navigate(`/assessment/${res.data.token}`);
        }
      } else {
        setErrorMessage("Assessment link is currently unavailable. Please check your registered email.");
      }
    } catch (launchErr) {
      const msg = await parseApiError(
        launchErr,
        "Unable to start assessment. Please check your registered email or contact support."
      );
      setErrorMessage(msg);
    } finally {
      setLaunchingAssessmentId(null);
    }
  };

  const handleChildFeedback = useCallback((feedback, isError = false) => {
    if (typeof feedback === "object" && feedback !== null) {
      if (feedback.error) {
        setMessage("");
        setErrorMessage(feedback.error);
      } else if (feedback.success) {
        setErrorMessage("");
        setMessage(feedback.success);
      }
      return;
    }
    if (isError) {
      setMessage("");
      setErrorMessage(feedback);
    } else {
      setErrorMessage("");
      setMessage(feedback);
    }
  }, []);

  const applyCandidateProfile = (candidate) => {
    setProfile(candidate);
    setProfileDraft({
      full_name: candidate.full_name || "",
      contact_email: candidate.contact_email || "",
      phone: sanitizeDisplayText(candidate.phone),
      headline: sanitizeDisplayText(candidate.headline),
      education: sanitizeDisplayText(candidate.education),
      experience: sanitizeDisplayText(candidate.experience),
      projects: sanitizeDisplayText(candidate.projects),
      certifications: sanitizeDisplayText(candidate.certifications),
      location: sanitizeDisplayText(candidate.location),
      summary: sanitizeDisplayText(candidate.summary),
      skills: candidate.skills?.join(", ") || "",
      languages: candidate.languages?.join(", ") || "",
      linkedin_url: candidate.linkedin_url || "",
      portfolio_url: candidate.portfolio_url || "",
    });
  };

  const openRecordingPlayback = async (recordingId) => {
    setRecordingPlaybackLoading(recordingId);
    setActiveRecording(null);
    try {
      const response = await api.get(`/api/admin/assessment-recordings/${recordingId}/playback`);
      setActiveRecording({ id: recordingId, url: response.data.playback_url });
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to load recording playback."));
    } finally {
      setRecordingPlaybackLoading(null);
    }
  };
  useEffect(() => {
    if (!token || sessionRole !== role) return;
    const load = async () => {
      setDashboardLoading(true);
      try {
        if (role === "candidate") {
          const [candidate, applications, resumes, savedJobs, interviewsRes, assessmentsRes] = await Promise.all([
            api.get("/api/candidates/me"),
            api.get("/api/applications/me"),
            api.get("/api/resumes/me"),
            api.get("/api/candidates/saved-jobs"),
            api.get("/api/candidates/interviews").catch(() => ({ data: [] })),
            api.get("/api/assessments/my").catch(() => ({ data: [] })),
          ]);
          setProfile(candidate.data);
          setItems({
            applications: applications.data,
            resumes: resumes.data,
            savedJobs: savedJobs.data,
          });
          setCandidateInterviews(Array.isArray(interviewsRes?.data) ? interviewsRes.data : []);
          setCandidateAssessments(Array.isArray(assessmentsRes?.data) ? assessmentsRes.data : []);
          setProfileDraft({
            full_name: candidate.data.full_name || "",
            contact_email: candidate.data.contact_email || "",
            phone: sanitizeDisplayText(candidate.data.phone),
            headline: sanitizeDisplayText(candidate.data.headline),
            education: sanitizeDisplayText(candidate.data.education),
            experience: sanitizeDisplayText(candidate.data.experience),
            projects: sanitizeDisplayText(candidate.data.projects),
            certifications: sanitizeDisplayText(candidate.data.certifications),
            location: sanitizeDisplayText(candidate.data.location),
            summary: sanitizeDisplayText(candidate.data.summary),
            skills: candidate.data.skills?.join(", ") || "",
            languages: candidate.data.languages?.join(", ") || "",
            linkedin_url: candidate.data.linkedin_url || "",
            portfolio_url: candidate.data.portfolio_url || "",
          });
        } else if (role === "recruiter") {
          const [jobsRes, recruiterStatsResponse, proctoringEventsResponse, companyRes] = await Promise.all([
            api.get("/api/recruiters/jobs").catch(() => ({ data: [] })),
            api.get("/api/recruiters/stats").catch(() => ({ data: null })),
            api.get("/api/recruiter/proctoring-events").catch(() => ({ data: { items: [] } })),
            api.get("/api/companies/me").catch(() => ({ data: null })),
          ]);
          setItems(Array.isArray(jobsRes.data) ? jobsRes.data : []);
          setRecruiterStats(recruiterStatsResponse.data || null);
          setProctoringEvents(proctoringEventsResponse.data?.items || []);
          if (companyRes.data) {
            setProfile(companyRes.data);
            setCompanyDraft(companyRes.data);
          } else {
            setProfile(null);
            setCompanyDraft({ name: "", website: "", description: "" });
          }
        } else {
          const [statsResponse, jobsResponse, usersResponse, companiesResponse, trendsResponse, identityResponse, proctoringEventsResponse, recordingsResponse] = await Promise.all([
            api.get("/api/admin/stats"),
            api.get("/api/admin/jobs"),
            api.get("/api/admin/users"),
            api.get("/api/admin/companies"),
            api.get("/api/admin/analytics/trends"),
            api.get("/api/auth/me"),
            api.get("/api/admin/proctoring-events").catch(() => ({ data: { items: [] } })),
            api.get('/api/admin/assessment-recordings').catch(() => ({ data: { items: [] } })),
          ]);
          setProctoringEvents(proctoringEventsResponse.data?.items || []);
          setAssessmentRecordings(recordingsResponse.data?.items || []);
          setStats(statsResponse.data);
          setAdminJobs(jobsResponse.data);
          setAdminUsers(usersResponse.data);
          setAdminCompanies(companiesResponse.data);
          setAdminTrends(trendsResponse.data);
          setCurrentUserId(identityResponse.data.id);
          try {
            const sysRes = await api.get("/api/admin/system-status");
            setSystemStatus(sysRes.data);
          } catch {
            // Optional when mocked in unit tests
          }
        }
      } catch (requestError) {
        setErrorMessage(await parseApiError(requestError, "Unable to load dashboard data."));
      } finally {
        setDashboardLoading(false);
      }
    };
    load();
  }, [role, sessionRole, token]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    clearFeedback();
    try {
      await api.put("/api/candidates/me", {
        ...profileDraft,
        contact_email: profileDraft.contact_email || null,
        skills: profileDraft.skills.split(",").map((skill) => skill.trim()).filter(Boolean),
        languages: profileDraft.languages.split(",").map((language) => language.trim()).filter(Boolean),
      });
      const candidate = await api.get("/api/candidates/me");
      setProfile(candidate.data);
      setMessage("Profile saved successfully.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to save the profile."));
    } finally {
      setSaving(false);
    }
  };

  const uploadResume = async (event) => {
    event.preventDefault();
    clearFeedback();
    if (!resumeFile) {
      setErrorMessage("Please select a PDF, DOC, DOCX, JPG, JPEG, or PNG resume first.");
      return;
    }
    const ext = `.${(resumeFile.name.split(".").pop() || "").toLowerCase()}`;
    if (!ALLOWED_RESUME_MIME_TYPES.has(resumeFile.type) && ![".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"].includes(ext)) {
      setErrorMessage("The selected file must be a PDF, DOC, DOCX, JPG, JPEG, or PNG.");
      return;
    }
    if (resumeFile.size > 10 * 1024 * 1024) {
      setErrorMessage("Resume must not exceed 10 MB.");
      return;
    }
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("file", resumeFile);
      await api.post("/api/resumes/upload", formData, {
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
          }
        },
      });
      const resumes = await api.get("/api/resumes/me");
      setItems((current) => ({ ...current, resumes: resumes.data }));
      setResumeFile(null);
      setUploadProgress(0);
      event.target.reset();
      const newResume = resumes.data[0];
      setMessage(newResume.processing_status === "processed"
        ? "Resume uploaded and processed successfully."
        : newResume.processing_error || "Resume processing failed.");
    } catch (requestError) {
      const uploadError = await parseApiError(requestError, "Unable to upload the resume.");
      try {
        const resumes = await api.get("/api/resumes/me");
        setItems((current) => ({ ...current, resumes: resumes.data }));
        setErrorMessage(uploadError);
      } catch {
        setErrorMessage(`${uploadError} Also could not refresh the resume list.`);
      }
    } finally {
      setSaving(false);
      setUploadProgress(0);
    }
  };

  const saveCompany = async (event) => {
    event.preventDefault();
    setSaving(true);
    clearFeedback();
    try {
      await api[profile ? "put" : "post"]("/api/companies", companyDraft);
      setProfile((await api.get("/api/companies/me")).data);
      setMessage("Company profile saved successfully.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to save company profile."));
    } finally {
      setSaving(false);
    }
  };

  const downloadResume = async (resume) => {
    clearFeedback();
    if (!resume?.id) {
      setErrorMessage("No resume file is attached to this application.");
      return;
    }
    try {
      const response = await api.get(`/api/resumes/${resume.id}/download`, { responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = resume.original_filename || "resume.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setMessage(`Downloading ${resume.original_filename || "resume"}...`);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to download resume."));
    }
  };

  const deleteResume = async (resume) => {
    if (!window.confirm(`Delete "${resume.original_filename}"?`)) return;
    clearFeedback();
    try {
      await api.delete(`/api/resumes/${resume.id}`);
      setItems((current) => ({
        ...current,
        resumes: current.resumes.filter((item) => item.id !== resume.id),
      }));
      setMessage("Resume deleted.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to delete this resume."));
    }
  };

  const removeSavedJob = async (job) => {
    clearFeedback();
    try {
      await api.delete(`/api/candidates/saved-jobs/${job.id}`);
      setItems((current) => ({
        ...current,
        savedJobs: (current.savedJobs || []).filter((item) => item.id !== job.id),
      }));
      setMessage("Job removed from saved jobs.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to remove saved job."));
    }
  };

  const reviewResume = async (resume, extractedData) => {
    clearFeedback();
    try {
      const data = {
        ...extractedData,
        email: extractedData.email || null,
        skills: extractedData.skills.split(",").map((skill) => skill.trim()).filter(Boolean),
        languages: extractedData.languages.split(",").map((language) => language.trim()).filter(Boolean),
      };
      await api.patch(`/api/resumes/${resume.id}/review`, data);
      const candidate = await api.get("/api/candidates/me");
      applyCandidateProfile(candidate.data);
      setItems((current) => ({
        ...current,
        resumes: current.resumes.map((item) => item.id === resume.id
          ? { ...item, extracted_data: data, is_reviewed: true }
          : item),
      }));
      setEditingResumeId(null);
      setMessage("Resume review saved.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to review resume."));
    }
  };

  const createJob = async (event) => {
    event.preventDefault();
    clearFeedback();
    if (
      jobDraft.experience_min !== "" &&
      jobDraft.experience_max !== "" &&
      Number(jobDraft.experience_min) > Number(jobDraft.experience_max)
    ) {
      setErrorMessage("Minimum experience cannot exceed maximum experience.");
      return;
    }
    if (
      jobDraft.salary_min !== "" &&
      jobDraft.salary_max !== "" &&
      Number(jobDraft.salary_min) > Number(jobDraft.salary_max)
    ) {
      setErrorMessage("Minimum salary cannot exceed maximum salary.");
      return;
    }
    if ((jobDraft.salary_min || jobDraft.salary_max) && !/^[A-Z]{3}$/.test(jobDraft.salary_currency)) {
      setErrorMessage("Enter a three-letter currency code, for example INR or USD.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...jobDraft,
        experience_min: jobDraft.experience_min === "" ? null : Number(jobDraft.experience_min),
        experience_max: jobDraft.experience_max === "" ? null : Number(jobDraft.experience_max),
        salary_min: jobDraft.salary_min === "" ? null : Number(jobDraft.salary_min),
        salary_max: jobDraft.salary_max === "" ? null : Number(jobDraft.salary_max),
        salary_currency: jobDraft.salary_min || jobDraft.salary_max ? jobDraft.salary_currency : null,
        skills: jobDraft.skills.split(",").map((skill) => skill.trim()).filter(Boolean),
      };
      if (editingJobId) {
        await api.put(`/api/recruiters/jobs/${editingJobId}`, payload);
      } else {
        await api.post("/api/recruiters/jobs", payload);
      }
      setItems((await api.get("/api/recruiters/jobs")).data);
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
      setJobDraft({
        title: "", description: "", location: "", employment_type: "full_time",
        experience_min: "", experience_max: "", salary_min: "", salary_max: "",
        salary_currency: "USD", skills: "",
      });
      setMessage(editingJobId
        ? "Job updated. Changes to a published job require admin approval."
        : "Job posted for admin approval.");
      setEditingJobId(null);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to create job."));
    } finally {
      setSaving(false);
    }
  };

  const loadApplicants = async (jobId = selectedJobId, overrides = {}) => {
    const targetJobId = jobId === "all" ? "" : jobId;
    setApplicantsLoading(true);
    clearFeedback();
    try {
      const params = {
        q: overrides.q !== undefined ? (overrides.q || undefined) : (applicantSearch || undefined),
        skill: overrides.skill !== undefined ? (overrides.skill || undefined) : (applicantSkill || undefined),
        experience: overrides.experience !== undefined ? (overrides.experience || undefined) : (applicantExperience || undefined),
        status: overrides.status !== undefined ? (overrides.status || undefined) : (applicantStatusFilter || undefined),
        sort_by: overrides.sort_by || applicantSortBy || "newest",
      };
      const endpoint = targetJobId
        ? `/api/recruiters/jobs/${targetJobId}/applicants`
        : "/api/recruiter/applicants";
      const response = await api.get(endpoint, { params });
      setApplicants(response.data);
      setSelectedJobId(targetJobId ? String(targetJobId) : "all");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to load applicants."));
    } finally {
      setApplicantsLoading(false);
    }
  };

  const resetApplicantFilters = () => {
    setApplicantSearch("");
    setApplicantSkill("");
    setApplicantExperience("");
    setApplicantStatusFilter("");
    setApplicantSortBy("newest");
    loadApplicants(selectedJobId || "all", {
      q: "",
      skill: "",
      experience: "",
      status: "",
      sort_by: "newest",
    });
  };

  const openCandidateProfile = async (applicationId) => {
    clearFeedback();
    setDetailLoading(true);
    const preview = applicants.find((a) => a.id === applicationId) || null;
    setSelectedApplicantDetail(preview);
    try {
      const response = await api.get(`/api/recruiter/applicants/${applicationId}`);
      setSelectedApplicantDetail(response.data);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to load full candidate profile."));
    } finally {
      setDetailLoading(false);
    }
  };

  const openAssignModal = async (initialIds = []) => {
    setAssignInitialIds(initialIds);
    if (!selectedJobId && !applicants.length) {
      await loadApplicants("all");
    }
    setAssignModalOpen(true);
  };

  const triggerApplicantMatch = async (applicationId) => {
    clearFeedback();
    setApplicantActionBusy(true);
    try {
      const response = await api.post(`/api/recruiter/applicants/${applicationId}/match`, null, {
        params: { force_refresh: true },
      });
      const updatedApplicant = response.data.applicant;
      setApplicants((current) =>
        current.map((item) => (item.id === applicationId ? { ...item, ...updatedApplicant } : item))
      );
      if (selectedApplicantDetail?.id === applicationId) {
        setSelectedApplicantDetail(updatedApplicant);
      }
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
      const invErr = response.data?.invitation?.error;
      if (invErr) {
        setMessage(`Match evaluated (${Number(response.data.match_score).toFixed(1)}%). ${response.data.shortlist_note || ""}`);
        setErrorMessage(`Assessment email not sent: ${invErr}`);
      } else {
        setMessage(`AI match updated (${Number(response.data.match_score).toFixed(1)}%). ${response.data.shortlist_note || ""}`);
      }
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to evaluate AI match."));
    } finally {
      setApplicantActionBusy(false);
    }
  };

  const triggerBatchMatch = async () => {
    if (!selectedJobId || selectedJobId === "all") {
      setErrorMessage("Select a specific job posting to batch-evaluate its applicants.");
      return;
    }
    clearFeedback();
    setApplicantActionBusy(true);
    try {
      const res = await api.post(`/api/recruiter/jobs/${selectedJobId}/match-all`, null, {
        params: { force_refresh: false },
      });
      await loadApplicants(selectedJobId);
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
      setMessage(
        `Evaluated ${res.data.processed} applicant(s). Auto-shortlisted: ${res.data.auto_shortlisted}. Select shortlisted candidates and click "Assign Assessment" when ready.`
      );
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to batch-evaluate applicants."));
    } finally {
      setApplicantActionBusy(false);
    }
  };

  const editJob = (job) => {
    setEditingJobId(job.id);
    setJobDraft({
      title: job.title,
      description: job.description,
      location: job.location || "",
      employment_type: job.employment_type,
      experience_min: job.experience_min ?? "",
      experience_max: job.experience_max ?? "",
      salary_min: job.salary_min ?? "",
      salary_max: job.salary_max ?? "",
      salary_currency: job.salary_currency || "USD",
      skills: job.skills.join(", "),
    });
  };

  const updateRecruiterJobStatus = async (job, statusValue) => {
    clearFeedback();
    try {
      await api.patch(`/api/recruiters/jobs/${job.id}/status`, null, { params: { status_value: statusValue } });
      setItems((current) => current.map((item) => item.id === job.id ? { ...item, status: statusValue } : item));
      setMessage(statusValue === "closed" ? "Job posting closed." : "Job posting reopened.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to update job posting."));
    }
  };

  const deleteRecruiterJob = async (job) => {
    if (!window.confirm(`Delete "${job.title}"? This cannot be undone.`)) return;
    clearFeedback();
    try {
      await api.delete(`/api/recruiters/jobs/${job.id}`);
      setItems((current) => current.filter((item) => item.id !== job.id));
      setMessage("Job deleted.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to delete this job."));
    }
  };

  const withdrawApplication = async (application) => {
    if (!window.confirm(`Withdraw your application for "${application.job}"?`)) return;
    clearFeedback();
    try {
      await api.delete(`/api/applications/${application.id}`);
      setItems((current) => ({
        ...current,
        applications: current.applications.map((item) =>
          item.id === application.id ? { ...item, status: "withdrawn" } : item),
      }));
      setMessage("Application withdrawn.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to withdraw this application."));
    }
  };

  const updateApplicantStatus = async (applicationId, statusValue) => {
    if (statusValue === "rejected" && !window.confirm("Mark this applicant as Rejected?")) {
      return;
    }
    clearFeedback();
    setApplicantActionBusy(true);
    try {
      const response = await api.put(`/api/applications/${applicationId}/status`, { status: statusValue });
      setApplicants((current) =>
        current.map((applicant) =>
          applicant.id === applicationId
            ? {
                ...applicant,
                status: response.data.status,
                shortlist_source: response.data.shortlist_source,
                manual_status_override: response.data.manual_status_override,
                status_history: response.data.status_history || applicant.status_history,
              }
            : applicant
        )
      );
      if (selectedApplicantDetail?.id === applicationId) {
        setSelectedApplicantDetail((prev) =>
          prev
            ? {
                ...prev,
                status: response.data.status,
                shortlist_source: response.data.shortlist_source,
                manual_status_override: response.data.manual_status_override,
                status_history: response.data.status_history || prev.status_history,
              }
            : prev
        );
      }
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
      setMessage(`Application status updated to ${formatStatusLabel(statusValue)}.`);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to update application."));
    } finally {
      setApplicantActionBusy(false);
    }
  };

  const handleDecisionCompleted = async (result) => {
    const targetId = result?.application_id || result?.id || result?.applicant?.id;
    const updatedApplicant = result?.applicant;
    if (targetId) {
      const mergeDecisionFields = (prev) => ({
        ...prev,
        ...(updatedApplicant || {}),
        status: result.status ?? updatedApplicant?.status ?? prev.status,
        decision_reason: result.decision_reason ?? updatedApplicant?.decision_reason ?? prev.decision_reason,
        decision_note: result.decision_note ?? updatedApplicant?.decision_note ?? prev.decision_note,
        decided_at: result.decided_at ?? updatedApplicant?.decided_at ?? prev.decided_at,
        decided_by_user_id: result.decided_by_user_id ?? updatedApplicant?.decided_by_user_id ?? prev.decided_by_user_id,
        shortlist_source: result.shortlist_source ?? updatedApplicant?.shortlist_source ?? prev.shortlist_source,
        manual_status_override: result.manual_status_override ?? updatedApplicant?.manual_status_override ?? prev.manual_status_override,
        status_history: result.status_history || updatedApplicant?.status_history || prev.status_history,
        latest_email_notification: result.notification || updatedApplicant?.latest_email_notification || prev.latest_email_notification,
      });
      setApplicants((current) =>
        current.map((applicant) => (applicant.id === targetId ? mergeDecisionFields(applicant) : applicant))
      );
      if (selectedApplicantDetail?.id === targetId) {
        setSelectedApplicantDetail((prev) => (prev ? mergeDecisionFields(prev) : prev));
      }
    }
    try {
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
    } catch {
      // Non-blocking refresh after committed decision.
    }
    setInterviewRefreshSignal((n) => n + 1);
    clearFeedback();
    const resolvedStatus = result?.status || updatedApplicant?.status || "updated";
    const statusText = result?.decision_changed === false
      ? `Candidate status remains ${formatStatusLabel(resolvedStatus)}.`
      : `Candidate status updated to ${formatStatusLabel(resolvedStatus)}.`;
    const sentSuffix = result?.notification_status === "sent" ? " Candidate email sent." : "";
    setMessage(`${statusText}${sentSuffix}`);
    if (result?.notification_status === "failed" || result?.notification?.status === "failed") {
      const detail = result?.notification?.error_message || "SMTP delivery failed.";
      setErrorMessage(`Decision saved, but email notification failed (${detail}). Retry from Email Logs.`);
    }
  };

  const handleInterviewCompleted = async (result, mode) => {
    const interviewObj = result?.interview || result;
    const appId = interviewObj?.application_id;
    const appStatus = interviewObj?.application_status;

    setInterviewRefreshSignal((n) => n + 1);
    if (selectedJobId) {
      await loadApplicants(selectedJobId);
    } else if (appId && appStatus) {
      setApplicants((current) =>
        current.map((item) =>
          item.id === appId
            ? {
                ...item,
                status: appStatus,
                latest_email_notification: result?.notification || item.latest_email_notification,
              }
            : item
        )
      );
    }
    if (selectedApplicantDetail?.id && appId === selectedApplicantDetail.id && appStatus) {
      setSelectedApplicantDetail((prev) =>
        prev ? { ...prev, status: appStatus } : prev
      );
    }
    try {
      setRecruiterStats((await api.get("/api/recruiters/stats")).data);
    } catch {
      // Non-blocking refresh.
    }
    clearFeedback();
    const labels = {
      schedule: "Interview scheduled successfully.",
      reschedule:
        result?.changed === false
          ? "No changes detected on interview."
          : result?.rescheduled === false
            ? "Internal interview details updated."
            : "Interview rescheduled successfully.",
      cancel: "Interview cancelled.",
      feedback: "Interview feedback and outcome saved.",
    };
    const sentSuffix = result?.notification_status === "sent" ? " Candidate email sent." : "";
    setMessage(`${labels[mode] || "Interview updated."}${sentSuffix}`);
    if (result?.notification_status === "failed" || result?.notification?.status === "failed") {
      const detail = result?.notification?.error_message || "SMTP delivery failed.";
      setErrorMessage(`Interview saved, but email notification failed (${detail}). Retry from Email Logs.`);
    }
  };

  const handleRetryCardNotification = async (notificationId) => {
    if (!notificationId || retryingCardNotifId === notificationId) return;
    setRetryingCardNotifId(notificationId);
    try {
      const res = await api.post(`/api/recruiter/notifications/${notificationId}/resend`);
      setInterviewRefreshSignal((n) => n + 1);
      if (selectedJobId) {
        await loadApplicants(selectedJobId);
      } else if (res?.data?.notification) {
        setApplicants((current) =>
          current.map((item) =>
            item.latest_email_notification?.id === notificationId
              ? { ...item, latest_email_notification: res.data.notification }
              : item
          )
        );
      }
      clearFeedback();
      setMessage(res?.data?.message || "Email notification resent.");
    } catch (requestError) {
      clearFeedback();
      setErrorMessage(await parseApiError(requestError, "Failed to resend email notification."));
      setInterviewRefreshSignal((n) => n + 1);
    } finally {
      setRetryingCardNotifId(null);
    }
  };

  const updateJobStatus = async (jobId, statusValue) => {
    const job = adminJobs.find((item) => item.id === jobId);
    if (statusValue === "disabled" && job?.status !== "disabled"
      && !window.confirm(`Disable "${job.title}"? It will no longer appear in job search.`)) return;
    clearFeedback();
    try {
      await api.patch(`/api/admin/jobs/${jobId}/status`, null, { params: { status_value: statusValue } });
      setAdminJobs((current) => current.map((j) => j.id === jobId ? { ...j, status: statusValue } : j));
      setMessage("Job status updated.");
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to update job status."));
    }
  };

  const handleRecruiterCreated = (newUser) => {
    setAdminUsers((current) => [newUser, ...current.filter((u) => u.id !== newUser.id)]);
    setMessage(`Recruiter account for ${newUser.full_name} created successfully.`);
  };

  const updateUserStatus = async (userId, isActive) => {
    const target = adminUsers.find((item) => item.id === userId);
    if (isActive && !window.confirm(`Disable the account for ${target?.full_name || "this user"}?`)) return;
    clearFeedback();
    try {
      await api.patch(`/api/admin/users/${userId}/status`, null, { params: { is_active: !isActive } });
      setAdminUsers((current) => current.map((user) => user.id === userId ? { ...user, is_active: !isActive } : user));
      setMessage(`User ${isActive ? "disabled" : "enabled"} successfully.`);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to update user status."));
    }
  };

  const updateCompanyStatus = async (companyId, isApproved) => {
    clearFeedback();
    try {
      await api.patch(`/api/admin/companies/${companyId}/status`, null, { params: { is_approved: !isApproved } });
      setAdminCompanies((current) => current.map((company) =>
        company.id === companyId ? { ...company, is_approved: !isApproved } : company));
      setMessage(`Company ${isApproved ? "rejected" : "approved"} successfully.`);
    } catch (requestError) {
      setErrorMessage(await parseApiError(requestError, "Unable to update company status."));
    }
  };

  const adminPageSize = 6;
  const filteredUsers = adminUsers.filter((user) => {
    const matchesSearch = `${user.full_name} ${user.email}`.toLowerCase().includes(userSearch.toLowerCase());
    const matchesRole = !userRoleFilter || user.role === userRoleFilter;
    const matchesStatus = !userStatusFilter || String(user.is_active) === userStatusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });
  const filteredJobs = adminJobs.filter((job) => {
    const matchesSearch = `${job.title} ${job.company}`.toLowerCase().includes(jobSearch.toLowerCase());
    return matchesSearch
      && (!jobStatusFilter || job.status === jobStatusFilter)
      && (!jobCompanyFilter || job.company === jobCompanyFilter);
  });
  const userPageCount = Math.ceil(filteredUsers.length / adminPageSize);
  const jobPageCount = Math.ceil(filteredJobs.length / adminPageSize);
  const pagedUsers = filteredUsers.slice((userPage - 1) * adminPageSize, userPage * adminPageSize);
  const pagedJobs = filteredJobs.slice((jobPage - 1) * adminPageSize, jobPage * adminPageSize);

  const normalizedApplicantSearch = applicantSearch.trim().toLowerCase();
  const filteredApplicants = applicants
    .filter((applicant) => {
      const candidateName = String(applicant.candidate || "").toLowerCase();
      const candidateEmail = String(applicant.email || "").toLowerCase();
      const jobTitle = String(applicant.job_title || "").toLowerCase();
      const skillsText = (applicant.skills || []).join(" ").toLowerCase();
      const matchesSearch = !normalizedApplicantSearch
        || candidateName.includes(normalizedApplicantSearch)
        || candidateEmail.includes(normalizedApplicantSearch)
        || jobTitle.includes(normalizedApplicantSearch)
        || skillsText.includes(normalizedApplicantSearch);
      const matchesSkill = !applicantSkill.trim()
        || (applicant.skills || []).some((s) => s.toLowerCase().includes(applicantSkill.trim().toLowerCase()));
      const matchesExperience = !applicantExperience.trim()
        || String(applicant.experience || "").toLowerCase().includes(applicantExperience.trim().toLowerCase());
      const matchesStatus = !applicantStatusFilter || applicant.status === applicantStatusFilter;
      return matchesSearch && matchesSkill && matchesExperience && matchesStatus;
    })
    .sort((a, b) => {
      if (applicantSortBy === "oldest") {
        return new Date(a.applied_at) - new Date(b.applied_at);
      }
      if (applicantSortBy === "match_desc") {
        return (b.match_score ?? -1) - (a.match_score ?? -1);
      }
      if (applicantSortBy === "match_asc") {
        return (a.match_score ?? 999) - (b.match_score ?? 999);
      }
      return new Date(b.applied_at) - new Date(a.applied_at);
    });

  const pipelineStages = APPLICATION_STATUS_OPTIONS.map((opt) => [opt.value, opt.label]);

  const candidateProfileFields = [
    profileDraft.full_name,
    profileDraft.contact_email,
    profileDraft.phone,
    profileDraft.headline,
    profileDraft.location,
    profileDraft.summary,
    profileDraft.skills,
    profileDraft.education,
    profileDraft.experience,
  ];
  const filledCandidateFields = candidateProfileFields.filter((f) => f && String(f).trim().length > 0).length;
  const candidateProfileCompletionPct = Math.min(100, Math.max(15, Math.round((filledCandidateFields / candidateProfileFields.length) * 100)));

  if (!token) return <Navigate to="/login" replace />;
  if (sessionRole !== role) return <Navigate to={sessionRole ? `/${sessionRole}` : "/login"} replace />;
  return (
    <main className="page-content" id={`${role}-dashboard`}>
      <div className="page-heading"><div><span className="eyebrow">{role} workspace</span><h1>Welcome, {fullName}</h1></div></div>
      {message && <p className="info-message" role="status">{message}</p>}
      {errorMessage && <p className="error" role="alert">{errorMessage}</p>}
      {dashboardLoading && <p className="loading-message" role="status">Loading dashboard...</p>}
      <div className={role === "admin" ? "dashboard-grid admin-shell" : role === "candidate" || role === "recruiter" ? "dashboard-grid workspace-shell" : "dashboard-grid"}>
        {role === "candidate" && <>
          <aside className={`workspace-sidebar candidate-sidebar ${sidebarCompact ? "compact-sidebar" : ""}`}>
            <div className="candidate-sidebar-profile-card">
              <div className="admin-identity candidate-sidebar-identity">
                <div className="candidate-avatar-wrap">
                  <span className="admin-avatar">{(fullName || "C").slice(0, 1).toUpperCase()}</span>
                  <span className="candidate-active-dot" title="Active Candidate" aria-hidden="true" />
                </div>
                <div className="candidate-identity-meta">
                  <strong>{fullName}</strong>
                  <span>Candidate</span>
                </div>
              </div>

              <div className="candidate-sidebar-status-chip">
                <span className="status-indicator-dot" aria-hidden="true" />
                <span className="candidate-status-text">Active Job Seeker</span>
              </div>

              <div className="candidate-sidebar-progress">
                <div className="candidate-progress-label-row">
                  <span className="candidate-progress-label">Profile Strength</span>
                  <strong className="candidate-progress-pct">{candidateProfileCompletionPct}%</strong>
                </div>
                <div
                  className="candidate-progress-track"
                  role="progressbar"
                  aria-valuenow={candidateProfileCompletionPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Profile completion percentage"
                >
                  <div
                    className="candidate-progress-bar"
                    style={{ width: `${candidateProfileCompletionPct}%` }}
                  />
                </div>
                <span className="candidate-progress-caption">
                  {candidateProfileCompletionPct >= 80 ? "Profile is ATS optimized" : "Complete profile for ATS match"}
                </span>
              </div>
            </div>

            <div className="sidebar-group-collapsible-wrapper">
              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.candCareer ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("candCareer")}
                  aria-expanded={openGroups.candCareer}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                    Career Hub
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeCandidateSection === "#candidate-dashboard" ? "active" : ""}
                    href="#candidate-dashboard"
                    onClick={() => setActiveCandidateSection("#candidate-dashboard")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                    </span>
                    Dashboard
                  </a>
                  <Link to="/jobs">
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    </span>
                    Find jobs
                  </Link>
                  <a
                    className={activeCandidateSection === "#candidate-applications" ? "active" : ""}
                    href="#candidate-applications"
                    onClick={() => setActiveCandidateSection("#candidate-applications")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                    </span>
                    Applications
                  </a>
                  <a
                    className={activeCandidateSection === "#candidate-saved-jobs" ? "active" : ""}
                    href="#candidate-saved-jobs"
                    onClick={() => setActiveCandidateSection("#candidate-saved-jobs")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                    </span>
                    Saved jobs
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.candEvaluations ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("candEvaluations")}
                  aria-expanded={openGroups.candEvaluations}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                    Evaluations
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeCandidateSection === "#candidate-assessments" ? "active" : ""}
                    href="#candidate-assessments"
                    onClick={() => setActiveCandidateSection("#candidate-assessments")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="7"></circle><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline></svg>
                    </span>
                    My Assessments ({candidateAssessments.length})
                  </a>
                  <a
                    className={activeCandidateSection === "#candidate-interviews" ? "active" : ""}
                    href="#candidate-interviews"
                    onClick={() => setActiveCandidateSection("#candidate-interviews")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    </span>
                    Interviews ({candidateInterviews.length})
                  </a>
                  <a
                    className={activeCandidateSection === "#candidate-offers" ? "active" : ""}
                    href="#candidate-offers"
                    onClick={() => setActiveCandidateSection("#candidate-offers")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    </span>
                    Offers &amp; Onboarding
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.candProfile ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("candProfile")}
                  aria-expanded={openGroups.candProfile}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                    My Profile
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeCandidateSection === "#candidate-profile" ? "active" : ""}
                    href="#candidate-profile"
                    onClick={() => setActiveCandidateSection("#candidate-profile")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                    </span>
                    My profile
                  </a>
                  <a
                    className={activeCandidateSection === "#candidate-resume" ? "active" : ""}
                    href="#candidate-resume"
                    onClick={() => setActiveCandidateSection("#candidate-resume")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    </span>
                    Resume and edit
                  </a>
                  <a
                    className={activeCandidateSection === "#candidate-resume-studio" ? "active" : ""}
                    href="#candidate-resume-studio"
                    onClick={() => setActiveCandidateSection("#candidate-resume-studio")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    </span>
                    AI Resume Studio
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.candSupport ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("candSupport")}
                  aria-expanded={openGroups.candSupport}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    Support &amp; Help
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeCandidateSection === "#candidate-support" ? "active" : ""}
                    href="#candidate-support"
                    onClick={() => setActiveCandidateSection("#candidate-support")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    </span>
                    Help &amp; Support
                  </a>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-compact-toggle-btn"
              onClick={() => setSidebarCompact((prev) => !prev)}
              title={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
              aria-label={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {sidebarCompact ? (
                  <polyline points="13 17 18 12 13 7"></polyline>
                ) : (
                  <polyline points="11 17 6 12 11 7"></polyline>
                )}
              </svg>
              <span className="sidebar-compact-text">{sidebarCompact ? "Expand" : "Compact"}</span>
            </button>
          </aside>
          <div className="workspace-main">
            <section className="panel candidate-overview-panel" id="candidate-dashboard">
                <div className="section-heading candidate-overview-header">
                  <div>
                    <span className="eyebrow">Candidate Career Hub</span>
                    <h2>Welcome back, {fullName || "Candidate"}</h2>
                    <p className="candidate-overview-subtitle">
                      Track your applications, upcoming skill assessments, interviews, and real-time AI skill match insights.
                    </p>
                  </div>
                  <div className="candidate-overview-actions">
                    <Link to="/jobs" className="button button-small">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "6px" }}><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                      Explore Jobs
                    </Link>
                    <a href="#candidate-profile" className="button button-secondary button-small" onClick={() => setActiveCandidateSection("#candidate-profile")}>
                      Edit Profile
                    </a>
                    <a href="#candidate-resume-studio" className="button button-secondary button-small">
                      AI Resume Studio
                    </a>
                  </div>
                </div>

                <div className="candidate-stats-grid">
                  <a href="#candidate-applications" className="candidate-stat-card stat-card-applications dashboard-metric-card metric-card-purple">
                    <div className="candidate-stat-header">
                      <span className="candidate-stat-label">Applications</span>
                      <span className="candidate-stat-icon-wrap" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                      </span>
                    </div>
                    <div className="candidate-stat-body">
                      <strong className="candidate-stat-number">{items.applications?.length || 0}</strong>
                      <span className="candidate-stat-hint">Active role submissions</span>
                    </div>
                    <div className="candidate-stat-footer">
                      <span>View submissions</span>
                      <span className="stat-arrow">&rarr;</span>
                    </div>
                  </a>

                  <a href="#candidate-saved-jobs" className="candidate-stat-card stat-card-saved dashboard-metric-card metric-card-blue">
                    <div className="candidate-stat-header">
                      <span className="candidate-stat-label">Saved Jobs</span>
                      <span className="candidate-stat-icon-wrap" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                      </span>
                    </div>
                    <div className="candidate-stat-body">
                      <strong className="candidate-stat-number">{items.savedJobs?.length || 0}</strong>
                      <span className="candidate-stat-hint">Bookmarked opportunities</span>
                    </div>
                    <div className="candidate-stat-footer">
                      <span>Review saved roles</span>
                      <span className="stat-arrow">&rarr;</span>
                    </div>
                  </a>

                  <a href="#candidate-assessments" className="candidate-stat-card stat-card-assessments dashboard-metric-card metric-card-emerald">
                    <div className="candidate-stat-header">
                      <span className="candidate-stat-label">Assessments</span>
                      <span className="candidate-stat-icon-wrap" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                      </span>
                    </div>
                    <div className="candidate-stat-body">
                      <strong className="candidate-stat-number">{candidateAssessments.length}</strong>
                      <span className="candidate-stat-hint">Skill &amp; technical evaluations</span>
                    </div>
                    <div className="candidate-stat-footer">
                      <span>Take or view tests</span>
                      <span className="stat-arrow">&rarr;</span>
                    </div>
                  </a>

                  <a href="#candidate-interviews" className="candidate-stat-card stat-card-interviews dashboard-metric-card metric-card-orange">
                    <div className="candidate-stat-header">
                      <span className="candidate-stat-label">Interviews</span>
                      <span className="candidate-stat-icon-wrap" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                      </span>
                    </div>
                    <div className="candidate-stat-body">
                      <strong className="candidate-stat-number">{candidateInterviews.length}</strong>
                      <span className="candidate-stat-hint">Scheduled video &amp; tech rounds</span>
                    </div>
                    <div className="candidate-stat-footer">
                      <span>View schedule</span>
                      <span className="stat-arrow">&rarr;</span>
                    </div>
                  </a>
                </div>

                <div className="candidate-quick-strip">
                  <div className="candidate-profile-status-bar">
                    <div className="status-indicator-badge">
                      <span className="status-indicator-dot" />
                      <span>Profile Status: <strong>{profile?.resume_sync_status === "synced" ? "Synced with AI Resume" : "Profile Active"}</strong></span>
                    </div>
                    <div className="quick-strip-actions">
                      <a href="#candidate-resume" className="quick-link-pill">
                        Upload Latest Resume &rarr;
                      </a>
                      <a href="#candidate-offers" className="quick-link-pill">
                        Offers &amp; Onboarding &rarr;
                      </a>
                    </div>
                  </div>
                </div>

                <div className="candidate-analytics-duo-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem", marginTop: "1.5rem" }}>
                  <FunnelVisualizer
                    title="Application Progression Tracker"
                    subtitle="Track your status from submission to final hiring decision"
                    totalCount={Math.max(items.applications?.length || 1, 1)}
                    stages={[
                      { label: "Submitted Applications", count: items.applications?.length || 0, color: "primary" },
                      { label: "Skill Assessments Assigned", count: candidateAssessments.length, color: "blue" },
                      { label: "Interviews Scheduled", count: candidateInterviews.length, color: "purple" },
                      { label: "Offers / Saved Roles", count: items.savedJobs?.length || 0, color: "success" },
                    ]}
                  />
                  <ActivityFeed
                    title="Career Activity Feed"
                    subtitle="Your latest application milestones, test notices & schedules"
                    activities={[
                      ...(items.applications || []).slice(0, 3).map((app) => ({
                        id: `cand-app-${app.id}`,
                        type: "application",
                        title: `Applied to ${app.job_title || "Role"}`,
                        description: `${app.company_name || "Company"} · Status: ${app.status?.replaceAll("_", " ")}`,
                        badge: app.status,
                        timestamp: app.created_at ? new Date(app.created_at).toLocaleDateString() : "Active",
                      })),
                      ...candidateInterviews.slice(0, 2).map((iv) => ({
                        id: `cand-iv-${iv.id}`,
                        type: "interview",
                        title: `Interview: ${iv.job_title || "Round"}`,
                        description: `${iv.mode || "Video"} · ${iv.status}`,
                        badge: iv.status,
                        timestamp: iv.scheduled_time ? new Date(iv.scheduled_time).toLocaleString() : "Upcoming",
                      })),
                      ...candidateAssessments.slice(0, 2).map((asmt) => ({
                        id: `cand-asmt-${asmt.id}`,
                        type: "assessment",
                        title: `Assessment: ${asmt.title}`,
                        description: `${asmt.questions_count || 5} questions · Status: ${asmt.status}`,
                        badge: asmt.status,
                        timestamp: "Evaluation",
                      })),
                    ].slice(0, 5)}
                    emptyMessage="No application activity yet. Discover open jobs and apply to start tracking your progress."
                  />
                </div>
              </section>
          <section className="panel candidate-overview-panel profile-form-panel" id="candidate-profile">
            <div className="section-heading candidate-overview-header profile-section-header">
              <div>
                <span className="eyebrow">Candidate Profile</span>
                <h2>My Profile</h2>
                <p className="profile-section-subtitle">
                  Manage your personal background, career history, skills, and portfolio links for intelligent AI matching and recruiter discovery.
                </p>
              </div>
              <div className="profile-sync-badge-box">
                <div className="profile-sync-indicator">
                  <span className={`status-indicator-dot ${profile?.resume_sync_status === "synced" ? "synced" : ""}`} />
                  <span>Resume Sync: <strong>{profile?.resume_sync_status === "synced" ? "Synced" : "Not synced"}</strong></span>
                </div>
                <a className="button button-secondary button-small" href="#candidate-resume-studio">
                  Sync Again
                </a>
              </div>
            </div>

            <form className="profile-form" onSubmit={saveProfile}>
              <div className="profile-group-divider full-width">
                <h3 className="full-width">Personal Information</h3>
                <span className="group-desc">Your basic contact details and professional headline</span>
              </div>
              <div className="form-field-group">
                <label className="form-field-label">Full Name</label>
                <input placeholder="Full name" value={profileDraft.full_name} onChange={(event) => setProfileDraft({ ...profileDraft, full_name: event.target.value })} />
              </div>
              <div className="form-field-group">
                <label className="form-field-label">Contact Email</label>
                <input type="email" placeholder="Contact email" value={profileDraft.contact_email} onChange={(event) => setProfileDraft({ ...profileDraft, contact_email: event.target.value })} />
              </div>
              <div className="form-field-group">
                <label className="form-field-label">Professional Headline</label>
                <input placeholder="Headline" value={profileDraft.headline} onChange={(event) => setProfileDraft({ ...profileDraft, headline: event.target.value })} />
              </div>
              <div className="form-field-group">
                <label className="form-field-label">Phone Number</label>
                <input placeholder="Phone number" value={profileDraft.phone} onChange={(event) => setProfileDraft({ ...profileDraft, phone: event.target.value })} />
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Location / City</label>
                <input placeholder="Location" value={profileDraft.location} onChange={(event) => setProfileDraft({ ...profileDraft, location: event.target.value })} />
              </div>

              <div className="profile-group-divider full-width">
                <h3 className="full-width">Professional Summary</h3>
                <span className="group-desc">A brief overview of your background, career focus, and key strengths</span>
              </div>
              <div className="form-field-group full-width">
                <textarea className="full-width" rows="4" placeholder="Professional summary" value={profileDraft.summary} onChange={(event) => setProfileDraft({ ...profileDraft, summary: event.target.value })} />
              </div>

              <div className="profile-group-divider full-width">
                <h3 className="full-width">Education &amp; Experience</h3>
                <span className="group-desc">Degrees, certifications, and career history</span>
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Education</label>
                <textarea className="full-width" rows="3" placeholder="Education" value={profileDraft.education} onChange={(event) => setProfileDraft({ ...profileDraft, education: event.target.value })} />
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Work Experience</label>
                <textarea className="full-width" rows="4" placeholder="Experience" value={profileDraft.experience} onChange={(event) => setProfileDraft({ ...profileDraft, experience: event.target.value })} />
              </div>

              <div className="profile-group-divider full-width">
                <h3 className="full-width">Technical Skills &amp; Languages</h3>
                <span className="group-desc">Comma-separated skills analyzed by the SkillSphere match engine</span>
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Technical Skills</label>
                <input className="full-width" placeholder="Skills (comma separated)" value={profileDraft.skills} onChange={(event) => setProfileDraft({ ...profileDraft, skills: event.target.value })} />
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Languages</label>
                <input className="full-width" placeholder="Languages (comma separated)" value={profileDraft.languages} onChange={(event) => setProfileDraft({ ...profileDraft, languages: event.target.value })} />
              </div>

              <div className="profile-group-divider full-width">
                <h3 className="full-width">Projects &amp; Certifications</h3>
                <span className="group-desc">Key projects and professional credentials</span>
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Projects</label>
                <textarea className="full-width" rows="3" placeholder="Projects" value={profileDraft.projects} onChange={(event) => setProfileDraft({ ...profileDraft, projects: event.target.value })} />
              </div>
              <div className="form-field-group full-width">
                <label className="form-field-label">Certifications</label>
                <textarea className="full-width" rows="3" placeholder="Certifications" value={profileDraft.certifications} onChange={(event) => setProfileDraft({ ...profileDraft, certifications: event.target.value })} />
              </div>

              <div className="profile-group-divider full-width">
                <h3 className="full-width">Social and Portfolio Links</h3>
                <span className="group-desc">Professional profiles and personal websites</span>
              </div>
              <div className="form-field-group">
                <label className="form-field-label">LinkedIn URL</label>
                <input placeholder="LinkedIn URL" value={profileDraft.linkedin_url} onChange={(event) => setProfileDraft({ ...profileDraft, linkedin_url: event.target.value })} />
              </div>
              <div className="form-field-group">
                <label className="form-field-label">Portfolio URL</label>
                <input placeholder="Portfolio URL" value={profileDraft.portfolio_url} onChange={(event) => setProfileDraft({ ...profileDraft, portfolio_url: event.target.value })} />
              </div>

              <div className="profile-form-footer full-width">
                <button className="button full-width profile-submit-btn" type="submit" disabled={saving}>{saving ? "Saving..." : "Save Profile"}</button>
              </div>
            </form>

            <div className="profile-sync-metadata-footer">
              <p className="small-meta">Resume Sync Status: {profile?.resume_sync_status === "synced" ? "Synced" : "Not synced"}</p>
              <p className="small-meta">Last Synced Date: {profile?.last_resume_synced_at ? new Date(profile.last_resume_synced_at).toLocaleString() : "Never synced"}</p>
              <a className="button button-secondary button-small" href="#candidate-resume-studio">Sync Again</a>
            </div>
          </section>
          <section className="panel" id="candidate-resume">
            <h2>Resume</h2>
            <form className="resume-upload" onSubmit={uploadResume}>
              <input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png" onChange={(event) => setResumeFile(event.target.files?.[0] || null)} />
              <button className="button" type="submit" disabled={saving}>
                {saving ? "Uploading..." : resumeFile ? "Upload Resume" : "Select Resume & Upload"}
              </button>
              {saving && resumeFile && <div className="upload-progress" role="status"><span style={{ width: `${uploadProgress}%` }} /><small>{uploadProgress}% uploaded Â· resume processing continues on the server</small></div>}
            </form>
            {items.resumes?.length ? items.resumes.map((resume) => (
              <div className="resume-row" key={resume.id}>
                <strong>{resume.original_filename}</strong>
                <span className={resume.processing_status === "failed" ? "resume-error" : ""}>
                  {resume.processing_status === "failed"
                    ? resume.processing_error || "Resume processing failed."
                    : resume.is_reviewed ? "Reviewed" : "Processed"}
                </span>
                <div className="card-actions">
                  <button type="button" className="button button-secondary" onClick={() => downloadResume(resume)}>Download</button>
                  <button type="button" className="button button-secondary" onClick={() => deleteResume(resume)}>Delete</button>
                  {resume.processing_status === "processed" && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        setEditingResumeId(resume.id);
                        setResumeDraft({
                          full_name: sanitizeDisplayText(resume.extracted_data.full_name),
                          email: resume.extracted_data.email || "",
                          phone: sanitizeDisplayText(resume.extracted_data.phone),
                          location: sanitizeDisplayText(resume.extracted_data.location),
                          summary: sanitizeDisplayText(resume.extracted_data.summary),
                          education: sanitizeDisplayText(resume.extracted_data.education),
                          experience: sanitizeDisplayText(resume.extracted_data.experience),
                          projects: sanitizeDisplayText(resume.extracted_data.projects),
                          certifications: sanitizeDisplayText(resume.extracted_data.certifications),
                          skills: (resume.extracted_data.skills || []).join(", "),
                          languages: (resume.extracted_data.languages || []).join(", "),
                          linkedin_url: resume.extracted_data.linkedin_url || "",
                          portfolio_url: resume.extracted_data.portfolio_url || "",
                        });
                      }}
                    >
                      {resume.is_reviewed ? "Edit extracted data" : "Review extracted data"}
                    </button>
                  )}
                </div>
                {resume.processing_status === "processed" && (
                  <CandidateResumeSync
                    sourceType="upload"
                    sourceId={resume.id}
                    extractedValues={uploadValues(resume.extracted_data)}
                    lastSyncedAt={profile?.last_resume_synced_at}
                    onFeedback={handleChildFeedback}
                    onSynced={applyCandidateProfile}
                  />
                )}
                {resume.page_text?.length > 0 && (
                  <details>
                    <summary>View extracted text by page</summary>
                    {resume.page_text.map((pageText, pageIndex) => (
                      <div className="resume-page-text" key={`${resume.id}-page-${pageIndex}`}>
                        <strong>Page {pageIndex + 1}</strong>
                        <pre>{pageText || "No text found on this page."}</pre>
                      </div>
                    ))}
                  </details>
                )}
                {editingResumeId === resume.id && (
                  <form
                    className="profile-form resume-review-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      reviewResume(resume, resumeDraft);
                    }}
                  >
                    <input placeholder="Full name" value={resumeDraft.full_name} onChange={(event) => setResumeDraft({ ...resumeDraft, full_name: event.target.value })} />
                    <input type="email" placeholder="Email" value={resumeDraft.email} onChange={(event) => setResumeDraft({ ...resumeDraft, email: event.target.value })} />
                    <input placeholder="Phone" value={resumeDraft.phone} onChange={(event) => setResumeDraft({ ...resumeDraft, phone: event.target.value })} />
                    <input placeholder="Location" value={resumeDraft.location} onChange={(event) => setResumeDraft({ ...resumeDraft, location: event.target.value })} />
                    <textarea placeholder="Professional summary" value={resumeDraft.summary} onChange={(event) => setResumeDraft({ ...resumeDraft, summary: event.target.value })} />
                    <input placeholder="Education" value={resumeDraft.education} onChange={(event) => setResumeDraft({ ...resumeDraft, education: event.target.value })} />
                    <textarea placeholder="Experience" value={resumeDraft.experience} onChange={(event) => setResumeDraft({ ...resumeDraft, experience: event.target.value })} />
                    <textarea placeholder="Projects" value={resumeDraft.projects} onChange={(event) => setResumeDraft({ ...resumeDraft, projects: event.target.value })} />
                    <textarea placeholder="Certifications" value={resumeDraft.certifications} onChange={(event) => setResumeDraft({ ...resumeDraft, certifications: event.target.value })} />
                    <input className="full-width" placeholder="Skills (comma separated)" value={resumeDraft.skills} onChange={(event) => setResumeDraft({ ...resumeDraft, skills: event.target.value })} />
                    <input placeholder="Languages (comma separated)" value={resumeDraft.languages} onChange={(event) => setResumeDraft({ ...resumeDraft, languages: event.target.value })} />
                    <input placeholder="LinkedIn URL" value={resumeDraft.linkedin_url} onChange={(event) => setResumeDraft({ ...resumeDraft, linkedin_url: event.target.value })} />
                    <input placeholder="Portfolio URL" value={resumeDraft.portfolio_url} onChange={(event) => setResumeDraft({ ...resumeDraft, portfolio_url: event.target.value })} />
                    <button className="button" type="submit">Save corrections</button>
                    <button className="button button-secondary" type="button" onClick={() => setEditingResumeId(null)}>Cancel</button>
                  </form>
                )}
              </div>
            )) : <p>No resume uploaded yet.</p>}
          </section>
          <section className="panel" id="candidate-applications">
            <h2>Applications</h2>
            {items.applications?.length ? items.applications.map((application) => {
              const appInterviews = candidateInterviews
                .filter((iv) => iv.application_id === application.id)
                .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));
              return (
                <div className="application-row" key={application.id}>
                  <div style={{ flex: 1 }}>
                    <p>
                      <Link to={`/jobs/${application.job_id}`}>{application.job}</Link> at {application.company}{" "}
                      <span className={getStatusBadgeClass(application.status)}>{formatStatusLabel(application.status)}</span>
                      {application.shortlist_source === "automatic" && <span className="status-badge status-badge-ai">Auto-Shortlisted</span>}
                      {application.match_score != null && <span className="score-pill score-high">{Number(application.match_score).toFixed(1)}% match</span>}
                    </p>
                    <span>Applied {new Date(application.created_at).toLocaleDateString()}</span>
                    {application.invitation_status && application.invitation_status !== "not_invited" && (
                      <div className="candidate-assessment-status-box" style={{ marginTop: "8px", padding: "10px 14px", background: "var(--bg-subtle, #f8fafc)", border: "1px solid var(--border-color, #e2e8f0)", borderRadius: "8px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <span style={{ fontSize: "0.85rem", fontWeight: "600", color: "var(--text-main, #1e293b)" }}>
                              Assessment{application.assessment_title ? `: ${application.assessment_title}` : ""}
                            </span>
                            <div className="small-meta" style={{ marginTop: "2px" }}>
                              Status: <strong className={getStatusBadgeClass(application.assessment_status)}>{formatAssessmentStatus(application.assessment_status)}</strong>
                              {application.assessment_status === "submitted" && application.assessment_score != null && (
                                <span> · Score: <strong>{application.assessment_score}/{application.assessment_max_score}</strong> ({Number(application.assessment_percentage).toFixed(1)}%)</span>
                              )}
                              {application.assessment_status === "expired" && (
                                <span className="error"> · Invitation link has expired</span>
                              )}
                            </div>
                          </div>
                          {(application.assessment_status === "assigned" || application.assessment_status === "started") && (
                            <button
                              type="button"
                              className="button button-small btn-primary"
                              disabled={launchingAssessmentId === application.id}
                              onClick={() => handleCandidateLaunchAssessment(application)}
                              style={{ fontWeight: "700", whiteSpace: "nowrap" }}
                            >
                              {launchingAssessmentId === application.id
                                ? "Opening Assessment..."
                                : application.assessment_status === "started"
                                ? "Resume Assessment →"
                                : "Start Assessment →"}
                            </button>
                          )}
                        </div>
                        {application.assessment_status === "submitted" && (
                          <div style={{ marginTop: "6px" }}>
                            <span className={`status-badge ${application.assessment_is_passed ? "status-badge-success" : "status-badge-danger"}`}>
                              {application.assessment_result_status || (application.assessment_is_passed ? "Selected for next round" : "Not qualified")}
                            </span>
                          </div>
                        )}
                        {(application.assessment_status === "assigned" || application.assessment_status === "started") && (
                          <p className="small-meta" style={{ marginTop: "4px", color: "var(--text-muted, #64748b)" }}>
                            Proctored assessment: camera and microphone access required. You have a single attempt.
                          </p>
                        )}
                      </div>
                    )}
                    {(application.decision_reason || application.decision_note || application.decided_at) && (
                      <div className="decision-summary-strip">
                        <div>
                          <strong>Hiring Decision Update:</strong>{" "}
                          <span>{application.decision_reason || formatStatusLabel(application.status)}</span>
                          {application.decided_at && (
                            <span className="small-meta"> Â· Decided {new Date(application.decided_at).toLocaleDateString()}</span>
                          )}
                        </div>
                        {application.decision_note && <p className="small-meta">{application.decision_note}</p>}
                      </div>
                    )}
                    {appInterviews.length > 0 && (
                      <div className="small-meta" style={{ marginTop: "6px" }}>
                        <strong>Interview Rounds:</strong>{" "}
                        {appInterviews.map((iv, idx) => (
                          <span key={iv.id}>
                            {idx > 0 ? "Â·" : ""}
                            Round {iv.round_number} ({iv.round_name}): {formatInterviewStatus(iv.status)} on{" "}
                            {new Date(iv.scheduled_at).toLocaleString()} ({formatInterviewMode(iv.interview_mode)})
                          </span>
                        ))}
                      </div>
                    )}
                    <ApplicationProgress status={application.status} />
                    {application.resume_id && <button className="text-button" onClick={() => downloadResume({ id: application.resume_id, original_filename: application.resume_filename || "application-resume.pdf" })}>Download submitted resume</button>}
                  </div>
                  {["applied", "under_review", "screening"].includes(application.status) && (
                    <button className="button button-secondary" onClick={() => withdrawApplication(application)}>Withdraw</button>
                  )}
                </div>
              );
            }) : <p>No applications yet.</p>}
          </section>
          <section className="panel" id="candidate-assessments">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Skills Verification</span>
                <h2>My Assessments</h2>
              </div>
              <span className="table-count">{candidateAssessments.length} total</span>
            </div>
            {candidateAssessments.length ? (
              <div className="applicant-cards-list">
                {candidateAssessments.map((item) => {
                  const isSubmitted = item.test_status === "submitted";
                  const isExpired = item.test_status === "expired";
                  const isPending = item.test_status === "assigned" || item.test_status === "started";
                  return (
                    <article className="applicant-card" key={item.assignment_id || item.id}>
                      <div className="applicant-card-header">
                        <div>
                          <h3>{item.assessment_title}</h3>
                          <p className="small-meta">
                            <Link to={`/jobs/${item.job_id}`}>{item.job_title}</Link>
                            {item.company_name ? ` at ${item.company_name}` : ""}
                          </p>
                        </div>
                        <div className="badge-row">
                          <span className={getStatusBadgeClass(item.test_status)}>
                            {formatAssessmentStatus(item.test_status)}
                          </span>
                          {isSubmitted && item.is_passed != null && (
                            <span className={`status-badge ${item.is_passed ? "status-badge-success" : "status-badge-danger"}`}>
                              {item.result_status || (item.is_passed ? "Selected for next round" : "Not qualified")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="applicant-card-grid">
                        <div>
                          <strong>Questions:</strong> <span>{item.total_questions} questions ({item.total_marks} marks total)</span>
                        </div>
                        <div>
                          <strong>Duration:</strong> <span>{item.duration_minutes} minutes</span>
                        </div>
                        <div>
                          <strong>Passing Rule:</strong> <span>Score strictly greater than {item.passing_marks} marks</span>
                        </div>
                        <div>
                          <strong>Assigned On:</strong> <span>{item.assigned_at ? new Date(item.assigned_at).toLocaleDateString() : "—"}</span>
                        </div>
                        <div>
                          <strong>Deadline:</strong>{" "}
                          <span style={{ color: isExpired ? "var(--danger, #dc2626)" : "inherit" }}>
                            {item.expires_at ? new Date(item.expires_at).toLocaleString() : "No deadline set"}
                          </span>
                        </div>
                        {isSubmitted && item.obtained_marks != null && (
                          <div>
                            <strong>Your Score:</strong>{" "}
                            <strong>{item.obtained_marks} / {item.total_marks}</strong> ({Number(item.percentage).toFixed(1)}%)
                          </div>
                        )}
                      </div>
                      <div className="card-actions" style={{ marginTop: "14px" }}>
                        {isPending && (
                          <button
                            type="button"
                            className="button button-small btn-primary"
                            disabled={launchingAssessmentId === (item.id || item.assignment_id)}
                            onClick={() => handleCandidateLaunchAssessment(item)}
                            style={{ fontWeight: "700" }}
                          >
                            {launchingAssessmentId === (item.id || item.assignment_id)
                              ? "Opening Assessment..."
                              : item.test_status === "started"
                              ? "Continue Assessment →"
                              : "Start Assessment →"}
                          </button>
                        )}
                        {isExpired && (
                          <span className="small-meta error" style={{ fontWeight: "600" }}>
                            Invitation expired on {item.expires_at ? new Date(item.expires_at).toLocaleDateString() : ""}. Please contact the recruiter to extend your deadline.
                          </span>
                        )}
                        {isSubmitted && (
                          <span className="small-meta" style={{ color: "var(--text-muted, #64748b)" }}>
                            Submitted on {item.submitted_at ? new Date(item.submitted_at).toLocaleString() : "—"}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p>No assessments assigned yet. When a recruiter assigns a skills assessment for your application, it will appear here.</p>
            )}
          </section>
          <section className="panel" id="candidate-interviews">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Scheduled Rounds</span>
                <h2>My Interviews</h2>
              </div>
              <span className="table-count">{candidateInterviews.length} total</span>
            </div>
            {candidateInterviews.length ? (
              <div className="applicant-cards-list">
                {[...candidateInterviews]
                  .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at))
                  .map((interview) => (
                    <article className="applicant-card" key={interview.id}>
                      <div className="applicant-card-header">
                        <div>
                          <h3>Round {interview.round_number}: {interview.round_name}</h3>
                          <p className="small-meta">
                            <Link to={`/jobs/${interview.job_id}`}>{interview.job_title}</Link>
                            {interview.company ? ` at ${interview.company}` : ""}
                          </p>
                        </div>
                        <div className="badge-row">
                          <span className={getStatusBadgeClass(interview.status)}>
                            {formatInterviewStatus(interview.status)}
                          </span>
                          <span className="role-pill">{formatInterviewMode(interview.interview_mode)}</span>
                        </div>
                      </div>
                      <div className="applicant-card-grid">
                        <div>
                          <strong>Date &amp; Time:</strong>{" "}
                          <span>{new Date(interview.scheduled_at).toLocaleString()} ({interview.timezone}) Â· {interview.duration_minutes} mins</span>
                        </div>
                        {interview.interviewer_name && (
                          <div>
                            <strong>Interviewer:</strong> <span>{interview.interviewer_name}</span>
                          </div>
                        )}
                        {interview.meeting_link && interview.status !== "cancelled" && (
                          <div>
                            <strong>Meeting Link:</strong>{" "}
                            {interview.meeting_link.startsWith("/live-interview/") || interview.livekit_room_name ? (
                              <Link to={`/live-interview/${interview.id}`} className="button button-small" style={{ display: "inline-block", marginTop: "4px" }}>
                                🎥 Join Live Interview Room
                              </Link>
                            ) : (
                              <a href={interview.meeting_link} target="_blank" rel="noreferrer">{interview.meeting_link}</a>
                            )}
                          </div>
                        )}
                        {!interview.meeting_link && interview.interview_mode === "online" && interview.status !== "cancelled" && (
                          <div>
                            <Link to={`/live-interview/${interview.id}`} className="button button-small" style={{ display: "inline-block", marginTop: "4px" }}>
                              🎥 Join Live Interview Room
                            </Link>
                          </div>
                        )}
                        {interview.location && interview.status !== "cancelled" && (
                          <div>
                            <strong>Location:</strong> <span>{interview.location}</span>
                          </div>
                        )}
                        {interview.notes_for_candidate && (
                          <div>
                            <strong>Preparation Notes:</strong> <span>{interview.notes_for_candidate}</span>
                          </div>
                        )}
                        {interview.cancellation_reason && (
                          <div>
                            <strong>Cancellation Reason:</strong> <span>{interview.cancellation_reason}</span>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
              </div>
            ) : (
              <p>No interviews scheduled yet.</p>
            )}
          </section>
          <section className="panel" id="candidate-saved-jobs">
            <div className="section-heading"><div><span className="eyebrow">Keep exploring</span><h2>Saved jobs</h2></div><span className="table-count">{items.savedJobs?.length || 0} saved</span></div>
            {items.savedJobs?.length ? items.savedJobs.map((job) => (
              <div className="saved-job-row" key={job.id}>
                <div className="job-company"><span className="company-avatar">{job.company.slice(0, 1).toUpperCase()}</span><div><Link to={`/jobs/${job.id}`}><strong>{job.title}</strong></Link><span>{job.company} Â· {job.location || "Location not specified"}</span></div></div>
                <div className="card-actions"><Link className="button button-secondary" to={`/jobs/${job.id}`}>View details</Link><button className="button" onClick={() => removeSavedJob(job)}>Remove</button></div>
              </div>
            )) : <p>No saved jobs yet. Browse jobs and select "Save job" to keep jobs handy.</p>}
          </section>
          <section className="panel" id="candidate-offers">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Career Milestones</span>
                <h2>Offers &amp; Onboarding</h2>
              </div>
            </div>
            <OffersAndJoiningModal
              role="candidate"
              onFeedback={handleChildFeedback}
              onUpdated={() => setInterviewRefreshSignal((n) => n + 1)}
            />
          </section>
          <section className="panel" id="candidate-resume-studio">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Smart Builder &amp; Matcher</span>
                <h2>AI Resume Studio</h2>
              </div>
            </div>
            <ResumeStudio
              onFeedback={handleChildFeedback}
              allowProfileSync
              lastProfileSyncedAt={profile?.last_resume_synced_at}
              onProfileSynced={applyCandidateProfile}
            />
          </section>
          <section className="panel" id="candidate-support">
            <SupportCenter role="candidate" embedded />
          </section>
          </div>
        </>}
        {role === "recruiter" && <>
          <aside className={`workspace-sidebar recruiter-sidebar ${sidebarCompact ? "compact-sidebar" : ""}`}>
            <div className="admin-identity recruiter-identity">
              <div className="recruiter-avatar-wrap">
                <span className="admin-avatar">{(fullName || "R").slice(0, 1).toUpperCase()}</span>
                <span className="recruiter-status-dot" title="Active recruiter session" aria-hidden="true" />
              </div>
              <div className="recruiter-identity-info">
                <strong>{fullName || "Recruiter"}</strong>
                <div className="recruiter-identity-meta">
                  <span className="recruiter-role-pill">Recruiter</span>
                  <span className="recruiter-company-pill">Talent Acquisition</span>
                </div>
              </div>
            </div>

            <div className="sidebar-group-collapsible-wrapper">
              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.recHiring ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("recHiring")}
                  aria-expanded={openGroups.recHiring}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                    Hiring &amp; Pipeline
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeRecruiterSection === "#recruiter-overview" ? "active" : ""}
                    href="#recruiter-overview"
                    onClick={() => setActiveRecruiterSection("#recruiter-overview")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                    </span>
                    Dashboard
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-pipeline" ? "active" : ""}
                    href="#recruiter-pipeline"
                    onClick={() => setActiveRecruiterSection("#recruiter-pipeline")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                    </span>
                    Hiring Pipeline (Kanban)
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-offers" ? "active" : ""}
                    href="#recruiter-offers"
                    onClick={() => setActiveRecruiterSection("#recruiter-offers")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                    </span>
                    Offers &amp; Onboarding
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-applicants" ? "active" : ""}
                    href="#recruiter-applicants"
                    onClick={() => setActiveRecruiterSection("#recruiter-applicants")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                    </span>
                    Applicants &amp; AI Match
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-interviews" ? "active" : ""}
                    href="#recruiter-interviews"
                    onClick={() => setActiveRecruiterSection("#recruiter-interviews")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    </span>
                    Interviews
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.recSourcing ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("recSourcing")}
                  aria-expanded={openGroups.recSourcing}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a8 8 0 0 0-8 8c0 3.37 2.07 6.27 5 7.45V20a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.55c2.93-1.18 5-4.08 5-7.45a8 8 0 0 0-8-8z"></path><line x1="10" y1="14" x2="14" y2="14"></line></svg>
                    AI &amp; Sourcing
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeRecruiterSection === "#recruiter-ai-copilot" ? "active" : ""}
                    href="#recruiter-ai-copilot"
                    onClick={() => setActiveRecruiterSection("#recruiter-ai-copilot")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a8 8 0 0 0-8 8c0 3.37 2.07 6.27 5 7.45V20a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.55c2.93-1.18 5-4.08 5-7.45a8 8 0 0 0-8-8z"></path><line x1="10" y1="14" x2="14" y2="14"></line></svg>
                    </span>
                    AI Hiring Copilot
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-tasks" ? "active" : ""}
                    href="#recruiter-tasks"
                    onClick={() => setActiveRecruiterSection("#recruiter-tasks")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                    </span>
                    Recruiter Tasks
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-talent-pool" ? "active" : ""}
                    href="#recruiter-talent-pool"
                    onClick={() => setActiveRecruiterSection("#recruiter-talent-pool")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                    </span>
                    Talent Pool
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-analytics" ? "active" : ""}
                    href="#recruiter-analytics"
                    onClick={() => setActiveRecruiterSection("#recruiter-analytics")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                    </span>
                    Analytics &amp; Reports
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-resume-studio" ? "active" : ""}
                    href="#recruiter-resume-studio"
                    onClick={() => setActiveRecruiterSection("#recruiter-resume-studio")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    </span>
                    AI Resume Studio
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.recAssessments ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("recAssessments")}
                  aria-expanded={openGroups.recAssessments}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    Assessments &amp; Jobs
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeRecruiterSection === "#recruiter-assessments" ? "active" : ""}
                    href="#recruiter-assessments"
                    onClick={() => setActiveRecruiterSection("#recruiter-assessments")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    </span>
                    Manage Tests
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-results" ? "active" : ""}
                    href="#recruiter-results"
                    onClick={() => setActiveRecruiterSection("#recruiter-results")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="7"></circle><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline></svg>
                    </span>
                    Assessment Results
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-proctoring-events" ? "active" : ""}
                    href="#recruiter-proctoring-events"
                    onClick={() => setActiveRecruiterSection("#recruiter-proctoring-events")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                    </span>
                    Proctoring alerts
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-jobs" ? "active" : ""}
                    href="#recruiter-jobs"
                    onClick={() => setActiveRecruiterSection("#recruiter-jobs")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                    </span>
                    Job postings
                  </a>
                  <Link to="/jobs">
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    </span>
                    Browse jobs
                  </Link>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.recTools ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("recTools")}
                  aria-expanded={openGroups.recTools}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><line x1="9" y1="9" x2="10" y2="9"></line><line x1="14" y1="9" x2="15" y2="9"></line><line x1="9" y1="13" x2="10" y2="13"></line><line x1="14" y1="13" x2="15" y2="13"></line></svg>
                    Company &amp; Tools
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeRecruiterSection === "#recruiter-company" ? "active" : ""}
                    href="#recruiter-company"
                    onClick={() => setActiveRecruiterSection("#recruiter-company")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><line x1="9" y1="9" x2="10" y2="9"></line><line x1="14" y1="9" x2="15" y2="9"></line><line x1="9" y1="13" x2="10" y2="13"></line><line x1="14" y1="13" x2="15" y2="13"></line></svg>
                    </span>
                    Company profile
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-demo-data" ? "active" : ""}
                    href="#recruiter-demo-data"
                    onClick={() => setActiveRecruiterSection("#recruiter-demo-data")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
                    </span>
                    Demo &amp; Test Data
                  </a>
                  <a
                    className={activeRecruiterSection === "#recruiter-qa-recording" ? "active" : ""}
                    href="#recruiter-qa-recording"
                    onClick={() => setActiveRecruiterSection("#recruiter-qa-recording")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="3" fill="currentColor"></circle></svg>
                    </span>
                    QA Screen Recording
                  </a>
                  <Link to="/support">
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    </span>
                    Help &amp; Support
                  </Link>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-compact-toggle-btn"
              onClick={() => setSidebarCompact((prev) => !prev)}
              title={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
              aria-label={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {sidebarCompact ? (
                  <polyline points="13 17 18 12 13 7"></polyline>
                ) : (
                  <polyline points="11 17 6 12 11 7"></polyline>
                )}
              </svg>
              <span className="sidebar-compact-text">{sidebarCompact ? "Expand" : "Compact"}</span>
            </button>
          </aside>
          <div className="workspace-main">

            {!profile && (
              <div className="status-banner status-banner-info recruiter-welcome-banner">
                <div className="status-banner-content">
                  <strong>Welcome to your Recruiter Workspace!</strong>
                  <p>Step 1: Set up your company profile below so candidates can learn about your organization.</p>
                </div>
                <a className="button button-secondary" href="#recruiter-company" onClick={() => setActiveRecruiterSection("#recruiter-company")}>Set Up Company Profile</a>
              </div>
            )}
            {profile && !profile.is_approved && (
              <div className="status-banner status-banner-warning recruiter-welcome-banner">
                <div className="status-banner-content">
                  <strong>Company Profile Pending Administrator Approval</strong>
                  <p>Your company profile for <em>{profile.name}</em> is awaiting administrator review. Job posting will be enabled once approved.</p>
                </div>
              </div>
            )}
            {profile && profile.is_approved && (
              <div className="status-banner status-banner-success recruiter-welcome-banner">
                <div className="status-banner-content">
                  <strong>Verified Employer: {profile.name}</strong>
                  <p>Your company profile is approved. You can post open positions, review applicants, and manage skill assessments.</p>
                </div>
              </div>
            )}

            <section className="panel profile-form-panel recruiter-overview" id="recruiter-overview">
              <div className="section-heading recruiter-overview-header">
                <div>
                  <span className="eyebrow">Recruiter workspace</span>
                  <h2>Hiring overview</h2>
                </div>
                <div className="recruiter-overview-actions">
                  <a className="button button-small" href="#recruiter-post-job" onClick={() => setActiveRecruiterSection("#recruiter-post-job")}>
                    + Post a Job
                  </a>
                  <a className="button button-secondary button-small" href="#recruiter-pipeline" onClick={() => setActiveRecruiterSection("#recruiter-pipeline")}>
                    View Pipeline
                  </a>
                </div>
              </div>
              <div className="stats-grid recruiter-stats-grid">
                {[
                  {
                    key: "jobs",
                    label: "Posted jobs",
                    hint: "Total requisition slots",
                    icon: (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                    ),
                  },
                  {
                    key: "active_jobs",
                    label: "Active jobs",
                    hint: "Accepting applicants",
                    icon: (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                    ),
                  },
                  {
                    key: "applications",
                    label: "Total applications",
                    hint: "Across all active openings",
                    icon: (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                    ),
                  },
                  {
                    key: "pending_applications",
                    label: "Pending applications",
                    hint: "Review & action required",
                    icon: (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    ),
                  },
                ].map(({ key, label, hint, icon }, index) => (
                  <div className={`stat-card stat-card-${index + 1} dashboard-metric-card metric-card-${["indigo", "emerald", "purple", "orange"][index % 4]}`} key={key}>
                    <div className="stat-card-header metric-card-top">
                      <span className="stat-card-label metric-card-title">{label}</span>
                      <span className="stat-card-icon-pill metric-card-icon-container" aria-hidden="true">{icon}</span>
                    </div>
                    <div className="metric-card-content">
                      <strong className="stat-value metric-card-value">
                        <AnimatedNumber value={recruiterStats?.[key] ?? 0} />
                      </strong>
                    </div>
                    <div className="metric-card-footer">
                      <span className="stat-card-hint metric-card-subtext">{hint}</span>
                      <span className="metric-card-trend trend-up">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15" /></svg>
                        <span>Active</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 21st.dev Style Recruitment Analytics & Funnel Progression */}
              <div className="recruiter-analytics-summary-panel">
                <div className="recruiter-analytics-card">
                  <div className="recruiter-card-header">
                    <div>
                      <span className="eyebrow">Pipeline Velocity</span>
                      <h3 className="recruiter-card-title">Recruitment Funnel Health</h3>
                    </div>
                    <span className="metric-pill">Real-time stats</span>
                  </div>
                  <div className="funnel-metrics-row">
                    <div className="funnel-metric-box">
                      <span className="funnel-metric-value">{recruiterStats?.jobs ?? items.length ?? 0}</span>
                      <span className="funnel-metric-label">Requisitions</span>
                    </div>
                    <div className="funnel-metric-arrow">&rarr;</div>
                    <div className="funnel-metric-box">
                      <span className="funnel-metric-value">{recruiterStats?.active_jobs ?? 0}</span>
                      <span className="funnel-metric-label">Live Openings</span>
                    </div>
                    <div className="funnel-metric-arrow">&rarr;</div>
                    <div className="funnel-metric-box">
                      <span className="funnel-metric-value">{recruiterStats?.applications ?? 0}</span>
                      <span className="funnel-metric-label">Applications</span>
                    </div>
                    <div className="funnel-metric-arrow">&rarr;</div>
                    <div className="funnel-metric-box highlight">
                      <span className="funnel-metric-value">{recruiterStats?.pending_applications ?? 0}</span>
                      <span className="funnel-metric-label">Need Action</span>
                    </div>
                  </div>
                  <div className="funnel-progress-track">
                    <div
                      className="funnel-progress-fill"
                      style={{
                        width: `${Math.min(100, Math.max(12, (((recruiterStats?.applications || 0) - (recruiterStats?.pending_applications || 0)) / Math.max(1, recruiterStats?.applications || 1)) * 100))}%`
                      }}
                    />
                  </div>
                  <div className="funnel-footnote">
                    <span>Screening Completion Ratio: {((((recruiterStats?.applications || 0) - (recruiterStats?.pending_applications || 0)) / Math.max(1, recruiterStats?.applications || 1)) * 100).toFixed(0)}%</span>
                    <a href="#recruiter-pipeline" onClick={() => setActiveRecruiterSection("#recruiter-pipeline")}>Open Kanban &rarr;</a>
                  </div>
                </div>

                <div className="recruiter-quick-actions-card">
                  <div className="recruiter-card-header">
                    <div>
                      <span className="eyebrow">Shortcuts</span>
                      <h3 className="recruiter-card-title">Quick Operations</h3>
                    </div>
                  </div>
                  <div className="quick-access-tiles">
                    <a className="quick-access-tile" href="#recruiter-post-job" onClick={() => setActiveRecruiterSection("#recruiter-post-job")}>
                      <span className="quick-tile-icon">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                      </span>
                      <div className="quick-tile-body">
                        <strong>Create Requisition</strong>
                        <span>Post new opening with AI criteria</span>
                      </div>
                    </a>
                    <a className="quick-access-tile" href="#recruiter-pipeline" onClick={() => setActiveRecruiterSection("#recruiter-pipeline")}>
                      <span className="quick-tile-icon">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                      </span>
                      <div className="quick-tile-body">
                        <strong>Manage Pipeline</strong>
                        <span>Move candidates through stages</span>
                      </div>
                    </a>
                    <a className="quick-access-tile" href="#recruiter-applicants" onClick={() => setActiveRecruiterSection("#recruiter-applicants")}>
                      <span className="quick-tile-icon">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                      </span>
                      <div className="quick-tile-body">
                        <strong>AI Skill Matching</strong>
                        <span>Review matched and missing skills</span>
                      </div>
                    </a>
                    <a className="quick-access-tile" href="#recruiter-interviews" onClick={() => setActiveRecruiterSection("#recruiter-interviews")}>
                      <span className="quick-tile-icon">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                      </span>
                      <div className="quick-tile-body">
                        <strong>Schedule Interviews</strong>
                        <span>Coordinate technical &amp; HR rounds</span>
                      </div>
                    </a>
                  </div>
                </div>
              </div>
              <div className="recruiter-activity-stream-panel" style={{ marginTop: "1.25rem" }}>
                <ActivityFeed
                  title="Talent Acquisition Stream"
                  subtitle="Recent applicant interactions and hiring activities"
                  activities={[
                    ...applicants.slice(0, 4).map((a) => ({
                      id: `app-${a.id}`,
                      type: "application",
                      title: `Applicant: ${a.candidate_name || "Candidate"}`,
                      description: `Applied for ${a.job_title || "Job"} · Score: ${a.match_score ? `${Number(a.match_score).toFixed(0)}%` : "Under review"}`,
                      badge: a.status,
                      timestamp: a.applied_at ? new Date(a.applied_at).toLocaleDateString() : "Recent",
                    })),
                    ...recruiterAssessments.slice(0, 2).map((asm) => ({
                      id: `asm-${asm.id}`,
                      type: "assessment",
                      title: `Assessment: ${asm.title}`,
                      description: `${asm.skill || "Technical"} · ${asm.questions_count || 5} questions`,
                      badge: asm.status || "Active",
                      timestamp: "Evaluation Ready",
                    })),
                  ].slice(0, 5)}
                  emptyMessage="No recent candidate applications yet. Share active job links to start receiving applicants."
                />
              </div>
            </section>
            <section className="panel profile-form-panel recruiter-company-card" id="recruiter-company">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Organization Details</span>
                  <h2>Company Profile</h2>
                </div>
                {profile && (
                  <span className={`status-badge ${profile.is_approved ? "status-badge-approved" : "status-badge-pending"}`}>
                    {profile.is_approved ? "Verified Employer" : "Pending Approval"}
                  </span>
                )}
              </div>
              <form className="profile-form" onSubmit={saveCompany}>
                <input required placeholder="Company name" value={companyDraft.name} onChange={(event) => setCompanyDraft({ ...companyDraft, name: event.target.value })} />
                <input placeholder="Website" value={companyDraft.website || ""} onChange={(event) => setCompanyDraft({ ...companyDraft, website: event.target.value })} />
                <input placeholder="Location" value={companyDraft.location || ""} onChange={(event) => setCompanyDraft({ ...companyDraft, location: event.target.value })} />
                <textarea className="full-width" placeholder="Company description" value={companyDraft.description || ""} onChange={(event) => setCompanyDraft({ ...companyDraft, description: event.target.value })} />
                <button className="button full-width" type="submit" disabled={saving}>{profile ? "Update Company" : "Create Company"}</button>
              </form>
            </section>
          <section className="panel profile-form-panel" id="recruiter-post-job">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Job Requisition</span>
                <h2>Post a Job</h2>
              </div>
              {editingJobId && (
                <span className="status-badge status-badge-pending">Editing Job #{editingJobId}</span>
              )}
            </div>
            {!profile && (
              <div className="status-banner status-banner-warning">
                <div className="status-banner-content">
                  <strong>Company Profile Required</strong>
                  <p>Please register your company profile above before creating job postings.</p>
                </div>
              </div>
            )}
            {profile && !profile.is_approved && (
              <div className="status-banner status-banner-info">
                <div className="status-banner-content">
                  <strong>Pending Approval</strong>
                  <p>Your company profile is awaiting admin approval. New job postings will be enabled once your company is approved.</p>
                </div>
              </div>
            )}
            <form className="profile-form" onSubmit={createJob}>
              <input required minLength="3" placeholder="Job title" value={jobDraft.title} onChange={(event) => setJobDraft({ ...jobDraft, title: event.target.value })} />
              <input placeholder="Location" value={jobDraft.location} onChange={(event) => setJobDraft({ ...jobDraft, location: event.target.value })} />
              <input type="number" min="0" max="60" placeholder="Minimum experience (years)" value={jobDraft.experience_min} onChange={(event) => setJobDraft({ ...jobDraft, experience_min: event.target.value })} />
              <input type="number" min="0" max="60" placeholder="Maximum experience (years)" value={jobDraft.experience_max} onChange={(event) => setJobDraft({ ...jobDraft, experience_max: event.target.value })} />
              <select value={jobDraft.employment_type} onChange={(event) => setJobDraft({ ...jobDraft, employment_type: event.target.value })}>
                <option value="full_time">Full Time</option><option value="part_time">Part Time</option><option value="contract">Contract</option><option value="internship">Internship</option>
              </select>
              <input type="number" min="0" step="0.01" placeholder="Minimum salary" value={jobDraft.salary_min} onChange={(event) => setJobDraft({ ...jobDraft, salary_min: event.target.value })} />
              <input type="number" min="0" step="0.01" placeholder="Maximum salary" value={jobDraft.salary_max} onChange={(event) => setJobDraft({ ...jobDraft, salary_max: event.target.value })} />
              <input minLength="3" maxLength="3" placeholder="Currency (e.g. INR)" value={jobDraft.salary_currency} onChange={(event) => setJobDraft({ ...jobDraft, salary_currency: event.target.value.toUpperCase() })} />
              <textarea required minLength="10" className="full-width" placeholder="Job description" value={jobDraft.description} onChange={(event) => setJobDraft({ ...jobDraft, description: event.target.value })} />
              <input className="full-width" placeholder="Required skills (comma separated)" value={jobDraft.skills} onChange={(event) => setJobDraft({ ...jobDraft, skills: event.target.value })} />
              <div className="card-actions full-width">
                <button className="button" type="submit" disabled={saving || !profile || (!editingJobId && !profile.is_approved)}>
                  {editingJobId ? "Save Changes" : "Submit for Approval"}
                </button>
                {editingJobId && <button className="button button-secondary" type="button" onClick={() => {
                  setEditingJobId(null);
                  setJobDraft({
                    title: "", description: "", location: "", employment_type: "full_time",
                    experience_min: "", experience_max: "", salary_min: "", salary_max: "",
                    salary_currency: "USD", skills: "",
                  });
                }}>Cancel Edit</button>}
              </div>
            </form>
          </section>
          <section className="panel" id="recruiter-jobs">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Active &amp; Draft Openings</span>
                <h2>Job Postings</h2>
              </div>
              <span className="table-count">{items.length} total</span>
            </div>
            {items.length ? items.map((job) => (
              <div className="job-select recruiter-job-item" key={job.id}>
                <div>
                  <strong>{job.title}</strong>
                  <span className="small-meta"> · {job.status} · {job.applications_count} applicants</span>
                </div>
                <div className="card-actions">
                  <button className="button button-secondary" onClick={() => loadApplicants(job.id)}>View applicants</button>
                  <button className="button button-secondary" onClick={() => editJob(job)}>Edit</button>
                  {job.status === "published" && <button className="button button-secondary" onClick={() => updateRecruiterJobStatus(job, "closed")}>Close</button>}
                  {job.status === "closed" && <button className="button" onClick={() => updateRecruiterJobStatus(job, "published")}>Reopen</button>}
                  {!job.applications_count && <button className="button button-danger" onClick={() => deleteRecruiterJob(job)}>Delete</button>}
                </div>
              </div>
            )) : <p>No jobs posted yet.</p>}
          </section>
          <section className="panel" id="recruiter-pipeline">
            <SmartHiringPipeline
              jobs={items}
              onSelectCandidate={(cId) => setSelectedCandidate360Id(cId)}
              onFeedback={handleChildFeedback}
            />
          </section>
          <section className="panel" id="recruiter-offers">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Offer &amp; Joining Lifecycle</span>
                <h2>Offers &amp; Onboarding Management</h2>
              </div>
            </div>
            <OffersAndJoiningModal
              role="recruiter"
              applicationId={selectedApplicationIdForOffers}
              onFeedback={handleChildFeedback}
              onUpdated={() => {
                setInterviewRefreshSignal((n) => n + 1);
                if (selectedJobId) loadApplicants(selectedJobId);
              }}
            />
          </section>
          <section className="panel" id="recruiter-applicants">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Applicant Tracking System</span>
                <h2>Applicants{selectedJobId && selectedJobId !== "all" ? " - Selected Job" : selectedJobId === "all" ? " - All Jobs" : ""}</h2>
              </div>
              <div className="card-actions">
                <select
                  aria-label="Select job to view applicants"
                  value={selectedJobId}
                  onChange={(event) => {
                    const val = event.target.value;
                    if (val) loadApplicants(val);
                  }}
                >
                  <option value="">Select job...</option>
                  <option value="all">All my jobs</option>
                  {items.map((job) => (
                    <option key={job.id} value={job.id}>{job.title} ({job.applications_count})</option>
                  ))}
                </select>
                {selectedJobId && selectedJobId !== "all" && (
                  <button
                    type="button"
                    className="button button-small"
                    disabled={applicantActionBusy}
                    onClick={triggerBatchMatch}
                  >
                    {applicantActionBusy ? "Matching..." : "Run AI Match for Job"}
                  </button>
                )}
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={applicantActionBusy || (!items.length && !applicants.length)}
                  onClick={() => openAssignModal([])}
                >
                  Assign Assessment
                </button>
              </div>
            </div>

            {selectedJobId && (
              <>
                <form className="applicant-filters-grid" onSubmit={(event) => { event.preventDefault(); loadApplicants(selectedJobId); }}>
                  <input
                    value={applicantSearch}
                    onChange={(event) => setApplicantSearch(event.target.value)}
                    placeholder="Search name, email, skills, or job title"
                    aria-label="Search applicants by name, email, skills, or job title"
                  />
                  <input
                    value={applicantSkill}
                    onChange={(event) => setApplicantSkill(event.target.value)}
                    placeholder="Filter by skill"
                  />
                  <input
                    value={applicantExperience}
                    onChange={(event) => setApplicantExperience(event.target.value)}
                    placeholder="Filter by experience"
                  />
                  <select
                    value={applicantStatusFilter}
                    onChange={(event) => setApplicantStatusFilter(event.target.value)}
                    aria-label="Filter applicants by status"
                  >
                    <option value="">All statuses</option>
                    {APPLICATION_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <select
                    value={applicantSortBy}
                    onChange={(event) => setApplicantSortBy(event.target.value)}
                    aria-label="Sort applicants"
                  >
                    <option value="newest">Newest applications</option>
                    <option value="oldest">Oldest applications</option>
                    <option value="match_desc">Highest AI match</option>
                    <option value="match_asc">Lowest AI match</option>
                  </select>
                  <div className="card-actions">
                    <button className="button button-small" type="submit">Apply Filters</button>
                    <button className="button button-secondary button-small" type="button" onClick={resetApplicantFilters}>Reset</button>
                  </div>
                </form>

                
              <div className="applicant-counts-bar">
                <span>
                  Showing <strong>{filteredApplicants.length}</strong> of{" "}
                  <strong>{applicants.length}</strong> applicants
                </span>

                <span>
                    Shortlisted:{" "}
                    <strong>
                        {applicants.filter((a) => a.status === "shortlisted").length}
                    </strong>
                  </span>

                <span>
                    Auto-Shortlisted (â‰¥70%):{" "}
                  <strong>
                   {applicants.filter((a) => a.shortlist_source === "automatic").length}
                  </strong>
                </span>

  <span>
    Eligible:{" "}
    <strong>
      {applicants.filter(
        (a) => a.match_score != null && Number(a.match_score) >= 70
      ).length}
    </strong>
  </span>
  <span>
    Not Eligible:{" "}
    <strong>
      {applicants.filter(
        (a) => a.match_score != null && Number(a.match_score) < 70
      ).length}
    </strong>
  </span>

  <span>
    Assessments Completed:{" "}
    <strong>
      {applicants.filter((a) => ["submitted", "completed"].includes(a.assessment_status)).length}
    </strong>
  </span>
</div>

              </>
            )}

            {applicantsLoading && <p className="loading-message" role="status">Loading applicants...</p>}

            {!applicantsLoading && filteredApplicants.length ? (
              <div className="applicant-cards-list">
                {filteredApplicants.map((applicant) => (
                  <article className="applicant-card" key={applicant.id}>
                    <div className="applicant-card-header">
                      <div>
                        <h3>{displayValue(applicant.candidate, "Candidate")}</h3>
                        <p className="small-meta">
                          {displayValue(applicant.email)} Â· {applicant.job_title} Â· Location: {displayValue(applicant.location)} Â· Applied {new Date(applicant.applied_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="badge-row">
                        <span className={getStatusBadgeClass(applicant.status)}>{formatStatusLabel(applicant.status)}</span>
                        {applicant.shortlist_source === "automatic" && (
                          <span className="status-badge status-badge-ai">Auto-Shortlisted (â‰¥70%)</span>
                        )}
                        {applicant.shortlist_source === "manual" && (
                          <span className="status-badge status-badge-neutral">Manual Shortlist</span>
                        )}
                        
                       {applicant.match_score != null ? (
  <>
    <span className={`status-badge ${
      Number(applicant.match_score) >= 70
        ? "status-badge-ai"
        : "status-badge-neutral"
    }`}>
      {Number(applicant.match_score) >= 70
        ? "Eligible"
        : "Not Eligible"}
    </span>

    <span className={`score-pill ${
      Number(applicant.match_score) >= 70
        ? "score-high"
        : Number(applicant.match_score) >= 45
        ? "score-mid"
        : "score-low"
    }`}>
      ATS Match: {Number(applicant.match_score).toFixed(1)}%
    </span>
  </>
                       ) : (
                       <span className="score-pill score-neutral">
                           Match Pending
                        </span>
                         )}

                      </div>
                    </div>

                    <div className="applicant-card-grid">
                      <div><strong>Summary:</strong> <span>{displayValue(applicant.summary)}</span></div>
                      <div><strong>Education:</strong> <span>{displayValue(applicant.education)}</span></div>
                      <div><strong>Experience:</strong> <span>{displayValue(applicant.experience)}</span></div>
                      <div><strong>Projects:</strong> <span>{displayValue(applicant.projects)}</span></div>
                      <div><strong>Certifications:</strong> <span>{displayValue(applicant.certifications)}</span></div>
                      <div>
                        <strong>Technical Skills:</strong>{" "}
                        {applicant.skills?.length ? applicant.skills.join(", ") : "Not provided"}
                      </div>
                    </div>

                    <div className="applicant-ai-strip">
                      <div>
                        <strong>Matched Skills:</strong> {applicant.matched_skills?.join(", ") || "None"}
                        {" Â· "}
                        <strong>Missing Skills:</strong> {applicant.missing_skills?.join(", ") || "None"}
                      </div>
                      {applicant.matching_explanation && (
                        <p className="small-meta">{applicant.matching_explanation}</p>
                      )}
                      <div className="small-meta">
                        {applicant.assessment_title && (
                          <><strong>Assessment:</strong> {applicant.assessment_title} Â· </>
                        )}
                        <strong>Test Invite:</strong> {formatInvitationStatus(applicant.invitation_status)}
                        {" Â· "}
                        <strong>Test Status:</strong> {formatAssessmentStatus(applicant.assessment_status)}
                        {applicant.assessment_score != null && (
                          <> Â· <strong>Result:</strong> {applicant.assessment_score}/{applicant.assessment_max_score ?? "â€”"}</>
                        )}
                        {applicant.assessment_completed_at && (
                          <> Â· Completed {new Date(applicant.assessment_completed_at).toLocaleDateString()}</>
                        )}
                      </div>
                      {applicant.invitation_error && (
                        <p className="resume-error small-meta">Email warning: {applicant.invitation_error}</p>
                      )}
                      {(applicant.decision_reason || applicant.decision_note || applicant.decided_at) && (
                        <div className="decision-summary-strip">
                          <div>
                            <strong>Decision Record:</strong>{" "}
                            <span>{applicant.decision_reason || formatStatusLabel(applicant.status)}</span>
                            {applicant.decided_at && (
                              <span className="small-meta"> Â· {new Date(applicant.decided_at).toLocaleString()}</span>
                            )}
                            {applicant.decided_by_name && (
                              <span className="small-meta"> Â· By {applicant.decided_by_name}</span>
                            )}
                          </div>
                          {applicant.decision_note && <p className="small-meta">{applicant.decision_note}</p>}
                        </div>
                      )}
                      {applicant.latest_email_notification && (
                        <div className="notif-inline-strip">
                          <strong>Last Email ({formatNotificationType(applicant.latest_email_notification.notification_type)}):</strong>
                          <span className={getStatusBadgeClass(applicant.latest_email_notification.status)}>
                            {applicant.latest_email_notification.status.toUpperCase()}
                          </span>
                          {applicant.latest_email_notification.error_message && (
                            <span className="resume-error small-meta">{applicant.latest_email_notification.error_message}</span>
                          )}
                          {applicant.latest_email_notification.status === "failed" && (
                            <button
                              type="button"
                              className="button button-secondary button-small"
                              disabled={retryingCardNotifId === applicant.latest_email_notification.id}
                              onClick={() => handleRetryCardNotification(applicant.latest_email_notification.id)}
                            >
                              {retryingCardNotifId === applicant.latest_email_notification.id ? "Retrying..." : "Retry Email"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="applicant-card-actions">
                      <div className="card-actions">
                        <button type="button" className="button button-small" onClick={() => openCandidateProfile(applicant.id)}>
                          View Candidate Profile
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => setSelectedCandidate360Id(applicant.candidate_id || applicant.id)}
                        >
                          Candidate 360°
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => {
                            setSelectedApplicationIdForOffers(applicant.id);
                            window.location.hash = "#recruiter-offers";
                          }}
                        >
                          Offer / Onboarding
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => setProctoringEvidenceModalState({ assignmentId: applicant.assignment_id || applicant.assessment_id, candidateName: applicant.candidate })}
                        >
                          Proctoring Evidence
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => downloadResume(applicant.resume_id ? { id: applicant.resume_id, original_filename: applicant.resume_filename || `${applicant.candidate}-resume` } : null)}
                        >
                          Download Resume
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          disabled={applicantActionBusy || applicant.status === "withdrawn"}
                          onClick={() => triggerApplicantMatch(applicant.id)}
                        >
                          Refresh ATS Match
                        </button>
                        {applicant.status === "shortlisted" && (
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            disabled={applicantActionBusy}
                            onClick={() => openAssignModal([applicant.id])}
                          >
                            Assign Assessment
                          </button>
                        )}
                        {!["withdrawn", "rejected", "accepted", "hired"].includes(applicant.status) && (
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            disabled={applicantActionBusy}
                            onClick={() => setInterviewModalState({ mode: "schedule", applicant, existingRoundCount: 0 })}
                          >
                            Schedule Interview
                          </button>
                        )}
                        {!["withdrawn", "rejected", "selected", "accepted", "hired"].includes(applicant.status) && (
                          <button
                            type="button"
                            className="button button-small"
                            disabled={applicantActionBusy}
                            onClick={() => setDecisionModalState({ applicant, initialMode: "select" })}
                          >
                            Select
                          </button>
                        )}
                        {applicant.status === "selected" && (
                          <button
                            type="button"
                            className="button button-small"
                            disabled={applicantActionBusy}
                            onClick={() => setDecisionModalState({ applicant, initialMode: "accept" })}
                          >
                            Mark Accepted
                          </button>
                        )}
                        {!["withdrawn", "rejected", "accepted", "hired"].includes(applicant.status) && (
                          <button
                            type="button"
                            className="button button-danger button-small"
                            disabled={applicantActionBusy}
                            onClick={() => setDecisionModalState({ applicant, initialMode: "reject" })}
                          >
                            Reject
                          </button>
                        )}
                      </div>
                      <select
                        aria-label={`Update status for ${applicant.candidate}`}
                        value={applicant.status}
                        disabled={applicant.status === "withdrawn" || applicantActionBusy}
                        onChange={(event) => updateApplicantStatus(applicant.id, event.target.value)}
                      >
                        {APPLICATION_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value} disabled={opt.value === "withdrawn" && applicant.status !== "withdrawn"}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              !applicantsLoading && <p>{selectedJobId ? "No applicants match these filters." : "Select a job above or click View applicants on a job posting to review candidates."}</p>
            )}
          </section>
          <RecruiterInterviews
            jobs={items}
            refreshSignal={interviewRefreshSignal}
            onOpenInterviewAction={(mode, interview) => setInterviewModalState({ mode, interview })}
            onOpenScorecard={(interview) => setScorecardModalState(interview)}
            onNotificationsUpdated={() => setInterviewRefreshSignal((n) => n + 1)}
            onFeedback={handleChildFeedback}
          />
          <RecruiterAssessments
            jobs={items}
            onAssessmentsChanged={setRecruiterAssessments}
            onFeedback={handleChildFeedback}
          />
          <RecruiterAssessmentResults
            jobs={items}
            refreshSignal={resultsRefreshSignal}
            onFeedback={handleChildFeedback}
          />
          <section className="panel profile-form-panel" id="recruiter-proctoring-events">
            <div className="section-heading">
              <div><span className="eyebrow">Assessment monitoring</span><h2>Proctoring Events</h2></div>
              <span className="table-count">{proctoringEvents.length} alerts</span>
            </div>
            {proctoringEvents.length ? proctoringEvents.map((event) => (
              <div className="admin-row proctoring-event-row" key={event.id}>
                <div>
                  <strong>{({
                    camera_missing: "Camera unavailable",
                    camera_disconnected: "Camera disconnected",
                    face_not_detected: "Face not detected",
                    multiple_faces_detected: "Multiple faces detected",
                    tab_switch: "Tab switched",
                    fullscreen_exit: "Fullscreen exited",
                  })[event.event_type] || event.event_type}</strong>
                  <span>{event.candidate_name} · {event.job_title} · {event.assessment_title}</span>
                  <span>{event.created_at ? new Date(event.created_at).toLocaleString() : "Time unavailable"}</span>
                </div>
                <span className="role-pill">Alert</span>
              </div>
            )) : <p>No proctoring events recorded yet.</p>}
            <p className="small-meta">Proctoring alerts are for review only and do not automatically disqualify candidates.</p>
          </section>
          <section className="panel" id="recruiter-ai-copilot">
            <AiHiringCopilot onFeedback={handleChildFeedback} />
          </section>
          <section className="panel" id="recruiter-tasks">
            <RecruiterTasks onFeedback={handleChildFeedback} />
          </section>
          <section className="panel" id="recruiter-talent-pool">
            <TalentPool
              onSelectCandidate={(cId) => setSelectedCandidate360Id(cId)}
              onFeedback={handleChildFeedback}
            />
          </section>
          <section className="panel" id="recruiter-analytics">
            <RecruitmentAnalytics onFeedback={handleChildFeedback} />
          </section>
          <section className="panel" id="recruiter-resume-studio">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Enterprise Sourcing</span>
                <h2>AI Resume Studio</h2>
              </div>
            </div>
            <ResumeStudio onFeedback={handleChildFeedback} />
          </section>
          <section className="panel" id="recruiter-demo-data">
            <DemoDataManagement onFeedback={handleChildFeedback} />
          </section>
          <section className="panel" id="recruiter-qa-recording">
            <QAScreenRecorder onFeedback={handleChildFeedback} />
          </section>
          </div>
          {assignModalOpen && (
            <AssignAssessmentModal
              open={assignModalOpen}
              onClose={() => { setAssignModalOpen(false); setAssignInitialIds([]); }}
              shortlistedApplicants={applicants.filter((a) => a.status === "shortlisted")}
              assessments={recruiterAssessments}
              initialSelectedIds={assignInitialIds}
              onAssigned={async (summary) => {
                setResultsRefreshSignal((n) => n + 1);
                if (selectedJobId) {
                  await loadApplicants(selectedJobId);
                }
                const parts = [];
                if (summary?.sent_count) parts.push(`${summary.sent_count} invitation(s) sent`);
                if (summary?.failed_count) parts.push(`${summary.failed_count} failed email delivery`);
                if (summary?.skipped_count) parts.push(`${summary.skipped_count} already assigned`);
                handleChildFeedback(
                  parts.length ? `Assessment assignment updated: ${parts.join(", ")}.` : "Assessment assignment processed.",
                  Boolean(summary?.failed_count && !summary?.sent_count)
                );
              }}
            />
          )}
          <ApplicantProfileModal
            applicant={selectedApplicantDetail}
            loading={detailLoading}
            refreshKey={interviewRefreshSignal}
            onClose={() => setSelectedApplicantDetail(null)}
            onStatusChange={updateApplicantStatus}
            onDownloadResume={downloadResume}
            onRefreshMatch={triggerApplicantMatch}
            onOpenDecision={(app, initialMode) => setDecisionModalState({ applicant: app, initialMode })}
            onScheduleInterview={(app, existingRoundCount) =>
              setInterviewModalState({ mode: "schedule", applicant: app, existingRoundCount: existingRoundCount || 0 })
            }
            onInterviewAction={(mode, interview) => setInterviewModalState({ mode, interview })}
            onNotificationRetried={() => setInterviewRefreshSignal((n) => n + 1)}
            onFeedback={handleChildFeedback}
            actionBusy={applicantActionBusy}
            onView360={(cId) => setSelectedCandidate360Id(cId)}
            onViewOffers={(appId) => {
              setSelectedApplicationIdForOffers(appId);
              setSelectedApplicantDetail(null);
              window.location.hash = "#recruiter-offers";
            }}
            onOpenScorecard={(iv) => setScorecardModalState(iv)}
            onReviewProctoring={(data) => setProctoringEvidenceModalState(data)}
          />
          <Candidate360Modal
            open={Boolean(selectedCandidate360Id)}
            candidateId={selectedCandidate360Id}
            onClose={() => setSelectedCandidate360Id(null)}
            onFeedback={handleChildFeedback}
          />
          <ScorecardModal
            open={Boolean(scorecardModalState)}
            interview={scorecardModalState}
            onClose={() => setScorecardModalState(null)}
            onDecisionCompleted={() => {
              setInterviewRefreshSignal((n) => n + 1);
              if (selectedJobId) loadApplicants(selectedJobId);
            }}
            onFeedback={handleChildFeedback}
          />
          <ProctoringEvidenceModal
            open={Boolean(proctoringEvidenceModalState)}
            {...proctoringEvidenceModalState}
            onClose={() => setProctoringEvidenceModalState(null)}
            onFeedback={handleChildFeedback}
          />
          {decisionModalState && (
            <DecisionActionModal
              applicant={decisionModalState.applicant}
              initialMode={decisionModalState.initialMode}
              onClose={() => setDecisionModalState(null)}
              onCompleted={handleDecisionCompleted}
            />
          )}
          {interviewModalState && (
            <InterviewModal
              mode={interviewModalState.mode}
              applicant={interviewModalState.applicant || null}
              interview={interviewModalState.interview || null}
              existingRoundCount={interviewModalState.existingRoundCount || 0}
              onClose={() => setInterviewModalState(null)}
              onCompleted={handleInterviewCompleted}
            />
          )}
        </>}
        {role === "admin" && <>
          <aside className={`admin-sidebar ${sidebarCompact ? "compact-sidebar" : ""}`}>
            <div className="admin-identity">
              <span className="admin-avatar">{(fullName || "A").slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{fullName}</strong>
                <span>Platform admin</span>
              </div>
            </div>

            <div className="sidebar-group-collapsible-wrapper">
              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.adminOverview ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("adminOverview")}
                  aria-expanded={openGroups.adminOverview}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                    Overview
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeAdminSection === "#admin-overview" ? "active" : ""}
                    href="#admin-overview"
                    onClick={() => setActiveAdminSection("#admin-overview")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                    </span>
                    Dashboard
                  </a>
                  <Link to="/jobs">
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    </span>
                    Browse Jobs
                  </Link>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.adminModeration ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("adminModeration")}
                  aria-expanded={openGroups.adminModeration}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    Platform Moderation
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeAdminSection === "#admin-users" ? "active" : ""}
                    href="#admin-users"
                    onClick={() => setActiveAdminSection("#admin-users")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                    </span>
                    Users Management
                  </a>
                  <a
                    className={activeAdminSection === "#admin-jobs" ? "active" : ""}
                    href="#admin-jobs"
                    onClick={() => setActiveAdminSection("#admin-jobs")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                    </span>
                    Jobs Management
                  </a>
                  <a
                    className={activeAdminSection === "#admin-question-bank" ? "active" : ""}
                    href="#admin-question-bank"
                    onClick={() => setActiveAdminSection("#admin-question-bank")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    </span>
                    Question Bank
                  </a>
                  <a
                    className={activeAdminSection === "#admin-interviews" ? "active" : ""}
                    href="#admin-interviews"
                    onClick={() => setActiveAdminSection("#admin-interviews")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    </span>
                    Interviews
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.adminMonitoring ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("adminMonitoring")}
                  aria-expanded={openGroups.adminMonitoring}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    Monitoring &amp; Audit
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeAdminSection === "#admin-notifications" ? "active" : ""}
                    href="#admin-notifications"
                    onClick={() => setActiveAdminSection("#admin-notifications")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                    </span>
                    Email Logs
                  </a>
                  <a
                    className={activeAdminSection === "#admin-classification-analyzer" ? "active" : ""}
                    href="#admin-classification-analyzer"
                    onClick={() => setActiveAdminSection("#admin-classification-analyzer")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                    </span>
                    Data Classification
                  </a>
                </div>
              </div>

              <div className={`sidebar-group sidebar-group-collapsible ${openGroups.adminTools ? "expanded" : "collapsed"}`}>
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  onClick={() => toggleGroup("adminTools")}
                  aria-expanded={openGroups.adminTools}
                >
                  <span className="sidebar-group-header-title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                    Administration &amp; Tools
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </span>
                </button>
                <div className="sidebar-group-items">
                  <a
                    className={activeAdminSection === "#admin-support" ? "active" : ""}
                    href="#admin-support"
                    onClick={() => setActiveAdminSection("#admin-support")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    </span>
                    Support Management
                  </a>
                  <a
                    className={activeAdminSection === "#admin-demo-data" ? "active" : ""}
                    href="#admin-demo-data"
                    onClick={() => setActiveAdminSection("#admin-demo-data")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
                    </span>
                    Demo &amp; Test Data
                  </a>
                  <a
                    className={activeAdminSection === "#admin-qa-recording" ? "active" : ""}
                    href="#admin-qa-recording"
                    onClick={() => setActiveAdminSection("#admin-qa-recording")}
                  >
                    <span className="sidebar-nav-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="3" fill="currentColor"></circle></svg>
                    </span>
                    QA Screen Recording
                  </a>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-compact-toggle-btn"
              onClick={() => setSidebarCompact((prev) => !prev)}
              title={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
              aria-label={sidebarCompact ? "Expand sidebar navigation" : "Collapse to compact sidebar"}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {sidebarCompact ? (
                  <polyline points="13 17 18 12 13 7"></polyline>
                ) : (
                  <polyline points="11 17 6 12 11 7"></polyline>
                )}
              </svg>
              <span className="sidebar-compact-text">{sidebarCompact ? "Expand" : "Compact"}</span>
            </button>

            <button type="button" className="admin-logout" onClick={logout}>Log out</button>
          </aside>
          <div className="admin-main" style={{ "--admin-dashboard-zoom": `${dashboardZoom}%` }}>
            <section className="admin-overview" id="admin-overview">
              <div className="section-heading">
                <div><span className="eyebrow">Platform overview</span><h2>Dashboard insights</h2></div>
                <div className="admin-overview-actions">
                  <span className="live-indicator">Live database</span>
                  <div className="dashboard-zoom-controls" role="group" aria-label="Dashboard zoom controls">
                    <button type="button" aria-label="Zoom out dashboard" title="Zoom out" disabled={dashboardZoom <= 90} onClick={() => setDashboardZoom((zoom) => Math.max(90, zoom - 5))}>−</button>
                    <span aria-live="polite">{dashboardZoom}%</span>
                    <button type="button" aria-label="Zoom in dashboard" title="Zoom in" disabled={dashboardZoom >= 115} onClick={() => setDashboardZoom((zoom) => Math.min(115, zoom + 5))}>+</button>
                    <button type="button" aria-label="Reset dashboard zoom" title="Reset zoom" disabled={dashboardZoom === 100} onClick={() => setDashboardZoom(100)}>Reset</button>
                  </div>
                </div>
              </div>
              {systemStatus && (
                <div className="badge-row" style={{ marginBottom: "14px" }}>
                  <span className={`status-badge ${systemStatus.smtp_configured ? "status-badge-success" : "status-badge-danger"}`}>
                    SMTP Email: {systemStatus.smtp_configured ? "Configured" : `Missing ${systemStatus.missing_smtp_vars.join(", ")}`}
                  </span>
                  <span className="status-badge status-badge-info">
                    Assessment Generator: {systemStatus.ai_configured ? `External (${systemStatus.ai_provider})` : "Built-in Skill Engine"}
                  </span>
                  <span className={`status-badge ${systemStatus.tesseract_available ? "status-badge-success" : "status-badge-neutral"}`}>
                    OCR: {systemStatus.tesseract_available ? "Tesseract Ready" : "Not on PATH"}
                  </span>
                </div>
              )}
              <div className="stats-grid admin-stats-grid">
                {[
                  [
                    "users",
                    "Total users",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>,
                    "Registered platform accounts"
                  ],
                  [
                    "candidates",
                    "Candidates",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>,
                    "Active job seekers"
                  ],
                  [
                    "recruiters",
                    "Recruiters",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>,
                    "Talent acquisition partners"
                  ],
                  [
                    "jobs",
                    "Total jobs",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>,
                    "Platform job requisitions"
                  ],
                  [
                    "active_jobs",
                    "Active jobs",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>,
                    "Currently accepting applicants"
                  ],
                  [
                    "applications",
                    "Applications",
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>,
                    "Total candidate submissions"
                  ],
                ].map(([key, label, icon, hint], index) => (
                  <div className={`stat-card stat-card-${index + 1} dashboard-metric-card metric-card-${["purple", "blue", "emerald", "indigo", "rose", "mint"][index % 6]}`} key={key}>
                    <div className="stat-card-header metric-card-top">
                      <span className="stat-card-label metric-card-title">{label}</span>
                      <span className="stat-card-icon-pill metric-card-icon-container" aria-hidden="true">{icon}</span>
                    </div>
                    <div className="metric-card-content">
                      <div className="metric-card-value">
                        <AnimatedNumber value={stats?.[key] ?? 0} />
                      </div>
                    </div>
                    <div className="metric-card-footer">
                      <span className="stat-card-hint metric-card-subtext">{hint}</span>
                      <span className="metric-card-trend trend-up">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15" /></svg>
                        <span>Live</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="analytics-grid">
                <AnalyticsChart title="New registrations" data={adminTrends.registrations} color="chart-purple" />
                <AnalyticsChart title="Job applications" data={adminTrends.applications} color="chart-mint" />
              </div>
              <div className="admin-analytics-duo-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem", marginTop: "1.25rem" }}>
                <FunnelVisualizer
                  title="Platform Conversion Funnel"
                  subtitle="System-wide candidate pipeline & engagement"
                  totalCount={stats?.applications || adminJobs.length || 0}
                  stages={[
                    { label: "Registered Accounts", count: stats?.users ?? 0, color: "primary" },
                    { label: "Active Candidates", count: stats?.candidates ?? 0, color: "blue" },
                    { label: "Active Requisitions", count: stats?.active_jobs ?? 0, color: "purple" },
                    { label: "Job Applications", count: stats?.applications ?? 0, color: "success" },
                  ]}
                />
                <ActivityFeed
                  title="Platform Activity Feed"
                  subtitle="Recent platform moderation & user actions"
                  activities={[
                    ...adminJobs.slice(0, 3).map((j) => ({
                      id: `job-${j.id}`,
                      type: "job",
                      title: `Job: ${j.title}`,
                      description: `${j.company || "Company"} · Status: ${j.status}`,
                      badge: j.status,
                      timestamp: "Recent",
                    })),
                    ...adminUsers.slice(0, 3).map((u) => ({
                      id: `user-${u.id}`,
                      type: "user",
                      title: `Account: ${u.full_name}`,
                      description: `${u.email} · Role: ${u.role}`,
                      badge: u.role,
                      timestamp: u.is_active ? "Active" : "Disabled",
                    })),
                    ...proctoringEvents.slice(0, 2).map((e) => ({
                      id: `proc-${e.id}`,
                      type: "assessment",
                      title: `Alert: ${e.candidate_name || "Candidate"}`,
                      description: `${e.event_type} during ${e.assessment_title || "assessment"}`,
                      badge: "Review",
                      timestamp: e.created_at ? new Date(e.created_at).toLocaleTimeString() : "Recent",
                    })),
                  ].slice(0, 6)}
                  emptyMessage="No recent platform moderation events to report."
                />
              </div>
            </section>
            <section className="panel admin-table-panel" id="admin-jobs">
              <div className="section-heading"><div><span className="eyebrow">Moderation</span><h2>Job management</h2></div><span className="table-count">{filteredJobs.length} jobs</span></div>
              <div className="admin-filters">
                <input aria-label="Search jobs" placeholder="Search title or company" value={jobSearch} onChange={(event) => { setJobSearch(event.target.value); setJobPage(1); }} />
                <select aria-label="Filter jobs by status" value={jobStatusFilter} onChange={(event) => { setJobStatusFilter(event.target.value); setJobPage(1); }}>
                  <option value="">All statuses</option><option value="pending">Pending</option><option value="published">Published</option><option value="closed">Closed</option><option value="draft">Draft</option><option value="disabled">Disabled</option>
                </select>
                <select aria-label="Filter jobs by company" value={jobCompanyFilter} onChange={(event) => { setJobCompanyFilter(event.target.value); setJobPage(1); }}>
                  <option value="">All companies</option>{[...new Set(adminJobs.map((job) => job.company))].sort().map((company) => <option key={company} value={company}>{company}</option>)}
                </select>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Job title</th><th>Company</th><th>Status</th><th>Action</th></tr></thead><tbody>
                {pagedJobs.map((job) => <tr key={job.id}><td data-label="Job title"><strong>{job.title}</strong><span>{job.location || "Location not specified"}</span></td><td data-label="Company">{job.company}</td><td data-label="Status"><span className={`table-status status-${job.status}`}>{job.status.replaceAll("_", " ")}</span></td><td data-label="Action"><select aria-label={`Update status for ${job.title}`} value={job.status} onChange={(event) => updateJobStatus(job.id, event.target.value)}><option value="draft">Draft</option><option value="pending">Pending</option><option value="published">Published</option><option value="closed">Closed</option><option value="disabled">Disabled</option></select></td></tr>)}
                {!pagedJobs.length && <tr><td colSpan="4" className="table-empty">No jobs match these filters.</td></tr>}
              </tbody></table></div>
              {jobPageCount > 1 && <div className="table-pagination"><span>Page {jobPage} of {jobPageCount}</span><button className="button button-secondary" disabled={jobPage <= 1} onClick={() => setJobPage((page) => page - 1)}>Previous</button><button className="button button-secondary" disabled={jobPage >= jobPageCount} onClick={() => setJobPage((page) => page + 1)}>Next</button></div>}
            </section>
            <section className="panel admin-table-panel" id="admin-assessment-recordings">
              <div className="section-heading">
                <div><span className="eyebrow">Assessment monitoring</span><h2>Assessment Recordings</h2></div>
                <span className="table-count">{assessmentRecordings.length} recordings</span>
              </div>
              {activeRecording && (
                <div className="recording-playback">
                  <div className="section-heading">
                    <h3>Recording playback</h3>
                    <button className="button button-secondary" onClick={() => setActiveRecording(null)}>Close</button>
                  </div>
                  <video key={activeRecording.id} controls playsInline preload="metadata" src={activeRecording.url} style={{ width: "100%", maxHeight: "480px", background: "#111", borderRadius: "12px" }}>
                    Your browser does not support video playback.
                  </video>
                </div>
              )}
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>Candidate</th><th>Assessment / Job</th><th>Duration</th><th>File size</th><th>Consent</th><th>Uploaded</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {assessmentRecordings.map((recording) => (
                      <tr key={recording.id}>
                        <td data-label="Candidate"><strong>{recording.candidate_name || "Unknown"}</strong><span>{recording.candidate_email || "No email"}</span></td>
                        <td data-label="Assessment / Job"><strong>{recording.assessment_title || "Assessment"}</strong><span>{recording.job_title || "Job not available"}</span></td>
                        <td data-label="Duration">{Math.floor((recording.duration_seconds || 0) / 60)}m {(recording.duration_seconds || 0) % 60}s</td>
                        <td data-label="File size">{((recording.file_size_bytes || 0) / (1024 * 1024)).toFixed(2)} MB</td>
                        <td data-label="Consent"><span className={`table-status ${recording.consent_given ? "status-active" : "status-disabled"}`}>{recording.consent_given ? "Given" : "Not given"}</span></td>
                        <td data-label="Uploaded">{recording.uploaded_at ? new Date(recording.uploaded_at).toLocaleString() : "—"}</td>
                        <td data-label="Status"><span className={`table-status status-${recording.status}`}>{recording.status}</span></td>
                        <td data-label="Action">
                          <button className="button button-secondary" disabled={recording.status !== "uploaded" || recordingPlaybackLoading === recording.id} onClick={() => openRecordingPlayback(recording.id)}>
                            {recordingPlaybackLoading === recording.id ? "Loading..." : "Play"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!assessmentRecordings.length && <tr><td colSpan="8" className="table-empty">No assessment recordings uploaded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel admin-table-panel" id="admin-users">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Access control</span>
                  <h2>User management</h2>
                </div>
                <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
                  <span className="table-count">{filteredUsers.length} accounts</span>
                  <button
                    type="button"
                    className="button"
                    onClick={() => setCreateRecruiterModalOpen(true)}
                  >
                    + Add Recruiter
                  </button>
                </div>
              </div>
              <div className="admin-filters">
                <input aria-label="Search users" placeholder="Search name or email" value={userSearch} onChange={(event) => { setUserSearch(event.target.value); setUserPage(1); }} />
                <select aria-label="Filter users by role" value={userRoleFilter} onChange={(event) => { setUserRoleFilter(event.target.value); setUserPage(1); }}>
                  <option value="">All roles</option><option value="admin">Admin</option><option value="candidate">Candidate</option><option value="recruiter">Recruiter</option>
                </select>
                <select aria-label="Filter users by status" value={userStatusFilter} onChange={(event) => { setUserStatusFilter(event.target.value); setUserPage(1); }}>
                  <option value="">All account statuses</option><option value="true">Active</option><option value="false">Disabled</option>
                </select>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Email address</th><th>Role</th><th>Account status</th><th>Action</th></tr></thead><tbody>
                {pagedUsers.map((user) => <tr key={user.id}><td data-label="User"><strong>{user.full_name}</strong></td><td data-label="Email address">{user.email}</td><td data-label="Role"><span className="role-pill">{user.role}</span></td><td data-label="Account status"><span className={`table-status ${user.is_active ? "status-active" : "status-disabled"}`}>{user.is_active ? "Active" : "Disabled"}</span></td><td data-label="Action"><button className={`button ${user.is_active ? "button-secondary" : ""}`} disabled={user.id === currentUserId} onClick={() => updateUserStatus(user.id, user.is_active)}>{user.is_active ? "Disable" : "Enable"}</button></td></tr>)}
                {!pagedUsers.length && <tr><td colSpan="5" className="table-empty">No accounts match these filters.</td></tr>}
              </tbody></table></div>
              {userPageCount > 1 && <div className="table-pagination"><span>Page {userPage} of {userPageCount}</span><button className="button button-secondary" disabled={userPage <= 1} onClick={() => setUserPage((page) => page - 1)}>Previous</button><button className="button button-secondary" disabled={userPage >= userPageCount} onClick={() => setUserPage((page) => page + 1)}>Next</button></div>}
              {createRecruiterModalOpen && (
                <CreateRecruiterModal
                  open={createRecruiterModalOpen}
                  onClose={() => setCreateRecruiterModalOpen(false)}
                  onCreated={handleRecruiterCreated}
                  companies={adminCompanies}
                />
              )}
            </section>
            <section className="panel admin-table-panel">
              <div className="section-heading"><div><span className="eyebrow">Company review</span><h2>Company approvals</h2></div></div>
              {adminCompanies.length ? adminCompanies.map((company) => <div className="admin-row company-approval-row" key={company.id}><div><strong>{company.name}</strong><span>{company.location || "Location not specified"} Â· {company.is_approved ? "Approved" : "Pending approval"}</span></div><button className={company.is_approved ? "button button-secondary" : "button"} onClick={() => updateCompanyStatus(company.id, company.is_approved)}>{company.is_approved ? "Revoke approval" : "Approve company"}</button></div>) : <p>No companies available.</p>}
            </section>
            <section className="panel admin-table-panel" id="admin-proctoring-events">
              <div className="section-heading">
                <div><span className="eyebrow">Assessment monitoring</span><h2>Proctoring Events</h2></div>
                <span className="table-count">{proctoringEvents.length} alerts</span>
              </div>
              {proctoringEvents.length ? proctoringEvents.map((event) => (
                <div className="admin-row proctoring-event-row" key={event.id}>
                  <div>
                    <strong>{({
                      camera_missing: "Camera unavailable",
                      camera_disconnected: "Camera disconnected",
                      face_not_detected: "Face not detected",
                      multiple_faces_detected: "Multiple faces detected",
                      tab_switch: "Tab switched",
                      fullscreen_exit: "Fullscreen exited",
                    })[event.event_type] || event.event_type}</strong>
                    <span>{event.candidate_name} Â· {event.job_title} Â· {event.assessment_title}</span>
                    <span>{event.created_at ? new Date(event.created_at).toLocaleString() : "Time unavailable"}</span>
                  </div>
                  <span className="role-pill">Alert</span>
                </div>
              )) : <p>No proctoring events recorded yet.</p>}
              <p className="small-meta">These alerts are for review only and do not automatically disqualify candidates.</p>
            </section>
            <AdminQuestionBank onFeedback={handleChildFeedback} />
            <AdminInterviewsAndNotifications onFeedback={handleChildFeedback} />
            <section className="panel admin-table-panel" id="admin-support">
              <AdminSupportManagement embedded />
            </section>
            <section className="panel admin-table-panel" id="admin-demo-data">
              <DemoDataManagement onFeedback={handleChildFeedback} />
            </section>
            <section className="panel admin-table-panel" id="admin-qa-recording">
              <QAScreenRecorder onFeedback={handleChildFeedback} />
            </section>
            <section className="panel admin-table-panel" id="admin-classification-analyzer">
              <DataClassificationAnalyzer onFeedback={handleChildFeedback} />
            </section>
          </div>
        </>}
      </div>
    </main>
  );
}

function SupportPage() {
  const { token, role } = useAuth();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  if (role === "admin") {
    return (
      <main className="dashboard-page admin-support-page">
        <AdminSupportManagement />
      </main>
    );
  }
  return (
    <main className="dashboard-page support-page-container">
      <SupportCenter role={role} />
    </main>
  );
}

export default function App() {
  return (
    <>
      <Navbar />
      <CandidateChatbot />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/jobs/:jobId" element={<JobDetailPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/recruiter/login" element={<AuthPage recruiterLogin />} />
        <Route path="/admin/login" element={<AuthPage adminLogin />} />
        <Route path="/register" element={<AuthPage register />} />
        <Route path="/assessment/:token" element={<AssessmentPortal />} />
        <Route path="/video-assessment/:token" element={<VideoAssessmentPortal />} />
        <Route path="/live-interview/:interviewId" element={<LiveInterviewRoom />} />
        <Route path="/candidate" element={<Dashboard role="candidate" />} />
        <Route path="/recruiter" element={<Dashboard role="recruiter" />} />
        <Route path="/admin" element={<Dashboard role="admin" />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="*" element={<main className="placeholder-page"><h1>Page not found</h1></main>} />
      </Routes>
    </>
  );
}

















