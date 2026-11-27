import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import CreateRecruiterModal from "./CreateRecruiterModal";
import api from "../api";

vi.mock("../api", () => ({
  default: {
    post: vi.fn(),
  },
}));

describe("CreateRecruiterModal Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not render when open is false", () => {
    render(<CreateRecruiterModal open={false} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders with required inputs and non-editable Recruiter role", () => {
    render(<CreateRecruiterModal open={true} onClose={vi.fn()} onCreated={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: "Add Recruiter Account" })).toBeDefined();
    expect(screen.getByLabelText(/Full Name \*/i)).toBeDefined();
    expect(screen.getByLabelText(/Email Address \*/i)).toBeDefined();
    expect(screen.getByLabelText(/Temporary Password \*/i)).toBeDefined();

    const roleInput = screen.getByLabelText(/Role/i);
    expect(roleInput).toBeDefined();
    expect(roleInput.value).toBe("Recruiter");
    expect(roleInput.disabled).toBe(true);
  });

  it("toggles password visibility", () => {
    render(<CreateRecruiterModal open={true} onClose={vi.fn()} onCreated={vi.fn()} />);

    const passwordInput = screen.getByLabelText(/Temporary Password \*/i);
    const toggleButton = screen.getByRole("button", { name: /Show password/i });

    expect(passwordInput.type).toBe("password");
    fireEvent.click(toggleButton);
    expect(passwordInput.type).toBe("text");
    expect(screen.getByRole("button", { name: /Hide password/i })).toBeDefined();
  });

  it("validates client-side constraints before submitting", async () => {
    render(<CreateRecruiterModal open={true} onClose={vi.fn()} onCreated={vi.fn()} />);

    const nameInput = screen.getByLabelText(/Full Name \*/i);
    const emailInput = screen.getByLabelText(/Email Address \*/i);
    const passwordInput = screen.getByLabelText(/Temporary Password \*/i);
    const submitButton = screen.getByRole("button", { name: "Create Recruiter Account" });

    // Short name
    fireEvent.change(nameInput, { target: { value: "A" } });
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });
    fireEvent.click(submitButton);

    expect(await screen.findByText(/Full name must contain at least 2 characters/i)).toBeDefined();
    expect(api.post).not.toHaveBeenCalled();

    // Short password
    fireEvent.change(nameInput, { target: { value: "Valid Recruiter" } });
    fireEvent.change(passwordInput, { target: { value: "short" } });
    fireEvent.click(submitButton);

    expect(await screen.findByText(/Temporary password must be at least 8 characters long/i)).toBeDefined();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("submits successfully and calls onCreated callback", async () => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    api.post.mockResolvedValueOnce({
      data: {
        id: 42,
        full_name: "Test Recruiter",
        email: "test.recruiter@example.com",
        role: "recruiter",
        is_active: true,
      },
    });

    render(<CreateRecruiterModal open={true} onClose={onClose} onCreated={onCreated} />);

    fireEvent.change(screen.getByLabelText(/Full Name \*/i), { target: { value: "Test Recruiter" } });
    fireEvent.change(screen.getByLabelText(/Email Address \*/i), { target: { value: "test.recruiter@example.com" } });
    fireEvent.change(screen.getByLabelText(/Temporary Password \*/i), { target: { value: "ValidPassword123!" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Recruiter Account" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/api/admin/users", {
        full_name: "Test Recruiter",
        email: "test.recruiter@example.com",
        password: "ValidPassword123!",
        role: "recruiter",
        company_id: null,
      });
    });

    expect(await screen.findByText(/Recruiter account for Test Recruiter created successfully!/i)).toBeDefined();
    expect(onCreated).toHaveBeenCalledWith({
      id: 42,
      full_name: "Test Recruiter",
      email: "test.recruiter@example.com",
      role: "recruiter",
      is_active: true,
    });
  });

  it("displays server error message when API rejects request", async () => {
    api.post.mockRejectedValueOnce({
      response: {
        status: 409,
        data: { detail: "Email is already registered" },
      },
    });

    render(<CreateRecruiterModal open={true} onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/Full Name \*/i), { target: { value: "Duplicate Recruiter" } });
    fireEvent.change(screen.getByLabelText(/Email Address \*/i), { target: { value: "duplicate@example.com" } });
    fireEvent.change(screen.getByLabelText(/Temporary Password \*/i), { target: { value: "ValidPassword123!" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Recruiter Account" }));

    expect(await screen.findByText(/Email is already registered/i)).toBeDefined();
  });
});
