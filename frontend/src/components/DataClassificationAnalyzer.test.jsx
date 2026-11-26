import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DataClassificationAnalyzer from "./DataClassificationAnalyzer";

vi.mock("../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));
import api from "../api";

describe("DataClassificationAnalyzer Component", () => {
  const sampleScanData = {
    summary: {
      total_accounts: 296,
      protected_real: 14,
      likely_test: 281,
      needs_review: 1,
      by_role: { candidate: 280, recruiter: 12, admin: 4 },
      by_confidence: { High: 285, Medium: 10, Low: 1 },
      scanned_at: "2026-11-25T11:45:00Z",
    },
    total_matched: 296,
    page: 1,
    page_size: 50,
    total_pages: 6,
    records: [
      {
        user_id: 16,
        email: "thakursahil9211@gmail.com",
        full_name: "sahil",
        role: "candidate",
        classification: "Protected Real",
        confidence: "High",
        primary_reason: "Explicitly protected platform identity (sahil). Shielded from bulk or automated demo cleanup.",
        reasons: [
          "Explicitly protected platform identity (sahil). Shielded from bulk or automated demo cleanup.",
          "Registered with valid consumer/work domain (gmail.com).",
          "Active profile established on platform.",
        ],
        is_protected: true,
        existing_demo_tag: null,
        registration_date: "2026-11-11T17:56:35Z",
        metrics: {
          has_candidate_profile: true,
          has_recruiter_profile: false,
          company_name: null,
          applications_count: 2,
          assessments_count: 1,
          interviews_count: 1,
          resumes_count: 1,
          jobs_count: 0,
        },
      },
      {
        user_id: 28,
        email: "candidate_b74998b8@example.com",
        full_name: "Test Candidate User",
        role: "candidate",
        classification: "Likely Test",
        confidence: "High",
        primary_reason: "Domain 'example.com' is a recognized automated test/fixture domain.",
        reasons: [
          "Domain 'example.com' is a recognized automated test/fixture domain.",
          "Email contains automated fixture pattern (random hex token or numbered sequence).",
          "No genuine candidate applications, interviews, or recruiter job postings found.",
        ],
        is_protected: false,
        existing_demo_tag: null,
        registration_date: "2026-11-19T07:37:32Z",
        metrics: {
          has_candidate_profile: true,
          has_recruiter_profile: false,
          company_name: null,
          applications_count: 0,
          assessments_count: 0,
          interviews_count: 0,
          resumes_count: 0,
          jobs_count: 0,
        },
      },
    ],
  };

  const sampleEvidenceData = {
    user_id: 16,
    email: "thakursahil9211@gmail.com",
    full_name: "sahil",
    role: "candidate",
    registration_date: "2026-11-11T17:56:35Z",
    classification: "Protected Real",
    confidence: "High",
    primary_reason: "Explicitly protected platform identity (sahil). Shielded from bulk or automated demo cleanup.",
    reasons: [
      "Explicitly protected platform identity (sahil). Shielded from bulk or automated demo cleanup.",
      "Registered with valid consumer/work domain (gmail.com).",
      "Active profile established on platform.",
    ],
    is_protected: true,
    domain_analysis: {
      domain: "gmail.com",
      is_test_domain: false,
      is_public_domain: true,
      has_synthetic_hex: false,
      has_numbered_test: false,
      has_test_keywords: false,
    },
    candidate_evidence: {
      candidate_id: 1,
      phone: "9876543210",
      headline: "Senior Full Stack Engineer",
      location: "San Francisco, CA",
      summary: "Experienced developer with a passion for web technologies.",
      skills: ["React", "FastAPI", "Python"],
      resumes: [
        { id: 101, file_name: "sahil_resume.pdf", uploaded_at: "2026-11-12T10:00:00Z" },
      ],
      applications: [
        { id: 201, job_id: 5, job_title: "Lead Platform Engineer", status: "reviewing", applied_at: "2026-11-13T12:00:00Z" },
      ],
      assessments: [
        { id: 301, assessment_title: "Full Stack Coding Assessment", invitation_status: "completed" },
      ],
      interviews: [
        { id: 401, job_title: "Lead Platform Engineer", status: "scheduled", scheduled_at: "2026-11-28T15:00:00Z", interview_type: "live_recruiter" },
      ],
    },
    recruiter_evidence: null,
    demo_metadata: null,
    has_evidence: true,
    metrics: {
      has_candidate_profile: true,
      has_recruiter_profile: false,
      company_name: null,
      applications_count: 1,
      assessments_count: 1,
      interviews_count: 1,
      resumes_count: 1,
      jobs_count: 0,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    global.URL.createObjectURL = vi.fn(() => "blob:http://localhost/mock-csv");
    global.URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  it("renders summary cards and classification results table", async () => {
    api.get.mockResolvedValue({ data: sampleScanData });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);

    expect(await screen.findByText("Data Classification Analyzer")).toBeInTheDocument();
    expect(screen.getByText("Strict Read-Only Mode:")).toBeInTheDocument();

    // Summary counts
    expect(screen.getAllByText("296").length).toBeGreaterThan(0);
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("281")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();

    // Table rows
    expect(screen.getByText("thakursahil9211@gmail.com")).toBeInTheDocument();
    expect(screen.getByText("candidate_b74998b8@example.com")).toBeInTheDocument();
    expect(screen.getAllByText("Protected Real").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Likely Test").length).toBeGreaterThan(0);
  });

  it("filters records by classification when classification card or filter is selected", async () => {
    api.get.mockResolvedValue({ data: sampleScanData });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);

    expect(await screen.findByText("Data Classification Analyzer")).toBeInTheDocument();

    // Select filter
    const select = screen.getByDisplayValue("All Classifications");
    fireEvent.change(select, { target: { value: "Protected Real" } });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        expect.stringContaining("classification=Protected+Real")
      );
    });
  });

  it("triggers CSV report export when Download CSV button is clicked", async () => {
    const onFeedbackMock = vi.fn();
    api.get.mockImplementation((url) => {
      if (url.includes("/scan")) {
        return Promise.resolve({ data: sampleScanData });
      }
      if (url.includes("/export")) {
        return Promise.resolve({ data: "User ID,Email,Classification\n16,thakursahil9211@gmail.com,Protected Real" });
      }
      return Promise.resolve({ data: [] });
    });

    render(<DataClassificationAnalyzer onFeedback={onFeedbackMock} />);

    expect(await screen.findByText("Data Classification Analyzer")).toBeInTheDocument();

    const exportBtn = screen.getByRole("button", { name: /Download CSV Report/i });
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        expect.stringContaining("/api/admin/data-classification/export"),
        expect.anything()
      );
      expect(onFeedbackMock).toHaveBeenCalledWith(
        expect.stringContaining("Classification audit CSV downloaded successfully"),
        false
      );
    });
  });

  it("opens detailed evidence inspection modal and displays all factors and relational entities", async () => {
    api.get.mockImplementation((url) => {
      if (url.includes("/evidence")) {
        return Promise.resolve({ data: sampleEvidenceData });
      }
      return Promise.resolve({ data: sampleScanData });
    });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);

    expect(await screen.findByText("thakursahil9211@gmail.com")).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole("button", { name: /Inspect Evidence/i });
    fireEvent.click(inspectButtons[0]);

    // Modal must open
    expect(await screen.findByText("Account Evidence Analysis")).toBeInTheDocument();
    expect(screen.getByText(/User ID #16/i)).toBeInTheDocument();
    expect(screen.getByText("Supporting Classification Evidence:")).toBeInTheDocument();
    expect(screen.getByText("Preserved Platform Relational Records")).toBeInTheDocument();
    expect(screen.getByText(/Senior Full Stack Engineer/)).toBeInTheDocument();
    expect(screen.getAllByText(/Lead Platform Engineer/).length).toBeGreaterThan(0);

    // Close modal
    const closeBtn = screen.getByRole("button", { name: "Close" });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText("Account Evidence Analysis")).not.toBeInTheDocument();
    });
  });

  it("shows error banner and allows retry when evidence fetch fails", async () => {
    let callCount = 0;
    api.get.mockImplementation((url) => {
      if (url.includes("/evidence")) {
        callCount++;
        if (callCount === 1) {
          return Promise.reject({ response: { data: { detail: "Database connection failed" } } });
        }
        return Promise.resolve({ data: sampleEvidenceData });
      }
      return Promise.resolve({ data: sampleScanData });
    });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);
    expect(await screen.findByText("thakursahil9211@gmail.com")).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole("button", { name: /Inspect Evidence/i });
    fireEvent.click(inspectButtons[0]);

    // Should show error and Retry button
    expect(await screen.findByText("Unable to load evidence")).toBeInTheDocument();
    expect(screen.getByText("Database connection failed")).toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retryBtn);

    // After retry, evidence loads
    expect(await screen.findByText("Supporting Classification Evidence:")).toBeInTheDocument();
  });

  it("handles accounts with no evidence gracefully", async () => {
    const emptyEvidenceData = {
      ...sampleEvidenceData,
      has_evidence: false,
      candidate_evidence: null,
      recruiter_evidence: null,
    };
    api.get.mockImplementation((url) => {
      if (url.includes("/evidence")) {
        return Promise.resolve({ data: emptyEvidenceData });
      }
      return Promise.resolve({ data: sampleScanData });
    });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);
    expect(await screen.findByText("thakursahil9211@gmail.com")).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole("button", { name: /Inspect Evidence/i });
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByText("Account Evidence Analysis")).toBeInTheDocument();
    expect(
      screen.getByText(/No active platform activity found/i)
    ).toBeInTheDocument();
  });

  it("handles API error gracefully using onFeedback", async () => {
    const onFeedbackMock = vi.fn();
    api.get.mockRejectedValue({ response: { data: { detail: "Database scan timeout" } } });

    render(<DataClassificationAnalyzer onFeedback={onFeedbackMock} />);

    await waitFor(() => {
      expect(onFeedbackMock).toHaveBeenCalledWith("Database scan timeout", true);
    });
  });

  it("safely renders incomplete candidate profile with 'No data available' and preserves applications", async () => {
    const incompleteEvidenceData = {
      user_id: 13,
      email: "manna@gmail.com",
      full_name: "DEMO CANDIDATE",
      role: "candidate",
      registration_date: "2026-11-11T17:56:35Z",
      classification: "Needs Review",
      confidence: "Medium",
      primary_reason: "Conflicting signals detected.",
      reasons: ["Conflicting signals detected."],
      is_protected: false,
      domain_analysis: {
        domain: "gmail.com",
        is_test_domain: false,
        is_public_domain: true,
        has_synthetic_hex: false,
        has_numbered_test: false,
        has_test_keywords: true,
      },
      candidate_evidence: {
        candidate_id: 4,
        phone: "No data available",
        headline: "No data available",
        location: "No data available",
        summary: "No data available",
        skills: [],
        resumes: [
          { id: 7, file_name: "Python_Developer_Fresher_Resume_Template (1).pdf", uploaded_at: "2026-11-11T06:18:26Z" },
        ],
        applications: [
          { id: 2, job_id: 7, job_title: "Backend Developer", status: "applied", applied_at: "2026-11-11T06:21:30Z" },
          { id: 3, job_id: 10, job_title: "HR Recruiter", status: "applied", applied_at: "2026-11-11T06:21:37Z" },
          { id: 4, job_id: 9, job_title: "Software Tester", status: "applied", applied_at: "2026-11-11T06:21:42Z" },
        ],
        assessments: [],
        interviews: [],
      },
      recruiter_evidence: null,
      demo_metadata: null,
      has_evidence: true,
      metrics: {
        has_candidate_profile: true,
        has_recruiter_profile: false,
        company_name: null,
        applications_count: 3,
        assessments_count: 0,
        interviews_count: 0,
        resumes_count: 1,
        jobs_count: 0,
      },
    };

    api.get.mockImplementation((url) => {
      if (url.includes("/evidence")) {
        return Promise.resolve({ data: incompleteEvidenceData });
      }
      return Promise.resolve({ data: sampleScanData });
    });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);
    expect(await screen.findByText("thakursahil9211@gmail.com")).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole("button", { name: /Inspect Evidence/i });
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByText("Account Evidence Analysis")).toBeInTheDocument();
    expect(screen.getByText(/User ID #/i)).toBeInTheDocument();
    expect(screen.getByText(/manna@gmail\.com/)).toBeInTheDocument();
    expect(screen.getAllByText(/No data available/).length).toBeGreaterThan(0);
    // Applications preserved and displayed
    expect(screen.getByText(/Backend Developer/)).toBeInTheDocument();
    expect(screen.getByText(/HR Recruiter/)).toBeInTheDocument();
    expect(screen.getByText(/Software Tester/)).toBeInTheDocument();
    expect(screen.getByText(/Python_Developer_Fresher_Resume_Template/)).toBeInTheDocument();
  });

  it("safely renders candidate with missing Candidate record", async () => {
    const missingCandidateRecordEvidence = {
      user_id: 22,
      email: "nocand@example.com",
      full_name: "No Candidate Row",
      role: "candidate",
      registration_date: "2026-11-11T17:56:35Z",
      classification: "Likely Test",
      confidence: "High",
      primary_reason: "Domain 'example.com' is a recognized test domain.",
      reasons: ["Domain is test domain"],
      is_protected: false,
      domain_analysis: {
        domain: "example.com",
        is_test_domain: true,
        is_public_domain: false,
        has_synthetic_hex: false,
        has_numbered_test: false,
        has_test_keywords: false,
      },
      candidate_evidence: {
        candidate_id: null,
        phone: "No data available",
        headline: "No data available",
        location: "No data available",
        summary: "No data available",
        skills: [],
        resumes: [],
        applications: [],
        assessments: [],
        interviews: [],
      },
      recruiter_evidence: null,
      demo_metadata: null,
      has_evidence: false,
      metrics: {
        has_candidate_profile: false,
        has_recruiter_profile: false,
        company_name: null,
        applications_count: 0,
        assessments_count: 0,
        interviews_count: 0,
        resumes_count: 0,
        jobs_count: 0,
      },
    };

    api.get.mockImplementation((url) => {
      if (url.includes("/evidence")) {
        return Promise.resolve({ data: missingCandidateRecordEvidence });
      }
      return Promise.resolve({ data: sampleScanData });
    });

    render(<DataClassificationAnalyzer onFeedback={vi.fn()} />);
    expect(await screen.findByText("thakursahil9211@gmail.com")).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole("button", { name: /Inspect Evidence/i });
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByText("Account Evidence Analysis")).toBeInTheDocument();
    expect(screen.getAllByText(/No data available/).length).toBeGreaterThan(0);
    expect(screen.getByText(/No active platform activity found/i)).toBeInTheDocument();
  });

});
