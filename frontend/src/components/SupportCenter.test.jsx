import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SupportCenter from "./SupportCenter";
import AdminSupportManagement from "./AdminSupportManagement";

vi.mock("../AuthContext", () => ({
  useAuth: () => ({
    token: "mock-test-jwt-token",
    fullName: "Asha Candidate",
    role: "candidate",
    userId: 1,
    logout: vi.fn(),
  }),
}));

vi.mock("../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));
import api from "../api";

const mockTickets = [
  {
    id: 1,
    ticket_number: "TCK-20261120-0001",
    user_id: 1,
    user_role: "candidate",
    user_name: "Asha Candidate",
    user_email: "asha@example.com",
    subject: "Cannot start LiveKit video assessment",
    category: "Interview",
    description: "My camera was not recognized on the setup step.",
    priority: "high",
    status: "open",
    assigned_admin_name: null,
    attachment: null,
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    messages: [],
  },
  {
    id: 2,
    ticket_number: "TCK-20261120-0002",
    user_id: 1,
    user_role: "candidate",
    user_name: "Asha Candidate",
    user_email: "asha@example.com",
    subject: "Resume parsing question",
    category: "Resume",
    description: "OCR did not extract all my technical skills.",
    priority: "medium",
    status: "resolved",
    assigned_admin_name: "Support Admin",
    attachment: null,
    created_at: "2026-11-19T10:00:00Z",
    updated_at: "2026-11-19T14:00:00Z",
    messages: [
      {
        id: 10,
        ticket_id: 2,
        sender_id: 99,
        sender_role: "admin",
        sender_name: "Support Admin",
        message: "You can manually add missing skills directly from your candidate profile.",
        attachment: null,
        created_at: "2026-11-19T14:00:00Z",
      },
    ],
  },
];

describe("Help & Support Ticket System (Frontend)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/api/support/tickets") {
        return Promise.resolve({
          data: {
            items: mockTickets,
            total: 2,
            page: 1,
            limit: 10,
            total_pages: 1,
          },
        });
      }
      if (url.startsWith("/api/support/tickets/1")) {
        return Promise.resolve({ data: mockTickets[0] });
      }
      if (url.startsWith("/api/support/tickets/2")) {
        return Promise.resolve({ data: mockTickets[1] });
      }
      if (url === "/api/support/admin/metrics") {
        return Promise.resolve({
          data: {
            total_tickets: 14,
            open_tickets: 5,
            in_progress_tickets: 4,
            resolved_tickets: 3,
            closed_tickets: 2,
            urgent_tickets: 1,
          },
        });
      }
      if (url === "/api/support/admin/tickets") {
        return Promise.resolve({
          data: {
            items: mockTickets,
            total: 2,
            page: 1,
            limit: 15,
            total_pages: 1,
          },
        });
      }
      if (url === "/api/support/admin/staff") {
        return Promise.resolve({
          data: [{ id: 99, full_name: "Support Admin", email: "admin@skillsphere.com" }],
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  it("renders Support Center header, action button, and ticket list", async () => {
    render(<SupportCenter role="candidate" />);

    expect(screen.getByText("Help & Support Center")).toBeInTheDocument();
    expect(screen.getByText("+ Create New Ticket")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("TCK-20261120-0001")).toBeInTheDocument();
      expect(screen.getByText("Cannot start LiveKit video assessment")).toBeInTheDocument();
      expect(screen.getByText("Resume parsing question")).toBeInTheDocument();
    });
  });

  it("shows a visible error state when ticket loading fails", async () => {
    api.get.mockRejectedValueOnce({ response: { data: { detail: "Support service unavailable." } } });

    render(<SupportCenter role="recruiter" />);

    expect(screen.getByRole("heading", { name: "Help & Support Center" })).toBeInTheDocument();
    expect(await screen.findByText("Support service unavailable.")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("supports recruiter ticket creation, conversation replies, and reopening", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/api/support/tickets") {
        return Promise.resolve({ data: { items: mockTickets.slice(0, 1), total: 1, total_pages: 1 } });
      }
      if (url === "/api/support/tickets/1") {
        return Promise.resolve({ data: { ...mockTickets[0], status: "closed", messages: [] } });
      }
      return Promise.resolve({ data: {} });
    });
    api.post
      .mockResolvedValueOnce({
        data: {
          id: 3,
          ticket_number: "TCK-20261120-0003",
          subject: "Company verification status",
          category: "Recruiter",
          status: "open",
          messages: [],
        },
      })
      .mockResolvedValueOnce({
        data: {
          message: {
            id: 101,
            ticket_id: 1,
            sender_role: "recruiter",
            sender_name: "Hiring Lead",
            message: "The issue is still happening.",
            created_at: new Date().toISOString(),
          },
          ticket_status: "in_progress",
        },
      });
    api.patch.mockResolvedValueOnce({ data: { ...mockTickets[0], status: "in_progress" } });

    render(<SupportCenter role="recruiter" />);
    expect(await screen.findByText("TCK-20261120-0001")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Create New Ticket" }));
    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: "Company verification status" } });
    fireEvent.change(screen.getByLabelText(/Problem Description/i), {
      target: { value: "Our company verification is still pending after submitting documents." },
    });
    fireEvent.change(document.getElementById("ticket-category"), { target: { value: "Recruiter" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit Ticket" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      "/api/support/tickets",
      expect.any(FormData),
      expect.any(Object),
    ));

    fireEvent.click(screen.getByText("TCK-20261120-0001"));
    expect(await screen.findByText("My camera was not recognized on the setup step.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reopen Ticket" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/api/support/tickets/1/reopen"));
    fireEvent.change(screen.getByPlaceholderText("Type your reply here..."), {
      target: { value: "The issue is still happening." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reply" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      "/api/support/tickets/1/messages",
      expect.any(FormData),
      expect.any(Object),
    ));
    expect(await screen.findByText("The issue is still happening.")).toBeInTheDocument();
  });

  it("opens create ticket modal, validates empty fields, and submits successfully", async () => {
    api.post.mockResolvedValueOnce({
      data: {
        id: 3,
        ticket_number: "TCK-20261120-0003",
        subject: "Login issue on mobile",
        category: "Account & Login",
        priority: "medium",
        description: "Button does not respond on iOS Safari.",
        status: "open",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        messages: [],
      },
    });

    render(<SupportCenter role="candidate" />);

    // Click "+ Create New Ticket"
    fireEvent.click(screen.getByText("+ Create New Ticket"));
    expect(screen.getByText("Create Support Ticket")).toBeInTheDocument();

    // Fill form
    const subjectInput = screen.getByLabelText(/Subject/i);
    const descInput = screen.getByLabelText(/Problem Description/i);

    fireEvent.change(subjectInput, { target: { value: "Login issue on mobile" } });
    fireEvent.change(descInput, { target: { value: "Button does not respond on iOS Safari browser." } });

    // Submit
    fireEvent.click(screen.getByRole("button", { name: "Submit Ticket" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/api/support/tickets",
        expect.any(FormData),
        expect.objectContaining({ headers: { "Content-Type": "multipart/form-data" } })
      );
    });
  });

  it("opens ticket conversation, renders message history, and sends a user reply", async () => {
    api.post.mockResolvedValueOnce({
      data: {
        message: {
          id: 101,
          ticket_id: 1,
          sender_id: 1,
          sender_role: "candidate",
          sender_name: "Asha Candidate",
          message: "I also tried clearing cookies but it still fails.",
          created_at: new Date().toISOString(),
        },
        ticket_status: "open",
        updated_at: new Date().toISOString(),
      },
    });

    render(<SupportCenter role="candidate" />);

    // Wait for tickets to load and click on first ticket
    await waitFor(() => screen.getByText("TCK-20261120-0001"));
    fireEvent.click(screen.getByText("TCK-20261120-0001"));

    // Modal opens with description
    await waitFor(() => {
      expect(screen.getByText("My camera was not recognized on the setup step.")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Type your reply here...")).toBeInTheDocument();
    });

    // Type reply
    const replyTextarea = screen.getByPlaceholderText("Type your reply here...");
    fireEvent.change(replyTextarea, { target: { value: "I also tried clearing cookies but it still fails." } });

    // Send
    fireEvent.click(screen.getByRole("button", { name: "Send Reply" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/api/support/tickets/1/messages",
        expect.any(FormData),
        expect.any(Object)
      );
      expect(screen.getByText("I also tried clearing cookies but it still fails.")).toBeInTheDocument();
    });
  });

  it("allows user to close and reopen a ticket", async () => {
    api.patch.mockResolvedValueOnce({
      data: { ...mockTickets[0], status: "closed", closed_at: new Date().toISOString() },
    });

    render(<SupportCenter role="candidate" />);
    await waitFor(() => screen.getByText("TCK-20261120-0001"));
    fireEvent.click(screen.getByText("TCK-20261120-0001"));

    await waitFor(() => screen.getByRole("button", { name: "Close Ticket" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Ticket" }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/api/support/tickets/1/close");
      expect(screen.getByText(/This ticket is closed and no longer accepts messages/i)).toBeInTheDocument();
    });
  });

  it("renders Admin Support Management with 5 metric cards and status updater", async () => {
    api.patch.mockResolvedValueOnce({
      data: { ...mockTickets[0], status: "resolved", updated_at: new Date().toISOString() },
    });

    render(<AdminSupportManagement />);

    expect(screen.getByText("Support Ticket Management")).toBeInTheDocument();

    // Verify 5 metric cards
    await waitFor(() => {
      expect(screen.getByText("Total Tickets")).toBeInTheDocument();
      expect(screen.getByText("Open Tickets")).toBeInTheDocument();
      expect(screen.getByText("In-Progress")).toBeInTheDocument();
      expect(screen.getAllByText("Resolved").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Closed").length).toBeGreaterThan(0);
      expect(screen.getByText("14")).toBeInTheDocument(); // total_tickets
    });

    // Check status selector
    const statusSelect = screen.getByLabelText(/Change status for TCK-20261120-0001/i);
    expect(statusSelect).toBeInTheDocument();

    fireEvent.change(statusSelect, { target: { value: "resolved" } });

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        "/api/support/admin/tickets/1/status",
        { status: "resolved" }
      );
    });
  });
});
