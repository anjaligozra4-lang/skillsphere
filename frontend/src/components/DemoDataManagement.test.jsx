import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DemoDataManagement from "./DemoDataManagement";

vi.mock("../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));
import api from "../api";

describe("DemoDataManagement Component (Module 16)", () => {
  const sampleRecords = [
    {
      id: 101,
      entity_type: "candidate",
      entity_id: 42,
      tag: "qa",
      is_kept: false,
      is_archived: false,
      notes: "QA Candidate Fixture",
      marked_by: "Test Recruiter",
      created_at: "2026-11-25T10:00:00Z",
      display: {
        title: "Test Candidate",
        subtitle: "test.cand@example.com",
        status: "Active",
      },
    },
    {
      id: 102,
      entity_type: "job",
      entity_id: 15,
      tag: "sample",
      is_kept: true,
      is_archived: false,
      notes: "Sample Job",
      marked_by: "Test Recruiter",
      created_at: "2026-11-25T09:00:00Z",
      display: {
        title: "Sample React Dev",
        subtitle: "Engineering",
        status: "published",
      },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders demo records with correct classification tags and Kept status", async () => {
    api.get.mockImplementation((path) => {
      if (path.includes("/api/demo-data/records")) {
        return Promise.resolve({ data: sampleRecords });
      }
      return Promise.resolve({ data: [] });
    });

    render(<DemoDataManagement onFeedback={vi.fn()} />);

    expect(await screen.findByText("Demo & Test Data Management")).toBeInTheDocument();
    expect(await screen.findByText("Test Candidate")).toBeInTheDocument();
    expect(screen.getByText("Sample React Dev")).toBeInTheDocument();
    expect(screen.getAllByText("QA").length).toBeGreaterThan(0);
    expect(screen.getByText("SAMPLE")).toBeInTheDocument();
    expect(screen.getByText("🔒 KEPT")).toBeInTheDocument();
  });

  it("toggles Keep status when Keep / Unkeep button is clicked", async () => {
    api.get.mockImplementation((path) => {
      if (path.includes("/api/demo-data/records")) {
        return Promise.resolve({ data: sampleRecords });
      }
      return Promise.resolve({ data: [] });
    });
    api.post.mockResolvedValue({ data: { success: true, message: "Updated Keep status" } });

    render(<DemoDataManagement onFeedback={vi.fn()} />);

    expect(await screen.findByText("Test Candidate")).toBeInTheDocument();
    const keepButtons = screen.getAllByRole("button", { name: "Keep" });
    fireEvent.click(keepButtons[0]);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/api/demo-data/keep", {
        meta_id: 101,
        is_kept: true,
      });
    });
  });

  it("opens impact analysis modal and blocks permanent delete without confirmation text", async () => {
    api.get.mockImplementation((path) => {
      if (path.includes("/api/demo-data/records")) {
        return Promise.resolve({ data: sampleRecords });
      }
      return Promise.resolve({ data: [] });
    });
    api.post.mockImplementation((path) => {
      if (path === "/api/demo-data/preview-impact") {
        return Promise.resolve({
          data: {
            impacts: [
              {
                meta_id: 101,
                entity_type: "candidate",
                entity_id: 42,
                can_delete: true,
                warnings: ["Candidate has 1 application record(s)."],
                related_counts: { applications: 1 },
              },
            ],
            has_blocked: false,
            has_warnings: true,
            total_analyzed: 1,
          },
        });
      }
      return Promise.resolve({ data: { result: { deleted_count: 1 } } });
    });

    render(<DemoDataManagement onFeedback={vi.fn()} />);

    expect(await screen.findByText("Test Candidate")).toBeInTheDocument();
    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[0]);

    expect(await screen.findByText("Confirm Permanent Deletion")).toBeInTheDocument();
    expect(screen.getByText(/Candidate has 1 application record/i)).toBeInTheDocument();

    const permDeleteBtn = screen.getByRole("button", { name: "Permanently Delete" });
    expect(permDeleteBtn).toBeDisabled();

    // Type required confirmation text
    const confirmInput = screen.getByPlaceholderText("Type CONFIRM PERMANENT DELETE");
    fireEvent.change(confirmInput, { target: { value: "CONFIRM PERMANENT DELETE" } });

    expect(permDeleteBtn).not.toBeDisabled();
    fireEvent.click(permDeleteBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/api/demo-data/delete", {
        meta_ids: [101],
        confirm_text: "CONFIRM PERMANENT DELETE",
        permanent: true,
      });
    });
  });

  it("switches to audit trail tab and displays audit log entries", async () => {
    api.get.mockImplementation((path) => {
      if (path.includes("/api/demo-data/records")) {
        return Promise.resolve({ data: [] });
      }
      if (path.includes("/api/demo-data/audit-logs")) {
        return Promise.resolve({
          data: [
            {
              id: 1,
              action: "mark",
              entity_type: "job",
              entity_id: 15,
              details: JSON.stringify({ tag: "qa" }),
              performed_by: "Test Recruiter",
              created_at: "2026-11-25T10:05:00Z",
            },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    });

    render(<DemoDataManagement onFeedback={vi.fn()} />);

    const auditTabBtn = screen.getByRole("button", { name: "Audit Trail" });
    fireEvent.click(auditTabBtn);

    expect(await screen.findByText("Immutable record of all demo data operations.")).toBeInTheDocument();
    expect(screen.getByText("MARK")).toBeInTheDocument();
    expect(screen.getByText("job #15")).toBeInTheDocument();
  });
});
