import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RecruiterAssessments, {
  normalizeSkill,
  toLocalDatetimeInput,
  toUtcIsoString,
} from "./RecruiterAssessments";

vi.mock("../api", () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}));
import api from "../api";

describe("RecruiterAssessments empty job state", () => {
  it("requires an approved published job before enabling assessment creation", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<RecruiterAssessments jobs={[{ id: 4, title: "Pending role", status: "pending" }]} />);

    expect(await screen.findByText(/approved, published job is required/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create assessment/i })).toBeDisabled();
  });

  it("points recruiters to the job form when no jobs are available", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<RecruiterAssessments jobs={[]} />);

    expect(await screen.findByText(/post a job first/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Post a Job" })).toHaveAttribute(
      "href",
      "#recruiter-post-job",
    );
    expect(screen.getByRole("button", { name: /create assessment/i })).toBeDisabled();
  });

  it("lets the recruiter edit their AI generated question before adding it", async () => {
    const question = {
      id: 51,
      skill: "Python",
      category: "AI Generated",
      difficulty: "Medium",
      question_text: "Which Python collection stores key-value pairs?",
      options: ["dict", "list", "set", "tuple"],
      correct_option_index: 0,
      explanation: "A dictionary maps keys to values.",
      marks: 2,
      is_editable: true,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [question], skills: ["Python"], categories: ["AI Generated"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });
    api.put.mockResolvedValue({ data: { ...question, question_text: "Edited Python MCQ" } });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Question text" }), {
      target: { value: "Edited Python MCQ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Question Edits" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith(
      "/api/recruiter/question-bank/51",
      expect.objectContaining({ question_text: "Edited Python MCQ", correct_option_index: 0 }),
    ));
    expect(await screen.findByText("Edited Python MCQ")).toBeInTheDocument();
  });

  it("displays covered and missing job required skills when building an assessment", async () => {
    const question = {
      id: 51,
      skill: "Python",
      category: "Technical",
      difficulty: "Medium",
      question_text: "What is Python?",
      options: ["Language", "Database", "OS", "Browser"],
      correct_option_index: 0,
      marks: 2,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({
          data: {
            items: [question],
            skills: ["Python", "FastAPI"],
            categories: ["Technical"],
            job_skills: ["Python", "FastAPI"],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    expect(await screen.findByText("Job Required Skills Coverage")).toBeInTheDocument();
    expect(screen.getByText(/⚠ Python \(Not covered\)/)).toBeInTheDocument();
    expect(screen.getByText(/⚠ FastAPI \(Not covered\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    expect(await screen.findByText(/✓ Python \(1 question\)/)).toBeInTheDocument();
    expect(screen.getByText(/⚠ FastAPI \(Not covered\)/)).toBeInTheDocument();
    expect(screen.getByText(/Skill Gap Warning/)).toBeInTheDocument();
  });

  it("shows visible on-screen error banner when title is missing on Publish Assessment", async () => {
    const question = {
      id: 101,
      skill: "Python",
      category: "Technical",
      difficulty: "Easy",
      question_text: "What is a lambda in Python?",
      options: ["Anonymous function", "Class", "Loop", "Module"],
      correct_option_index: 0,
      marks: 2,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [question], skills: ["Python"], categories: ["Technical"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    // Add question so questions are present
    expect(await screen.findByText("What is a lambda in Python?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    // Click Publish Assessment without entering a title
    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.click(publishBtn);

    // Visible on-screen error in the sticky footer and builder
    expect(await screen.findByText(/Enter an assessment title before publishing/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("shows visible on-screen error banner when passing marks >= total marks", async () => {
    const question = {
      id: 102,
      skill: "Python",
      category: "Technical",
      difficulty: "Easy",
      question_text: "What does len() do?",
      options: ["Returns length", "Returns type", "Sorts list", "Deletes list"],
      correct_option_index: 0,
      marks: 1,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [question], skills: ["Python"], categories: ["Technical"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    expect(await screen.findByText("What does len() do?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Assessment Title/i), { target: { value: "Python Basics Test" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    // Passing marks defaults to 1, total marks is 1 => passMarks >= totalMarks
    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.click(publishBtn);

    expect(await screen.findByText(/Passing marks \(1\) must be strictly less than total marks \(1\)/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("shows visible on-screen error when no MCQ questions have been selected", async () => {
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [], skills: ["Python"], categories: ["Technical"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    fireEvent.change(await screen.findByPlaceholderText(/Assessment Title/i), { target: { value: "Empty Test" } });
    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.click(publishBtn);

    expect(await screen.findByText(/Select at least 1 MCQ question from the Question Bank before publishing/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("successfully publishes assessment with loading state and closes builder", async () => {
    const question = {
      id: 103,
      skill: "Python",
      category: "Technical",
      difficulty: "Medium",
      question_text: "What does isinstance() check?",
      options: ["Type membership", "Object identity", "Memory address", "Scope"],
      correct_option_index: 0,
      marks: 5,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [question], skills: ["Python"], categories: ["Technical"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });
    let resolvePost;
    api.post.mockImplementation(() => new Promise((resolve) => { resolvePost = resolve; }));

    const onFeedbackMock = vi.fn();
    render(
      <RecruiterAssessments
        jobs={[{ id: 7, title: "Python role", status: "published" }]}
        onFeedback={onFeedbackMock}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    expect(await screen.findByText("What does isinstance() check?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Assessment Title/i), { target: { value: "Python Intermediate Assessment" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    // Passing marks is 1, total marks is 5 -> valid!
    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.click(publishBtn);

    // In-flight loading state
    expect(publishBtn).toHaveTextContent("Publishing Assessment...");
    expect(publishBtn).toBeDisabled();

    // Resolve post
    resolvePost({ data: { id: 88, title: "Python Intermediate Assessment", status: "published" } });

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/api/recruiter/assessments",
        expect.objectContaining({
          job_id: 7,
          title: "Python Intermediate Assessment",
          status: "published",
          question_ids: [103],
          duration_minutes: 30,
          passing_marks: 1,
        })
      );
    });

    expect(onFeedbackMock).toHaveBeenCalledWith(expect.stringContaining("Assessment published!"), false);
  });

  it("supports keyboard interaction (Enter key) on the Publish Assessment button", async () => {
    const question = {
      id: 104,
      skill: "Python",
      category: "Technical",
      difficulty: "Easy",
      question_text: "What is str()?",
      options: ["String cast", "Float", "Boolean", "List"],
      correct_option_index: 0,
      marks: 3,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({ data: { items: [question], skills: ["Python"], categories: ["Technical"], job_skills: ["Python"] } });
      }
      return Promise.resolve({ data: [] });
    });
    api.post.mockResolvedValue({ data: { id: 99, title: "Keyboard Test", status: "published" } });

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    expect(await screen.findByText("What is str()?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Assessment Title/i), { target: { value: "Keyboard Test" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.keyDown(publishBtn, { key: "Enter" });

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/api/recruiter/assessments",
        expect.objectContaining({ title: "Keyboard Test", status: "published" })
      );
    });
  });

  it("handles skill gap cancellation gracefully with clear visible notice, and publishes on next click", async () => {
    const question = {
      id: 105,
      skill: "Python",
      category: "Technical",
      difficulty: "Medium",
      question_text: "Python question",
      options: ["A", "B", "C", "D"],
      correct_option_index: 0,
      marks: 4,
    };
    api.get.mockImplementation((path) => {
      if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
      if (path === "/api/recruiter/question-bank") {
        return Promise.resolve({
          data: {
            items: [question],
            skills: ["Python", "Docker"],
            categories: ["Technical"],
            job_skills: ["Python", "Docker"], // Docker is missing
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
    api.post.mockResolvedValue({ data: { id: 100, title: "Docker Gap Test", status: "published" } });

    // Recruiter cancels the initial confirmation
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false);

    render(<RecruiterAssessments jobs={[{ id: 7, title: "Python role", status: "published" }]} />);
    fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

    expect(await screen.findByText("Python question")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Assessment Title/i), { target: { value: "Docker Gap Test" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));

    const publishBtn = screen.getByRole("button", { name: "Publish Assessment" });
    fireEvent.click(publishBtn);

    expect(confirmSpy).toHaveBeenCalled();
    // On-screen notice is displayed, not silent exit
    expect(await screen.findByText(/Assessment not published: Required skill\(s\) not covered: Docker/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    // Clicking Publish Assessment again proceeds anyway
    fireEvent.click(publishBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/api/recruiter/assessments",
        expect.objectContaining({ title: "Docker Gap Test", status: "published" })
      );
    });

    confirmSpy.mockRestore();
  });

  describe("Assessment Expiry Date & Time handling", () => {
    it("converts between UTC ISO and local datetime-local format accurately without drift", () => {
      expect(toLocalDatetimeInput("")).toBe("");
      expect(toLocalDatetimeInput(null)).toBe("");
      expect(toLocalDatetimeInput("invalid")).toBe("");

      // Roundtrip test with a known UTC ISO string
      const utcIso = "2026-11-28T14:30:00.000Z";
      const localStr = toLocalDatetimeInput(utcIso);
      expect(localStr).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      const backToUtc = toUtcIsoString(localStr);
      expect(backToUtc).toBe(utcIso);
    });

    it("populates existing expiry datetime into editor without wiping and allows quick updates", async () => {
      const futureExpiry = new Date(Date.now() + 86400000 * 5).toISOString();
      const existingAssessment = {
        id: 42,
        job_id: 7,
        title: "Frontend Technical Test",
        status: "published",
        assignments_count: 0,
        description: "Test description",
        instructions: "Test instructions",
        duration_minutes: 45,
        passing_marks: 3,
        expires_at: futureExpiry,
        questions: [
          {
            id: 1,
            question_bank_id: 101,
            skill: "HTML",
            category: "Frontend",
            difficulty: "Easy",
            question_text: "HTML question",
            options: ["A", "B", "C", "D"],
            marks: 5,
          },
        ],
      };

      api.get.mockImplementation((path) => {
        if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [existingAssessment] });
        if (path === "/api/recruiter/assessments/42") return Promise.resolve({ data: existingAssessment });
        if (path === "/api/recruiter/question-bank") {
          return Promise.resolve({
            data: {
              items: [],
              skills: ["HTML"],
              categories: ["Frontend"],
              job_skills: ["HTML"],
            },
          });
        }
        return Promise.resolve({ data: [] });
      });
      api.put.mockResolvedValue({ data: { ...existingAssessment, title: "Frontend Technical Test (Updated)" } });

      render(<RecruiterAssessments jobs={[{ id: 7, title: "Frontend Role", status: "published" }]} />);

      expect(await screen.findByText("Frontend Technical Test")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Edit/i }));

      // Expect datetime input to have the converted local string (NOT empty!)
      const expiryInput = await screen.findByLabelText(/Assessment Expiry Date/i);
      expect(expiryInput.value).toBe(toLocalDatetimeInput(futureExpiry));
      expect(expiryInput.value).not.toBe("");

      // Test quick expiry buttons
      fireEvent.click(screen.getByRole("button", { name: "+7 Days" }));
      expect(expiryInput.value).not.toBe("");

      // Clear button
      fireEvent.click(screen.getByRole("button", { name: "Clear" }));
      expect(expiryInput.value).toBe("");

      // Reset to future
      fireEvent.click(screen.getByRole("button", { name: "+3 Days" }));

      // Save update
      fireEvent.click(screen.getByRole("button", { name: "Publish Assessment" }));

      await waitFor(() => {
        expect(api.put).toHaveBeenCalledWith(
          "/api/recruiter/assessments/42",
          expect.objectContaining({
            title: "Frontend Technical Test",
            status: "published",
            question_ids: [101],
          })
        );
      });
    });

    it("displays validation error when publishing with past expiry, but allows saving as draft", async () => {
      const pastExpiry = "2020-01-01T12:00:00.000Z";
      const draftAssessment = {
        id: 43,
        job_id: 7,
        title: "Draft Test",
        status: "draft",
        assignments_count: 0,
        description: "",
        instructions: "Test instructions",
        duration_minutes: 30,
        passing_marks: 1,
        expires_at: pastExpiry,
        questions: [
          {
            id: 2,
            question_bank_id: 102,
            skill: "HTML",
            category: "Frontend",
            difficulty: "Easy",
            question_text: "HTML question 2",
            options: ["A", "B", "C", "D"],
            marks: 5,
          },
        ],
      };

      api.get.mockImplementation((path) => {
        if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [draftAssessment] });
        if (path === "/api/recruiter/assessments/43") return Promise.resolve({ data: draftAssessment });
        if (path === "/api/recruiter/question-bank") {
          return Promise.resolve({
            data: { items: [], skills: ["HTML"], categories: ["Frontend"], job_skills: ["HTML"] },
          });
        }
        return Promise.resolve({ data: [] });
      });
      api.put.mockResolvedValue({ data: draftAssessment });

      render(<RecruiterAssessments jobs={[{ id: 7, title: "Frontend Role", status: "published" }]} />);

      expect(await screen.findByText("Draft Test")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Edit/i }));

      // Notice for past expiry is visible
      expect(await screen.findByText(/Selected expiry date is in the past/i)).toBeInTheDocument();

      // Attempting to publish with past expiry fails
      fireEvent.click(screen.getByRole("button", { name: "Publish Assessment" }));
      expect(await screen.findByText(/Assessment expiry date must be in the future/i)).toBeInTheDocument();
      expect(api.put).not.toHaveBeenCalled();

      // Saving as draft is permitted even with past expiry
      fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));
      await waitFor(() => {
        expect(api.put).toHaveBeenCalledWith(
          "/api/recruiter/assessments/43",
          expect.objectContaining({
            status: "draft",
          })
        );
      });
    });
  });

  describe("Frontend Developer skill coverage and question deduplication", () => {
    it("correctly calculates 100% skill coverage across HTML and Responsive Design and prevents duplicate questions", async () => {
      const qHtml = {
        id: 201,
        skill: "HTML",
        category: "Frontend",
        difficulty: "Easy",
        question_text: "Why use button instead of div?",
        options: ["A", "B", "C", "D"],
        correct_option_index: 0,
        marks: 1,
      };
      const qResponsive = {
        id: 202,
        skill: "Responsive Design",
        category: "Frontend",
        difficulty: "Medium",
        question_text: "Which meta tag is used for viewport?",
        options: ["A", "B", "C", "D"],
        correct_option_index: 0,
        marks: 1,
      };

      api.get.mockImplementation((path) => {
        if (path === "/api/recruiter/assessments") return Promise.resolve({ data: [] });
        if (path === "/api/recruiter/question-bank") {
          return Promise.resolve({
            data: {
              items: [qHtml, qResponsive],
              skills: ["HTML", "Responsive Design"],
              categories: ["Frontend"],
              job_skills: ["HTML", "Responsive Design"],
            },
          });
        }
        return Promise.resolve({ data: [] });
      });

      render(<RecruiterAssessments jobs={[{ id: 41, title: "Frontend Developer", status: "published" }]} />);
      fireEvent.click(screen.getByRole("button", { name: /create assessment/i }));

      // Initially 0% covered
      expect(await screen.findByText(/0 of 2 required skills covered \(0%\)/i)).toBeInTheDocument();

      // Add HTML question
      const addBtns = screen.getAllByRole("button", { name: "+ Add" });
      fireEvent.click(addBtns[0]);

      expect(await screen.findByText(/1 of 2 required skills covered \(50%\)/i)).toBeInTheDocument();
      expect(screen.getByText(/✓ HTML \(1 question\)/i)).toBeInTheDocument();
      expect(screen.getByText(/⚠ Responsive Design \(Not covered\)/i)).toBeInTheDocument();

      // Add Responsive Design question
      const responsiveAddBtn = screen.getByRole("button", { name: "+ Add" });
      fireEvent.click(responsiveAddBtn);

      // Now 100% covered!
      expect(await screen.findByText(/2 of 2 required skills covered \(100%\)/i)).toBeInTheDocument();
      expect(screen.getByText(/✓ Responsive Design \(1 question\)/i)).toBeInTheDocument();

      // All add buttons should now say "Added" and be disabled
      const addedBtns = screen.getAllByRole("button", { name: "Added" });
      expect(addedBtns).toHaveLength(2);
      expect(addedBtns[0]).toBeDisabled();
      expect(addedBtns[1]).toBeDisabled();
    });
  });
});
