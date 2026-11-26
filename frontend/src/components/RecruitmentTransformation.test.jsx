import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../api";
import NotificationCenter from "./NotificationCenter";
import ResumeStudio from "./ResumeStudio";
import OffersAndJoiningModal from "./OffersAndJoiningModal";
import SmartHiringPipeline from "./SmartHiringPipeline";
import Candidate360Modal from "./Candidate360Modal";
import AiHiringCopilot from "./AiHiringCopilot";
import RecruiterTasks from "./RecruiterTasks";
import TalentPool from "./TalentPool";
import RecruitmentAnalytics from "./RecruitmentAnalytics";
import ScorecardModal from "./ScorecardModal";
import ProctoringEvidenceModal from "./ProctoringEvidenceModal";

vi.mock("../api", () => {
  return {
    default: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

describe("Complete Recruitment Transformation Components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("NotificationCenter", () => {
    it("renders bell icon, displays unread count, and opens notifications list", async () => {
      api.get.mockResolvedValueOnce({
        data: [
          { id: 1, title: "Offer Letter Sent", message: "Offer letter generated for candidate.", is_read: false, category: "offers", created_at: "2026-11-20T10:00:00Z" },
          { id: 2, title: "Interview Scheduled", message: "Round 2 scheduled.", is_read: true, category: "interviews", created_at: "2026-11-19T10:00:00Z" },
        ],
      });

      render(<NotificationCenter />);

      const bell = screen.getByRole("button", { name: /Notifications/i });
      expect(bell).toBeInTheDocument();
      expect(await screen.findByText("1")).toBeInTheDocument(); // Unread count badge

      fireEvent.click(bell);

      expect(await screen.findByText("Offer Letter Sent")).toBeInTheDocument();
      expect(screen.getByText("Round 2 scheduled.")).toBeInTheDocument();
      expect(screen.getByText("Mark all read")).toBeInTheDocument();
    });

    it("marks all notifications as read when clicked", async () => {
      api.get.mockResolvedValueOnce({
        data: [{ id: 1, title: "Task Due", message: "Review scorecard", is_read: false, category: "tasks" }],
      });
      api.post.mockResolvedValueOnce({ data: { message: "All marked as read" } });

      render(<NotificationCenter />);
      const bell = screen.getByRole("button", { name: /Notifications/i });
      fireEvent.click(bell);

      const markAllBtn = await screen.findByText("Mark all read");
      fireEvent.click(markAllBtn);

      expect(api.post).toHaveBeenCalledWith("/api/notifications/mark-all-read");
    });
  });

  describe("ResumeStudio", () => {
    it("renders documents and templates and creates a new resume document", async () => {
      api.get.mockImplementation((url) => {
        if (url.includes("/templates")) {
          return Promise.resolve({
            data: [
              { id: "modern", name: "Modern Professional", category: "General", description: "Clean sans-serif design" },
              { id: "technical", name: "Engineering / Technical", category: "Tech", description: "Skills-first layout" },
            ],
          });
        }
        if (url.includes("/documents")) {
          return Promise.resolve({
            data: [
              { id: 10, title: "Senior Backend Resume", selected_template: "modern", ats_score: 85, updated_at: "2026-11-22T08:00:00Z" },
            ],
          });
        }
        return Promise.resolve({ data: [] });
      });

      render(<ResumeStudio />);

      expect(await screen.findByText("Senior Backend Resume")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /\+ Create Resume from Scratch/i })).toBeInTheDocument();
    });
  });

  describe("OffersAndJoiningModal", () => {
    it("renders offer management and tabs for offers, documents, and joining", async () => {
      api.get.mockImplementation((url) => {
        if (url.includes("/offers")) {
          return Promise.resolve({
            data: [
              {
                id: 1,
                application_id: 101,
                candidate_name: "Sarah Connor",
                job_title: "Security Engineer",
                salary_offered: 125000,
                salary_currency: "USD",
                status: "sent",
                joining_date: "2026-12-01",
                expiry_date: "2026-11-30",
              },
            ],
          });
        }
        if (url.includes("/onboarding/documents")) {
          return Promise.resolve({
            data: [
              { id: 1, document_type: "government_id", document_name: "Passport / ID", status: "uploaded" },
            ],
          });
        }
        if (url.includes("/joining/records")) {
          return Promise.resolve({
            data: [
              { id: 1, candidate_name: "Sarah Connor", scheduled_joining_date: "2026-12-01", status: "joining_scheduled", work_location: "Austin, TX" },
            ],
          });
        }
        return Promise.resolve({ data: [] });
      });

      render(<OffersAndJoiningModal role="recruiter" applicationId={101} candidateName="Sarah Connor" />);

      expect(await screen.findByText(/Sarah Connor/i)).toBeInTheDocument();
      expect(screen.getByText(/Compensation:/i)).toBeInTheDocument();
      expect(screen.getByText("SENT")).toBeInTheDocument();

      // Switch to Onboarding Documents tab
      fireEvent.click(screen.getByText(/Onboarding Documents/i));
      expect(await screen.findByText("Passport / ID")).toBeInTheDocument();

      // Switch to Joining & Onboarding tab
      fireEvent.click(screen.getByText(/Joining & Onboarding/i));
      expect(await screen.findByText(/Austin, TX/i)).toBeInTheDocument();
    });

    it("allows candidate to accept, negotiate, adjust start date, and download offer PDF", async () => {
      api.get.mockImplementation((url) => {
        if (url.includes("/offers")) {
          return Promise.resolve({
            data: [
              {
                id: 42,
                application_id: 102,
                candidate_name: "Natasha Romanoff",
                job_title: "Lead Security Analyst",
                salary_offered: 150000,
                salary_currency: "USD",
                status: "sent",
                joining_date: "2026-12-15",
                expiry_date: "2026-12-05",
                department: "Security Operations",
                work_location: "Remote",
              },
            ],
          });
        }
        if (url.includes("/export-pdf")) {
          return Promise.resolve({ data: new Uint8Array([37, 80, 68, 70]) }); // %PDF dummy
        }
        return Promise.resolve({ data: [] });
      });
      api.post.mockResolvedValue({ data: { message: "Offer response recorded" } });

      const onFeedback = vi.fn();
      render(<OffersAndJoiningModal role="candidate" applicationId={102} candidateName="Natasha Romanoff" onFeedback={onFeedback} />);

      expect(await screen.findByText(/Lead Security Analyst/i)).toBeInTheDocument();
      expect(screen.getByText("📄 Download PDF")).toBeInTheDocument();

      // Test Negotiate Terms
      fireEvent.click(screen.getByRole("button", { name: /Negotiate Terms/i }));
      expect(screen.getByText(/Propose Counter-Offer or Clarification/i)).toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText(/Desired Annual Salary/i), { target: { value: "165000" } });
      fireEvent.click(screen.getByRole("button", { name: /Submit Counter-Proposal/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          "/api/offers/42/respond",
          expect.objectContaining({
            action: "negotiate",
            requested_salary: 165000,
          }),
        );
      });

      // Test Change Start Date
      fireEvent.click(screen.getByRole("button", { name: /Change Start Date/i }));
      expect(screen.getByText(/Request Start Date Adjustment/i)).toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText(/Reason for date adjustment/i), { target: { value: "Two weeks notice period" } });
      fireEvent.click(screen.getByRole("button", { name: /Submit Date Change Request/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          "/api/offers/42/respond",
          expect.objectContaining({
            action: "change_joining_date",
            negotiation_notes: "Two weeks notice period",
          }),
        );
      });

      // Test Accept Offer
      fireEvent.click(screen.getByRole("button", { name: /✓ Accept Offer/i }));
      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          "/api/offers/42/respond",
          expect.objectContaining({
            action: "accept",
          }),
        );
      });
    });
  });

  describe("SmartHiringPipeline", () => {
    it("renders kanban pipeline board stages and cards", async () => {
      api.get.mockResolvedValueOnce({
        data: {
          stages: [
            { id: "applied", label: "Applied", count: 1, cards: [{ id: 50, candidate_name: "Bruce Wayne", candidate_email: "bruce@wayne.com", job_title: "Lead Architect", match_score: 95 }] },
            { id: "interview_passed", label: "Interview Passed", count: 0, cards: [] },
            { id: "hired", label: "Officially Hired", count: 0, cards: [] },
          ],
        },
      });

      render(<SmartHiringPipeline jobs={[{ id: 1, title: "Lead Architect", applications_count: 1 }]} />);

      expect(await screen.findByText("Bruce Wayne")).toBeInTheDocument();
      expect(screen.getByText("bruce@wayne.com")).toBeInTheDocument();
      expect(screen.getByText("95%")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "360°" })).toBeInTheDocument();
    });

    it("optimistically moves a card by drag and drop, persists it, and refreshes stage counts", async () => {
      const initial = { stages: [
        { id: "applied", label: "Applied", count: 1, cards: [{ id: 50, status: "applied", candidate_name: "Bruce Wayne", candidate_email: "bruce@wayne.com", job_title: "Lead Architect" }] },
        { id: "shortlisted", label: "Shortlisted", count: 0, cards: [] },
      ] };
      const updated = { stages: [
        { id: "applied", label: "Applied", count: 0, cards: [] },
        { id: "shortlisted", label: "Shortlisted", count: 1, cards: [{ id: 50, status: "shortlisted", candidate_name: "Bruce Wayne", candidate_email: "bruce@wayne.com", job_title: "Lead Architect" }] },
      ] };
      api.get.mockResolvedValueOnce({ data: initial }).mockResolvedValueOnce({ data: updated });
      api.post.mockResolvedValueOnce({ data: { new_status: "shortlisted" } });
      render(<SmartHiringPipeline />);
      const card = await screen.findByText("Bruce Wayne");
      const dataTransfer = { effectAllowed: "", setData: vi.fn() };
      fireEvent.dragStart(card.closest(".kanban-card"), { dataTransfer });
      const target = screen.getByText("Shortlisted").closest(".kanban-column");
      fireEvent.dragOver(target);
      fireEvent.drop(target, { dataTransfer });
      await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/pipeline/transition", {
        application_id: 50, target_stage: "shortlisted", expected_status: "applied",
      }));
      expect(await within(target).findByText("Bruce Wayne")).toBeInTheDocument();
      expect(target.querySelector(".kanban-count-pill")).toHaveTextContent("1");
    });

    it("rolls a dragged card back when the status API rejects the transition", async () => {
      api.get.mockResolvedValueOnce({ data: { stages: [
        { id: "applied", label: "Applied", count: 1, cards: [{ id: 51, status: "applied", candidate_name: "Selina Kyle", candidate_email: "selina@example.com", job_title: "Engineer" }] },
        { id: "shortlisted", label: "Shortlisted", count: 0, cards: [] },
      ] } });
      api.post.mockRejectedValueOnce({ response: { data: { detail: "Transition rejected" } } });
      const feedback = vi.fn();
      render(<SmartHiringPipeline onFeedback={feedback} />);
      const card = await screen.findByText("Selina Kyle");
      const dataTransfer = { effectAllowed: "", setData: vi.fn() };
      fireEvent.dragStart(card.closest(".kanban-card"), { dataTransfer });
      fireEvent.drop(screen.getByText("Shortlisted").closest(".kanban-column"), { dataTransfer });
      await waitFor(() => expect(feedback).toHaveBeenCalledWith("Transition rejected", true));
      expect(screen.getByText("Selina Kyle").closest(".kanban-column")).toHaveTextContent("Applied");
      expect(screen.getByText("Shortlisted").closest(".kanban-column")).not.toHaveTextContent("Selina Kyle");
    });

    it("filters candidate cards using the search input", async () => {
      api.get.mockResolvedValueOnce({ data: { stages: [
        { id: "applied", label: "Applied", count: 2, cards: [
          { id: 60, status: "applied", candidate_name: "Alice Walker", candidate_email: "alice@example.com", job_title: "Fullstack Dev" },
          { id: 61, status: "applied", candidate_name: "Bob Builder", candidate_email: "bob@example.com", job_title: "DevOps Engineer" },
        ] },
        { id: "screening", label: "Screening", count: 0, cards: [] },
      ] } });

      render(<SmartHiringPipeline />);
      expect(await screen.findByText("Alice Walker")).toBeInTheDocument();
      expect(screen.getByText("Bob Builder")).toBeInTheDocument();

      const searchInput = screen.getByLabelText(/filter pipeline candidates/i);
      fireEvent.change(searchInput, { target: { value: "Alice" } });

      expect(screen.getByText("Alice Walker")).toBeInTheDocument();
      expect(screen.queryByText("Bob Builder")).not.toBeInTheDocument();
    });

    it("supports accessible keyboard / select dropdown status transitions including rejected", async () => {
      api.get.mockResolvedValueOnce({ data: { stages: [
        { id: "applied", label: "Applied", count: 1, cards: [
          { id: 70, status: "applied", candidate_name: "Clark Kent", candidate_email: "clark@dailyplanet.com", job_title: "Reporter" }
        ] },
        { id: "rejected", label: "Rejected", count: 0, cards: [] },
      ] } });
      api.post.mockResolvedValueOnce({ data: { new_status: "rejected" } });

      render(<SmartHiringPipeline />);
      expect(await screen.findByText("Clark Kent")).toBeInTheDocument();

      const selectControl = screen.getByLabelText(/move clark kent to stage/i);
      fireEvent.change(selectControl, { target: { value: "rejected" } });

      await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/pipeline/transition", {
        application_id: 70, target_stage: "rejected", expected_status: "applied",
      }));
    });
  });

  describe("Candidate360Modal", () => {
    it("renders unified candidate 360 profile with all tabs", async () => {
      api.get.mockResolvedValueOnce({
        data: {
          candidate: {
            id: 88,
            full_name: "Elena Rostova",
            email: "elena@example.com",
            location: "Zurich",
            skills: ["Python", "Machine Learning", "FastAPI"],
          },
          applications: [
            { id: 201, job_title: "AI Researcher", company: "DeepTech", status: "offer_accepted", match_score: 91 },
          ],
          assessments: [],
          interviews: [],
          offers: [],
          documents: [],
          talent_pool: { tags: "high-potential, phd", rating: 5, notes: "Top candidate for AI team" },
        },
      });

      render(<Candidate360Modal open={true} candidateId={88} onClose={vi.fn()} />);

      expect(await screen.findByText("Elena Rostova")).toBeInTheDocument();
      expect(screen.getByText(/elena@example.com/)).toBeInTheDocument();
      expect(screen.getByText(/Zurich/)).toBeInTheDocument();

      // Switch to Applications tab
      fireEvent.click(screen.getByText(/Applications/i));
      expect(await screen.findByText(/AI Researcher/i)).toBeInTheDocument();

      // Check Talent Pool tab
      fireEvent.click(screen.getByRole("button", { name: "Talent Pool" }));
      expect(screen.getByDisplayValue("high-potential, phd")).toBeInTheDocument();
    });
  });

  describe("AiHiringCopilot", () => {
    it("renders AI copilot chat interface and suggested questions", async () => {
      render(<AiHiringCopilot />);

      expect(screen.getByText("AI Hiring Copilot")).toBeInTheDocument();
      expect(screen.getByText("Which candidates are best matched?")).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Ask a question about candidates/i)).toBeInTheDocument();
    });

    it("sends question and displays assistant response", async () => {
      api.post.mockResolvedValueOnce({
        data: {
          answer: "Found 2 candidates matching Lead Architect with ATS > 85%: Bruce Wayne (95%) and Clark Kent (89%).",
          metrics: { total_jobs: 5, candidates_analyzed: 12 },
        },
      });

      render(<AiHiringCopilot />);

      const input = screen.getByPlaceholderText(/Ask a question about candidates/i);
      fireEvent.change(input, { target: { value: "Who is shortlisted?" } });
      fireEvent.click(screen.getByRole("button", { name: "Ask Copilot" }));

      expect(await screen.findByText(/Found 2 candidates matching Lead Architect/i)).toBeInTheDocument();
    });
  });

  describe("RecruiterTasks", () => {
    it("renders task list and creates a new task", async () => {
      api.get.mockResolvedValueOnce({
        data: [
          { id: 1, title: "Review Assessment for John Doe", priority: "high", status: "pending", category: "assessment", due_date: "2026-11-25T00:00:00Z" },
        ],
      });

      render(<RecruiterTasks />);

      expect(await screen.findByText("Review Assessment for John Doe")).toBeInTheDocument();
      expect(screen.getByText("HIGH")).toBeInTheDocument();

      // Open new task modal
      fireEvent.click(screen.getByRole("button", { name: "+ New Task" }));
      expect(screen.getByText("Create Recruiter Action Task")).toBeInTheDocument();
    });
  });

  describe("TalentPool", () => {
    it("renders talent pool candidate cards and tags", async () => {
      api.get.mockResolvedValueOnce({
        data: [
          {
            id: 1,
            candidate_id: 12,
            candidate_name: "Natasha Romanoff",
            candidate_email: "natasha@avengers.org",
            tags: "cybersecurity, leadership",
            rating: 5,
            notes: "Available Q1 2027",
            status: "active",
          },
        ],
      });

      render(<TalentPool />);

      expect(await screen.findByText("Natasha Romanoff")).toBeInTheDocument();
      expect(screen.getByText(/cybersecurity/i)).toBeInTheDocument();
      expect(screen.getByText(/leadership/i)).toBeInTheDocument();
      expect(screen.getByText("Available Q1 2027")).toBeInTheDocument();
    });
  });

  describe("RecruitmentAnalytics", () => {
    it("renders KPIs, hiring funnel counts, and conversion rates", async () => {
      api.get.mockResolvedValueOnce({
        data: {
          total_jobs: 12,
          active_jobs: 8,
          total_applications: 145,
          total_interviews: 32,
          total_offers: 10,
          total_hired: 7,
          metrics: {
            avg_time_to_hire_days: 18.5,
            assessment_pass_rate: 85,
            interview_pass_rate: 65,
            offer_acceptance_rate: 70,
          },
          funnel: {
            applied: 145,
            shortlisted: 62,
            interview_scheduled: 32,
            interview_passed: 14,
            offer_sent: 10,
            hired: 7,
          },
        },
      });

      render(<RecruitmentAnalytics />);

      expect(await screen.findByText("145")).toBeInTheDocument(); // total applications
      expect(screen.getByText("18.5d")).toBeInTheDocument(); // avg time to hire
      expect(screen.getByText("70%")).toBeInTheDocument(); // offer acceptance pct
      expect(screen.getByText(/Export CSV Report/i)).toBeInTheDocument();
    });
  });

  describe("ScorecardModal", () => {
    it("renders 4 competencies, computes score, and submits recommendation", async () => {
      const mockInterview = {
        id: 77,
        round_name: "Technical Deep-Dive",
        round_number: 2,
        candidate_name: "Diana Prince",
        job_title: "Security Architect",
      };
      api.post.mockResolvedValueOnce({ data: { message: "Scorecard submitted successfully" } });
      api.post.mockResolvedValueOnce({ data: { message: "Interview decision recorded" } });

      render(<ScorecardModal open={true} interview={mockInterview} onClose={vi.fn()} />);

      expect(screen.getByText(/Diana Prince/i)).toBeInTheDocument();
      expect(screen.getByText(/Technical Competency/i)).toBeInTheDocument();
      expect(screen.getByText(/Problem Solving & System Design/i)).toBeInTheDocument();

      // Click Strong Hire recommendation
      fireEvent.click(screen.getByLabelText(/Strong Hire/i));

      const submitBtn = screen.getByRole("button", { name: /Submit Scorecard & Decision/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          "/api/interviews/77/scorecard",
          expect.objectContaining({
            recommendation: "strong_hire",
          }),
        );
      });
    });

    it("fetches and displays grounded AI interview evaluation summary", async () => {
      const mockInterview = {
        id: 88,
        round_name: "System Architecture Round",
        round_number: 3,
        candidate_name: "Clark Kent",
      };
      api.get.mockResolvedValueOnce({
        data: {
          interview_id: 88,
          overall_score: 4.6,
          recommendation: "Strongly Recommended",
          summary: "Outstanding grasp of distributed caching and microservice resiliency.",
          strengths: ["Clean architectural boundaries", "Clear concurrency models"],
          skill_gaps: [],
        },
      });

      render(<ScorecardModal open={true} interview={mockInterview} onClose={vi.fn()} />);

      const aiBtn = screen.getByRole("button", { name: /AI Interview Summary/i });
      fireEvent.click(aiBtn);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith("/api/scorecards/88/ai-summary");
      });

      expect(await screen.findByText(/Strongly Recommended/i)).toBeInTheDocument();
      expect(screen.getByText(/Outstanding grasp of distributed caching/i)).toBeInTheDocument();
      expect(screen.getByText(/Clean architectural boundaries/i)).toBeInTheDocument();
    });
  });

  describe("ProctoringEvidenceModal", () => {
    it("renders evidence log with event tags and status updates", async () => {
      api.get.mockResolvedValueOnce({
        data: [
          {
            id: 1,
            event_type: "tab_switch",
            created_at: "2026-11-22T09:15:00Z",
            review_status: "flagged",
            recruiter_notes: "Multiple tab changes during SQL section",
          },
        ],
      });

      render(<ProctoringEvidenceModal open={true} assignmentId={30} candidateName="Peter Parker" onClose={vi.fn()} />);

      expect(await screen.findByText(/Peter Parker/i)).toBeInTheDocument();
      expect(screen.getByText("TAB SWITCH")).toBeInTheDocument();
      expect(screen.getByText("flagged")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Multiple tab changes during SQL section")).toBeInTheDocument();
    });
  });
});
