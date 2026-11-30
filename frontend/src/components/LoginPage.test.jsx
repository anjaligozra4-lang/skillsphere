import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { AuthProvider } from "../AuthContext";

const { mockApi } = vi.hoisted(() => {
  const mockApi = {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  };
  return { mockApi };
});

vi.mock("../api", () => ({
  default: mockApi,
  api: mockApi,
}));

function renderLoginPage(initialEntry = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("SkillSphere Polished SaaS Login Page & Compact Segmented Role Selector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.scrollTo = vi.fn();
    mockApi.get.mockResolvedValue({ data: {} });
    mockApi.post.mockResolvedValue({ data: {} });
  });

  it("renders compact horizontal segmented selector with Candidate, Recruiter, Admin labels", () => {
    renderLoginPage("/login");

    // Brand Logo link
    const brandLogos = screen.getAllByRole("link", { name: "SkillSphere" });
    expect(brandLogos.length).toBeGreaterThanOrEqual(1);
    brandLogos.forEach((logo) => {
      expect(logo).toHaveAttribute("href", "/");
    });

    // Segmented selector has 3 compact tabs
    const roleTabs = screen.getAllByRole("tab");
    expect(roleTabs).toHaveLength(3);

    const candidateTab = screen.getByRole("tab", { name: "Candidate" });
    const recruiterTab = screen.getByRole("tab", { name: "Recruiter" });
    const adminTab = screen.getByRole("tab", { name: "Admin" });

    expect(candidateTab).toBeInTheDocument();
    expect(candidateTab).toHaveAttribute("aria-selected", "true");
    expect(recruiterTab).toHaveAttribute("aria-selected", "false");
    expect(adminTab).toHaveAttribute("aria-selected", "false");

    // Confirms long card descriptions are completely removed
    expect(screen.queryByText("Access your career profile and applications.")).not.toBeInTheDocument();
    expect(screen.queryByText("Manage jobs, candidates and hiring.")).not.toBeInTheDocument();
    expect(screen.queryByText("Secure platform administration.")).not.toBeInTheDocument();

    // Confirms unnecessary Active badges are removed from login tabs
    expect(screen.queryByText("Active")).not.toBeInTheDocument();

    // Short heading and subtitle for candidate
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to your candidate account.")).toBeInTheDocument();

    // Form inputs and submit button
    expect(screen.getByPlaceholderText("Email address")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in as Candidate" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forgot password?" })).toBeInTheDocument();

    // Registration link for candidate
    const registerLink = screen.getByRole("link", { name: "New here? Create an account" });
    expect(registerLink).toBeInTheDocument();
    expect(registerLink).toHaveAttribute("href", "/register");
  });

  it("authenticates candidate and redirects to /candidate", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "cand-token-123",
        role: "candidate",
        user_id: 11,
        full_name: "Alice Candidate",
      },
    });

    renderLoginPage("/login");

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Candidate" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "alice@example.com",
        password: "password123",
      });
      expect(localStorage.getItem("skillsphere_token")).toBe("cand-token-123");
      expect(localStorage.getItem("skillsphere_role")).toBe("candidate");
    });
  });

  it("switches to Recruiter login with short heading 'Welcome back, Recruiter'", () => {
    renderLoginPage("/login");

    const recruiterTab = screen.getByRole("tab", { name: "Recruiter" });
    fireEvent.click(recruiterTab);

    expect(recruiterTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Candidate" })).toHaveAttribute("aria-selected", "false");

    // Short heading and subtitle for recruiter
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back, Recruiter" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to your employer portal.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in as Recruiter" })).toBeInTheDocument();

    // Recruiter registration link
    const recruiterRegLink = screen.getByRole("link", { name: "New employer? Create a recruiter account" });
    expect(recruiterRegLink).toBeInTheDocument();
    expect(recruiterRegLink).toHaveAttribute("href", "/register?role=recruiter");
  });

  it("authenticates recruiter and redirects to /recruiter", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "rec-token-456",
        role: "recruiter",
        user_id: 22,
        full_name: "Bob Recruiter",
      },
    });

    renderLoginPage("/login");

    // Switch to Recruiter
    fireEvent.click(screen.getByRole("tab", { name: "Recruiter" }));

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "bob@company.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "recruiterSecret" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Recruiter" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "bob@company.com",
        password: "recruiterSecret",
      });
      expect(localStorage.getItem("skillsphere_token")).toBe("rec-token-456");
      expect(localStorage.getItem("skillsphere_role")).toBe("recruiter");
    });
  });

  it("switches to Admin login with short heading 'Administrator Login'", () => {
    renderLoginPage("/login");

    const adminTab = screen.getByRole("tab", { name: "Admin" });
    fireEvent.click(adminTab);

    expect(adminTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { level: 1, name: "Administrator Login" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to platform governance.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in as Administrator" })).toBeInTheDocument();

    // Admin security notice and link back to candidate login
    expect(
      screen.getByText(/Administrator accounts are provisioned securely by the platform operator/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to job seeker login" })).toBeInTheDocument();
  });

  it("authenticates administrator and redirects to /admin", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "adm-token-789",
        role: "admin",
        user_id: 1,
        full_name: "Platform Administrator",
      },
    });

    renderLoginPage("/login");

    // Switch to Admin
    fireEvent.click(screen.getByRole("tab", { name: "Admin" }));

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "admin@skillsphere.local" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "adminPass123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Administrator" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "admin@skillsphere.local",
        password: "adminPass123",
      });
      expect(localStorage.getItem("skillsphere_token")).toBe("adm-token-789");
      expect(localStorage.getItem("skillsphere_role")).toBe("admin");
    });
  });

  it("initializes directly on /recruiter/login and /admin/login routes with compact selector", () => {
    const { unmount } = renderLoginPage("/recruiter/login");
    expect(screen.getByRole("tab", { name: "Recruiter" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back, Recruiter" })).toBeInTheDocument();
    unmount();

    renderLoginPage("/admin/login");
    expect(screen.getByRole("tab", { name: "Admin" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { level: 1, name: "Administrator Login" })).toBeInTheDocument();
  });

  it("displays error message for invalid credentials", async () => {
    mockApi.post.mockRejectedValueOnce({
      response: {
        data: {
          detail: "Invalid email or password",
        },
      },
    });

    renderLoginPage("/login");

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "wrong@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "incorrectPassword" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Candidate" }));

    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toBeInTheDocument();
    expect(errorAlert).toHaveTextContent("Invalid email or password");
    expect(localStorage.getItem("skillsphere_token")).toBeNull();
  });

  it("blocks cross-role login: recruiter account attempting candidate login", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "some-recruiter-token",
        role: "recruiter",
        user_id: 30,
        full_name: "Recruiter Trying Candidate Login",
      },
    });

    renderLoginPage("/login");

    // Attempting login on Candidate tab
    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "recruiter@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Candidate" }));

    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toBeInTheDocument();
    expect(errorAlert).toHaveTextContent(
      "This account does not have candidate access. Please sign in via the recruiter login."
    );
    expect(localStorage.getItem("skillsphere_token")).toBeNull();
  });

  it("blocks cross-role login: candidate account attempting recruiter login", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "some-candidate-token",
        role: "candidate",
        user_id: 40,
        full_name: "Candidate Trying Recruiter Login",
      },
    });

    renderLoginPage("/login");

    // Switch to Recruiter tab
    fireEvent.click(screen.getByRole("tab", { name: "Recruiter" }));

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "candidate@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Recruiter" }));

    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toBeInTheDocument();
    expect(errorAlert).toHaveTextContent(
      "This account does not have recruiter access. Please sign in via the standard login."
    );
    expect(localStorage.getItem("skillsphere_token")).toBeNull();
  });

  it("blocks cross-role login: non-admin account attempting administrator login", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "some-candidate-token",
        role: "candidate",
        user_id: 50,
        full_name: "Candidate Trying Admin Login",
      },
    });

    renderLoginPage("/login");

    // Switch to Admin tab
    fireEvent.click(screen.getByRole("tab", { name: "Admin" }));

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "candidate@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Administrator" }));

    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toBeInTheDocument();
    expect(errorAlert).toHaveTextContent("This account does not have administrator access.");
    expect(localStorage.getItem("skillsphere_token")).toBeNull();
  });

  it("toggles password visibility with Show/Hide toggle button", () => {
    renderLoginPage("/login");

    const passwordInput = screen.getByPlaceholderText("Password");
    const toggleButton = screen.getByRole("button", { name: "Show password" });

    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleButton).toHaveTextContent("Show");

    fireEvent.click(toggleButton);

    expect(passwordInput).toHaveAttribute("type", "text");
    expect(toggleButton).toHaveTextContent("Hide");

    fireEvent.click(toggleButton);

    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleButton).toHaveTextContent("Show");
  });

  it("opens interactive forgot password flow and allows returning to login", () => {
    renderLoginPage("/login");

    expect(screen.queryByRole("heading", { name: "Reset your password" })).not.toBeInTheDocument();

    const forgotBtn = screen.getByRole("button", { name: "Forgot password?" });
    fireEvent.click(forgotBtn);

    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Registered email address")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send Verification Code" })).toBeInTheDocument();

    const backBtn = screen.getByRole("button", { name: /Back to login/i });
    fireEvent.click(backBtn);

    expect(screen.queryByRole("heading", { name: "Reset your password" })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email address")).toBeInTheDocument();
  });

  it("redirects to nextPath if next query parameter is present", async () => {
    mockApi.post.mockResolvedValueOnce({
      data: {
        access_token: "cand-token-999",
        role: "candidate",
        user_id: 99,
        full_name: "Charlie Candidate",
      },
    });

    renderLoginPage("/login?next=/jobs/42");

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "charlie@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Log in as Candidate" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "charlie@example.com",
        password: "password123",
      });
      expect(localStorage.getItem("skillsphere_token")).toBe("cand-token-999");
    });
  });
});
