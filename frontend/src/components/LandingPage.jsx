import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

export default function LandingPage() {
  const location = useLocation();
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [activeSampleRole, setActiveSampleRole] = useState("fullstack");

  // Handle hash scrolling if navigating with a hash (e.g. /#how-it-works)
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace("#", "");
      const elem = document.getElementById(id);
      if (elem) {
        setTimeout(() => {
          elem.scrollIntoView({ behavior: "smooth" });
        }, 80);
      }
    }
  }, [location.hash]);

  // Monitor scroll for Back to Top button
  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 300);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const scrollToSection = (e, sectionId) => {
    e.preventDefault();
    const elem = document.getElementById(sectionId);
    if (elem) {
      elem.scrollIntoView({ behavior: "smooth" });
      window.history.pushState(null, "", `#${sectionId}`);
    }
  };

  // Sample data for Smart Skill Matching illustrative preview
  const sampleRoles = {
    fullstack: {
      title: "Senior Full-Stack Engineer",
      team: "Core Platform & Infrastructure",
      score: 88,
      compatibility: "High Compatibility",
      matchedSkills: [
        { name: "React.js", exp: "5+ yrs", match: "Required" },
        { name: "Python / FastAPI", exp: "4+ yrs", match: "Required" },
        { name: "PostgreSQL & Database Optimization", exp: "4+ yrs", match: "Required" },
        { name: "TypeScript", exp: "3+ yrs", match: "Required" },
        { name: "Docker Containerization", exp: "3+ yrs", match: "Preferred" },
        { name: "RESTful API Architecture", exp: "5+ yrs", match: "Required" },
        { name: "Git & Automated CI/CD", exp: "5+ yrs", match: "Required" },
      ],
      missingSkills: [
        { name: "Kubernetes Orchestration", impact: "Preferred (Trainable on the job)" },
        { name: "GraphQL Federation", impact: "Optional secondary skill" },
        { name: "Terraform Infrastructure as Code", impact: "Non-blocking" },
      ],
      breakdown: [
        { label: "Core Technical Stack", pct: 92 },
        { label: "Frontend & Architecture", pct: 90 },
        { label: "Cloud & Deployment", pct: 80 },
        { label: "Problem Solving & System Design", pct: 90 },
      ],
      diagnostic:
        "Candidate strongly satisfies core frontend (React) and backend API architecture (FastAPI/PostgreSQL). Demonstrates strong container hygiene and code quality. Missing Kubernetes clustering experience is easily bridgeable during engineering onboarding.",
    },
    frontend: {
      title: "Lead Frontend Engineer",
      team: "Design Systems & User Experience",
      score: 94,
      compatibility: "Exceptional Match",
      matchedSkills: [
        { name: "React.js & Next.js", exp: "6+ yrs", match: "Required" },
        { name: "TypeScript & State Management", exp: "5+ yrs", match: "Required" },
        { name: "CSS Architecture & Tailwind", exp: "5+ yrs", match: "Required" },
        { name: "Web Accessibility (WCAG 2.1)", exp: "4+ yrs", match: "Required" },
        { name: "Frontend Test Automation (Vitest/Jest)", exp: "4+ yrs", match: "Required" },
        { name: "Performance & Core Web Vitals", exp: "4+ yrs", match: "Required" },
      ],
      missingSkills: [
        { name: "WebAssembly Integration", impact: "Optional / Future roadmap" },
        { name: "WebGL / Canvas 3D", impact: "Non-critical" },
      ],
      breakdown: [
        { label: "Component Architecture", pct: 96 },
        { label: "Design System & CSS", pct: 98 },
        { label: "Testing & Code Quality", pct: 92 },
        { label: "Performance Optimization", pct: 90 },
      ],
      diagnostic:
        "Exceptional fit across design system engineering, TypeScript architecture, and accessibility compliance. Recommended for immediate fast-track technical interview.",
    },
    backend: {
      title: "Backend Systems Architect",
      team: "High-Throughput Distributed Services",
      score: 85,
      compatibility: "Strong Alignment",
      matchedSkills: [
        { name: "Python / AsyncIO", exp: "6+ yrs", match: "Required" },
        { name: "Distributed Systems & Microservices", exp: "5+ yrs", match: "Required" },
        { name: "PostgreSQL & Redis Caching", exp: "5+ yrs", match: "Required" },
        { name: "Message Queues (Kafka / Celery)", exp: "4+ yrs", match: "Required" },
        { name: "Security & OAuth2 / JWT", exp: "4+ yrs", match: "Required" },
      ],
      missingSkills: [
        { name: "Go / Golang Microservices", impact: "Secondary language preference" },
        { name: "gRPC Streaming", impact: "Trainable" },
      ],
      breakdown: [
        { label: "System Scalability & Concurrency", pct: 90 },
        { label: "Database Performance & Indexing", pct: 88 },
        { label: "Security & Authorization", pct: 85 },
        { label: "Cloud Orchestration", pct: 76 },
      ],
      diagnostic:
        "Robust mastery of high-concurrency Python backend services, database schema design, and asynchronous message broker architectures. Candidate demonstrates strong architectural maturity.",
    },
  };

  const currentSample = sampleRoles[activeSampleRole] || sampleRoles.fullstack;

  return (
    <main className="landing-page-root">
      {/* ==============================================================
          HERO SECTION (Enhanced Hero 1 Visual Inspiration + Full Compatibility)
          ============================================================== */}
      <section className="hero hero-animated-container">
        <div className="hero-ambient-glow" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-eyebrow-wrapper">
            <span className="hero-pill-badge">
              <span className="hero-pill-dot" />
              YOUR CAREER. YOUR NEXT CHAPTER.
            </span>
            <span className="eyebrow">Careers made clearer</span>
          </div>

          <div className="hero-headline-group">
            <div className="hero-headline-display">
              Discover Opportunities. <span className="hero-headline-accent">Build Your Future.</span>
            </div>
            <h1 className="hero-h1">Discover roles that match your skills.</h1>
          </div>

          <p className="hero-tagline">
            Connect with the right opportunities, discover exceptional talent, and build a career without limits.
          </p>
          <p className="hero-subtitle">
            Explore opportunities and get transparent resume-to-job skill insights.
          </p>

          <div className="hero-actions">
            <Link className="button button-hero-primary" to="/jobs">
              Explore Jobs
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: "8px", verticalAlign: "middle" }}>
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </Link>
            <Link className="button button-hero-secondary" to="/recruiter/login">
              For Employers (Find Talent)
            </Link>
            <Link className="button button-secondary" to="/register">
              Join SkillSphere
            </Link>
          </div>
        </div>
        <div className="hero-card hero-glass-card">
          <div className="hero-card-header">
            <span>Skill match overview</span>
            <strong>92%</strong>
          </div>
          <div className="match-track">
            <span />
          </div>
          <div className="feature-row">
            <div className="feature-icon">01</div>
            <div>
              <strong>One profile</strong>
              <span>Multiple opportunities</span>
            </div>
          </div>
          <div className="feature-row">
            <div className="feature-icon">02</div>
            <div>
              <strong>Clear matching</strong>
              <span>Matched and missing skills</span>
            </div>
          </div>
        </div>
      </section>

      {/* ==============================================================
          QUICK NAVIGATION STRIP
          ============================================================== */}
      <nav className="landing-quick-nav" aria-label="Landing page sections">
        <div className="landing-quick-nav-inner">
          <span className="quick-nav-label">Jump to:</span>
          <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")}>
            How It Works
          </a>
          <a href="#job-seekers" onClick={(e) => scrollToSection(e, "job-seekers")}>
            For Job Seekers
          </a>
          <a href="#employers" onClick={(e) => scrollToSection(e, "employers")}>
            For Employers
          </a>
          <a href="#smart-matching" onClick={(e) => scrollToSection(e, "smart-matching")}>
            Smart Skill Matching
          </a>
          <a href="#assessments-interviews" onClick={(e) => scrollToSection(e, "assessments-interviews")}>
            Assessments & Interviews
          </a>
          <a href="#why-skillsphere" onClick={(e) => scrollToSection(e, "why-skillsphere")}>
            Why SkillSphere
          </a>
        </div>
      </nav>

      {/* ==============================================================
          SECTION 1: HOW SKILLSPHERE WORKS
          ============================================================== */}
      <section id="how-it-works" className="landing-section">
        <div className="landing-section-header">
          <span className="landing-badge">STREAMLINED 4-STEP WORKFLOW</span>
          <h2 className="landing-section-title">How SkillSphere Works</h2>
          <p className="landing-section-subtitle">
            A transparent recruitment bridge connecting qualified candidate talent with forward-thinking hiring teams through verified competencies.
          </p>
        </div>

        <div className="workflow-steps-grid">
          <div className="workflow-step-card">
            <div className="step-badge-number">01</div>
            <div className="step-icon-bubble">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <h3 className="step-title">Create Your Profile</h3>
            <p className="step-description">
              Sign up in under 60 seconds as a candidate or employer. Define your career ambitions, target roles, preferred salary, and remote or hybrid work parameters.
            </p>
            <div className="step-footer-tag">Quick 60s Onboarding</div>
          </div>

          <div className="workflow-step-card">
            <div className="step-badge-number">02</div>
            <div className="step-icon-bubble">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="16" y1="13" x2="8" y2="13"/>
                <line x1="16" y1="17" x2="8" y2="17"/>
                <polyline points="10 9 9 9 8 9"/>
              </svg>
            </div>
            <h3 className="step-title">Upload or Build Resume</h3>
            <p className="step-description">
              Import an existing PDF/Docx or craft an ATS-optimized resume in AI Resume Studio. Structured details sync cleanly to your profile with your explicit confirmation.
            </p>
            <div className="step-footer-tag">Zero Data Fabrication</div>
          </div>

          <div className="workflow-step-card">
            <div className="step-badge-number">03</div>
            <div className="step-icon-bubble">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <path d="m4.93 4.93 4.24 4.24"/>
                <path d="m14.83 9.17 4.24-4.24"/>
                <path d="m14.83 14.83 4.24 4.24"/>
                <path d="m9.17 14.83-4.24 4.24"/>
                <circle cx="12" cy="12" r="4"/>
              </svg>
            </div>
            <h3 className="step-title">Transparent Skill Benchmarking</h3>
            <p className="step-description">
              Our matching engine cross-references competencies against live job descriptions, displaying exact percentage compatibility, matched skills, and actionable growth areas.
            </p>
            <div className="step-footer-tag">Explainable Matching</div>
          </div>

          <div className="workflow-step-card">
            <div className="step-badge-number">04</div>
            <div className="step-icon-bubble">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </div>
            <h3 className="step-title">Apply, Assess & Get Hired</h3>
            <p className="step-description">
              Apply with one click, participate in proctored skill assessments, schedule multi-round interviews with automated calendar links, and receive formal offer letters.
            </p>
            <div className="step-footer-tag">Full Lifecycle Tracking</div>
          </div>
        </div>

        <div className="landing-cta-strip">
          <span>Ready to see how SkillSphere transforms your hiring journey?</span>
          <div className="cta-strip-actions">
            <Link to="/register" className="button button-small">
              Get Started Free →
            </Link>
            <Link to="/jobs" className="button button-secondary button-small">
              Browse Open Roles
            </Link>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 2: FOR JOB SEEKERS
          ============================================================== */}
      <section id="job-seekers" className="landing-section landing-section-alt">
        <div className="landing-section-header">
          <span className="landing-badge">FOR CANDIDATES</span>
          <h2 className="landing-section-title">Designed for Career Clarity and Candidate Success</h2>
          <p className="landing-section-subtitle">
            Say goodbye to submitting applications into silent digital voids. SkillSphere gives you complete visibility into how your skills rank, why you match, and where your applications stand.
          </p>
        </div>

        <div className="features-showcase-grid">
          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                <circle cx="12" cy="7" r="4"/>
              </svg>
            </div>
            <h3>Unified Candidate Profile</h3>
            <p>
              Showcase your verified technical competencies, work history, degree qualifications, portfolio links, and certifications in one professional profile.
            </p>
            <ul className="feature-check-list">
              <li>Multi-section editable profile</li>
              <li>LinkedIn & GitHub profile sync</li>
              <li>Preserved privacy and account control</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <path d="M12 18v-6"/>
                <path d="m9 15 3 3 3-3"/>
              </svg>
            </div>
            <h3>AI Resume Studio & Sync</h3>
            <p>
              Build an ATS-optimized resume from scratch or parse your existing document. Preview changes side-by-side with your existing profile before approving updates.
            </p>
            <ul className="feature-check-list">
              <li>ATS formatting compatibility</li>
              <li>Side-by-side sync approval</li>
              <li>Instant downloadable PDF resumes</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
            </div>
            <h3>Explainable Skill Match Scores</h3>
            <p>
              Understand immediately how well your background fits each job. Review matched skills, missing skills, and clear reasons explaining every score.
            </p>
            <ul className="feature-check-list">
              <li>Objective match percentage</li>
              <li>Identified skill gaps to target</li>
              <li>No opaque algorithm decisions</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
            </div>
            <h3>Vetted Job Discovery</h3>
            <p>
              Filter open vacancies by specific technology, experience level, remote/hybrid status, and transparent compensation packages without fluff.
            </p>
            <ul className="feature-check-list">
              <li>Real-time keyword search</li>
              <li>Salary transparency</li>
              <li>Verified direct employer postings</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            </div>
            <h3>Live Application Journey Tracker</h3>
            <p>
              Watch your application move through every stage in real-time: Submitted, Shortlisted, Assessment Scheduled, Interview Rounds, and Offer Letter.
            </p>
            <ul className="feature-check-list">
              <li>Real-time stage notifications</li>
              <li>Proctored assessment access</li>
              <li>Digital offer negotiation & acceptance</li>
            </ul>
          </div>
        </div>

        <div className="section-bottom-action">
          <Link to="/jobs" className="button">
            Explore All Opportunities
          </Link>
          <Link to="/register" className="button button-secondary">
            Create Free Candidate Account
          </Link>
        </div>
      </section>

      {/* ==============================================================
          SECTION 3: FOR EMPLOYERS
          ============================================================== */}
      <section id="employers" className="landing-section">
        <div className="landing-section-header">
          <span className="landing-badge">FOR EMPLOYERS & HIRING TEAMS</span>
          <h2 className="landing-section-title">Accelerate Technical Recruitment with Confidence</h2>
          <p className="landing-section-subtitle">
            Screen candidates faster, eliminate interview burnout, and evaluate talent on genuine competency with our complete recruitment platform.
          </p>
        </div>

        <div className="features-showcase-grid">
          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
              </svg>
            </div>
            <h3>Structured Job Postings</h3>
            <p>
              Publish detailed job requisitions with required skills, preferred qualifications, salary ranges, and custom assessment attachments in minutes.
            </p>
            <ul className="feature-check-list">
              <li>Comprehensive skill taxonomy</li>
              <li>Role and department tagging</li>
              <li>Draft, publish, and archive controls</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <polyline points="16 11 18 13 22 9"/>
              </svg>
            </div>
            <h3>Automated Candidate Ranking</h3>
            <p>
              Review incoming applicants sorted by genuine compatibility score. View matched skills versus missing skills at a glance before opening resumes.
            </p>
            <ul className="feature-check-list">
              <li>Instant resume text parsing</li>
              <li>Ranked pipeline view</li>
              <li>Eliminate manual screening fatigue</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <circle cx="10" cy="13" r="2"/>
                <path d="m20 17-1.5-1.5"/>
              </svg>
            </div>
            <h3>Centralized Question Bank & Tests</h3>
            <p>
              Assemble rigorous MCQ assessments from our verified question bank or author custom questions with marks, timers, and passing thresholds.
            </p>
            <ul className="feature-check-list">
              <li>Multiple difficulty levels</li>
              <li>Camera & focus proctoring logs</li>
              <li>Automated grading & scorecards</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
            </div>
            <h3>Multi-Round Interview Manager</h3>
            <p>
              Coordinate HR, Technical, Coding, and Managerial rounds. Assign distinct interviewers, send automated calendar invites, and collect feedback scorecards.
            </p>
            <ul className="feature-check-list">
              <li>5 preset round types</li>
              <li>Conflict-free scheduling</li>
              <li>Competency-based evaluation rubrics</li>
            </ul>
          </div>

          <div className="feature-card">
            <div className="feature-card-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="12" y1="18" x2="12" y2="12"/>
                <line x1="9" y1="15" x2="15" y2="15"/>
              </svg>
            </div>
            <h3>Formal Offer Letters & Onboarding</h3>
            <p>
              Generate professional PDF offer letters with CTC breakdown, manage candidate negotiations, and verify uploaded onboarding documents.
            </p>
            <ul className="feature-check-list">
              <li>Vector PDF offer letter downloads</li>
              <li>Salary negotiation workflows</li>
              <li>Compliance document checklist review</li>
            </ul>
          </div>
        </div>

        <div className="section-bottom-action">
          <Link to="/recruiter/login" className="button">
            Sign In to Employer Portal
          </Link>
          <Link to="/register?role=recruiter" className="button button-secondary">
            Register as an Employer
          </Link>
        </div>
      </section>

      {/* ==============================================================
          SECTION 4: SMART SKILL MATCHING (Sample Realistic UI)
          ============================================================== */}
      <section id="smart-matching" className="landing-section landing-section-alt">
        <div className="landing-section-header">
          <span className="landing-badge">TRANSPARENT MATCHING ENGINE</span>
          <h2 className="landing-section-title">Smart Skill Matching in Action</h2>
          <p className="landing-section-subtitle">
            See how SkillSphere compares a candidate's background against job specifications. No hidden variables—every percentage score is backed by clear evidence.
          </p>
        </div>

        <div className="sample-matching-container">
          <div className="sample-matching-topbar">
            <div className="sample-badge-wrapper">
              <span className="sample-demo-pill">ILLUSTRATIVE SAMPLE PREVIEW</span>
              <span className="sample-role-display">{currentSample.title}</span>
              <span className="sample-team-display">• {currentSample.team}</span>
            </div>
            <div className="sample-tabs" role="tablist" aria-label="Sample roles">
              <button
                type="button"
                className={`sample-tab-btn ${activeSampleRole === "fullstack" ? "active" : ""}`}
                onClick={() => setActiveSampleRole("fullstack")}
              >
                Full-Stack
              </button>
              <button
                type="button"
                className={`sample-tab-btn ${activeSampleRole === "frontend" ? "active" : ""}`}
                onClick={() => setActiveSampleRole("frontend")}
              >
                Frontend
              </button>
              <button
                type="button"
                className={`sample-tab-btn ${activeSampleRole === "backend" ? "active" : ""}`}
                onClick={() => setActiveSampleRole("backend")}
              >
                Backend
              </button>
            </div>
          </div>

          <div className="sample-ui-card">
            <div className="sample-ui-grid">
              {/* Left Column: Match Score & Breakdown */}
              <div className="sample-score-column">
                <div className="sample-score-box">
                  <div className="sample-radial-score">
                    <span className="score-number">{currentSample.score}%</span>
                    <span className="score-label">Match Score</span>
                  </div>
                  <div className="sample-compatibility-tag">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    <span>{currentSample.compatibility}</span>
                  </div>
                </div>

                <div className="sample-breakdown-card">
                  <h4>Category Alignment</h4>
                  {currentSample.breakdown.map((item, idx) => (
                    <div key={idx} className="sample-bar-row">
                      <div className="sample-bar-header">
                        <span>{item.label}</span>
                        <strong>{item.pct}%</strong>
                      </div>
                      <div className="sample-bar-track">
                        <div
                          className="sample-bar-fill"
                          style={{
                            width: `${item.pct}%`,
                            backgroundColor: item.pct >= 90 ? "var(--success)" : item.pct >= 80 ? "var(--primary)" : "var(--warning)",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Column: Matched vs Missing Skills */}
              <div className="sample-skills-column">
                <div className="skills-subgroup">
                  <div className="skills-subgroup-header matched-header">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    <h4>Matched Skills ({currentSample.matchedSkills.length})</h4>
                  </div>
                  <div className="skill-chips-wrap">
                    {currentSample.matchedSkills.map((sk, idx) => (
                      <span key={idx} className="skill-chip matched">
                        <span className="chip-check">✓</span>
                        <strong>{sk.name}</strong>
                        <span className="chip-sub">({sk.exp})</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="skills-subgroup">
                  <div className="skills-subgroup-header missing-header">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10"/>
                      <line x1="12" y1="8" x2="12" y2="12"/>
                      <line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                    <h4>Missing / Growth Skills ({currentSample.missingSkills.length})</h4>
                  </div>
                  <div className="skill-chips-wrap">
                    {currentSample.missingSkills.map((sk, idx) => (
                      <span key={idx} className="skill-chip missing">
                        <span className="chip-info">ℹ</span>
                        <strong>{sk.name}</strong>
                        <span className="chip-sub">({sk.impact})</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="sample-diagnostic-box">
                  <div className="diagnostic-header">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                    </svg>
                    <strong>AI Match Diagnostic Summary</strong>
                  </div>
                  <p>{currentSample.diagnostic}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="sample-cta-banner">
            <span>Want to see how your real resume compares against active job openings?</span>
            <Link to="/jobs" className="button button-small">
              Try Skill Matching on Live Jobs →
            </Link>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 5: ASSESSMENT & INTERVIEWS
          ============================================================== */}
      <section id="assessments-interviews" className="landing-section">
        <div className="landing-section-header">
          <span className="landing-badge">OBJECTIVE EVALUATION</span>
          <h2 className="landing-section-title">Verified Assessments & Multi-Round Interviews</h2>
          <p className="landing-section-subtitle">
            Validate hands-on capability through anti-cheating proctored evaluations and collaborative interview scorecards.
          </p>
        </div>

        <div className="pillars-grid">
          <div className="pillar-card">
            <div className="pillar-card-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
              </svg>
            </div>
            <h3>Verified Question Bank Assessments</h3>
            <p>
              Assemble tests from a curated library of MCQ questions categorized by skill, category, and difficulty (Easy, Medium, Hard). Configure custom passing criteria, per-question marks, and duration windows with absolute wall-clock countdowns.
            </p>
            <div className="pillar-bullets">
              <span>• Wall-clock timer preserves answers on timeout</span>
              <span>• Instant automated scoring upon submission</span>
              <span>• Centralized test authoring for hiring managers</span>
            </div>
          </div>

          <div className="pillar-card">
            <div className="pillar-card-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 7l-7 5 7 5V7z"/>
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
              </svg>
            </div>
            <h3>Integrity & Focus Proctoring</h3>
            <p>
              Prevent unfair advantages and verify identity with candidate-consented webcam monitoring and periodic focus checks. System automatically logs tab-switching events and creates reviewable evidence packages for recruiters.
            </p>
            <div className="pillar-bullets">
              <span>• Periodic webcam verification snapshots</span>
              <span>• Automated tab-switch & focus loss logging</span>
              <span>• Detailed evidence modal for recruiter audit</span>
            </div>
          </div>

          <div className="pillar-card">
            <div className="pillar-card-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <h3>Structured Multi-Round Interviews</h3>
            <p>
              Support distinct evaluation rounds—HR Round, Technical Round, Coding Round, Managerial Round, and Final HR. Assign independent interviewers with calendar integrations, competency ratings (1–5), and grounded AI evaluation summaries.
            </p>
            <div className="pillar-bullets">
              <span>• 5 structured round presets with distinct links</span>
              <span>• Competency scorecards with recommendation rubrics</span>
              <span>• Grounded AI evaluation summaries & insights</span>
            </div>
          </div>
        </div>

        <div className="section-bottom-action">
          <Link to="/recruiter/login" className="button">
            Recruiter Assessment Tools
          </Link>
          <Link to="/jobs" className="button button-secondary">
            Find Roles with Assessments
          </Link>
        </div>
      </section>

      {/* ==============================================================
          SECTION 6: WHY SKILLSPHERE
          ============================================================== */}
      <section id="why-skillsphere" className="landing-section landing-section-alt">
        <div className="landing-section-header">
          <span className="landing-badge">THE SKILLSPHERE ADVANTAGE</span>
          <h2 className="landing-section-title">Why Modern Talent and Teams Choose SkillSphere</h2>
          <p className="landing-section-subtitle">
            Built from first principles to replace opaque, inefficient recruitment practices with clarity, objectivity, and velocity.
          </p>
        </div>

        <div className="why-grid">
          <div className="why-card">
            <div className="why-number">01</div>
            <h3>100% Transparent Hiring</h3>
            <p>
              No mystery algorithms or unexplained rejections. Candidates and employers see exact skill matches, missing requirements, and the explicit rationale behind every hiring stage.
            </p>
          </div>

          <div className="why-card">
            <div className="why-number">02</div>
            <h3>70%+ Time-to-Hire Reduction</h3>
            <p>
              Automated resume parsing, instant ATS scoring, pre-configured assessment libraries, and direct interview scheduling eliminate administrative bottlenecks.
            </p>
          </div>

          <div className="why-card">
            <div className="why-number">03</div>
            <h3>Skill-First Meritocracy</h3>
            <p>
              Level the playing field by prioritizing verified capabilities over credentials or keyword games. Candidates get recognized for what they can build.
            </p>
          </div>

          <div className="why-card">
            <div className="why-number">04</div>
            <h3>Unified End-to-End Lifecycle</h3>
            <p>
              From discovery, resume sync, and proctored testing to video interviews, formal PDF offer generation, and onboarding document verification in a single platform.
            </p>
          </div>
        </div>

        {/* Verification & System Highlights Bar */}
        <div className="system-highlights-bar">
          <div className="highlight-pill">
            <span className="highlight-dot" />
            <strong>Explainable AI Matching</strong>
          </div>
          <div className="highlight-pill">
            <span className="highlight-dot" />
            <strong>5-Stage Multi-Round Interviews</strong>
          </div>
          <div className="highlight-pill">
            <span className="highlight-dot" />
            <strong>Vector PDF Offer Generation</strong>
          </div>
          <div className="highlight-pill">
            <span className="highlight-dot" />
            <strong>Zero Black-Box Screening</strong>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 7: FINAL CTA BANNER
          ============================================================== */}
      <section id="final-cta" className="landing-final-cta-section">
        <div className="landing-final-cta-box">
          <div className="final-cta-eyebrow">GET STARTED TODAY</div>
          <h2 className="final-cta-title">Ready to Experience Transparent, Skill-Driven Recruitment?</h2>
          <p className="final-cta-subtitle">
            Whether you are advancing your career or building a world-class technical team, SkillSphere provides the clarity, speed, and tools you need to succeed.
          </p>
          <div className="final-cta-buttons">
            <Link to="/jobs" className="button button-large">
              Explore Open Roles
            </Link>
            <Link to="/register" className="button button-secondary button-large">
              Join as Candidate
            </Link>
            <Link to="/recruiter/login" className="button button-secondary button-large">
              For Employers & Recruiters
            </Link>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 8: PROFESSIONAL MODERN FOOTER
          ============================================================== */}
      <footer className="landing-footer">
        <div className="landing-footer-grid">
          {/* Brand Column */}
          <div className="footer-col brand-col">
            <Link to="/" className="footer-brand">
              SkillSphere
            </Link>
            <p className="footer-mission">
              Careers made clearer through transparent resume-to-job skill insights, objective assessments, and modern recruitment lifecycle automation.
            </p>
            <div className="footer-status-indicator">
              <span className="status-indicator-dot" />
              <span>Platform Operational • Live Cloud Ready</span>
            </div>
          </div>

          {/* For Job Seekers Column */}
          <div className="footer-col">
            <h4>For Job Seekers</h4>
            <ul>
              <li>
                <Link to="/jobs">Explore All Jobs</Link>
              </li>
              <li>
                <Link to="/register">Create Candidate Profile</Link>
              </li>
              <li>
                <Link to="/login">Candidate Sign In</Link>
              </li>
              <li>
                <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")}>
                  How It Works
                </a>
              </li>
              <li>
                <a href="#smart-matching" onClick={(e) => scrollToSection(e, "smart-matching")}>
                  Smart Skill Matching
                </a>
              </li>
            </ul>
          </div>

          {/* For Employers Column */}
          <div className="footer-col">
            <h4>For Employers</h4>
            <ul>
              <li>
                <Link to="/recruiter/login">Employer Portal Login</Link>
              </li>
              <li>
                <Link to="/register?role=recruiter">Register as Employer</Link>
              </li>
              <li>
                <a href="#employers" onClick={(e) => scrollToSection(e, "employers")}>
                  Employer Solutions
                </a>
              </li>
              <li>
                <a href="#assessments-interviews" onClick={(e) => scrollToSection(e, "assessments-interviews")}>
                  Question Bank & Assessments
                </a>
              </li>
              <li>
                <a href="#assessments-interviews" onClick={(e) => scrollToSection(e, "assessments-interviews")}>
                  Multi-Round Interviewing
                </a>
              </li>
            </ul>
          </div>

          {/* Platform & Resources Column */}
          <div className="footer-col">
            <h4>Platform & Resources</h4>
            <ul>
              <li>
                <Link to="/support">Help & Support Center</Link>
              </li>
              <li>
                <a href="#why-skillsphere" onClick={(e) => scrollToSection(e, "why-skillsphere")}>
                  Why SkillSphere
                </a>
              </li>
              <li>
                <Link to="/admin/login">Platform Administration</Link>
              </li>
              <li>
                <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")}>
                  Evaluation Integrity
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Footer Bottom Bar */}
        <div className="landing-footer-bottom">
          <div className="footer-copy">
            © {new Date().getFullYear()} SkillSphere Recruitment Platform. All rights reserved.
          </div>
          <div className="footer-bottom-links">
            <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")}>
              Platform Overview
            </a>
            <span className="dot-divider">•</span>
            <Link to="/support">Support Center</Link>
            <span className="dot-divider">•</span>
            <button
              type="button"
              className="footer-top-btn"
              onClick={scrollToTop}
              aria-label="Scroll back to top of page"
            >
              Back to Top ↑
            </button>
          </div>
        </div>
      </footer>

      {/* ==============================================================
          FLOATING BACK TO TOP BUTTON
          ============================================================== */}
      {showBackToTop && (
        <button
          type="button"
          className="back-to-top-button"
          onClick={scrollToTop}
          aria-label="Back to top"
          title="Back to top"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="18 15 12 9 6 15"/>
          </svg>
        </button>
      )}
    </main>
  );
}
