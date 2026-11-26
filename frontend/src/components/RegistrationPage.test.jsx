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

function renderRegistrationPage(initialEntry = "/register") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("SkillSphere Redesigned SaaS Registration Page & Role Selector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.scrollTo = vi.fn();
    mockApi.get.mockResolvedValue({ data: {} });
    mockApi.post.mockResolvedValue({ data: {} });
  });

  it("renders modern 3-option role selector with Candidate selected by default", () => {
    renderRegistrationPage("/register");

    // SkillSphere Brand and Logo Links in Navbar and Auth Shell both link to /
    const brandLogos = screen.getAllByRole("link", { name: "SkillSphere" });
    expect(brandLogos.length).toBeGreaterThanOrEqual(1);
    brandLogos.forEach((logo) => {
      expect(logo).toHaveAttribute("href", "/");
    });

    // Role selector tabs
    const roleTabs = screen.getAllByRole("tab");
    expect(roleTabs).toHaveLength(3);

    const candidateTab = screen.getByRole("tab", { name: /Candidate \/ Job Seeker/i });
    const recruiterTab = screen.getByRole("tab", { name: /Recruiter \/ Employer/i });
    const adminTab = screen.getByRole("tab", { name: /Administrator/i });

    expect(candidateTab).toBeInTheDocument();
    expect(candidateTab).toHaveAttribute("aria-selected", "true");
    expect(recruiterTab).toHaveAttribute("aria-selected", "false");
    expect(adminTab).toHaveAttribute("aria-selected", "false");

    // Badges
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Restricted")).toBeInTheDocument();

    // Default form title and subtitle
    expect(screen.getByRole("heading", { level: 1, name: "Join SkillSphere" })).toBeInTheDocument();
    expect(screen.getByText("Create your career profile and discover roles tailored to your strengths.")).toBeInTheDocument();

    // Default inputs for candidate
    expect(screen.getByPlaceholderText("Full name")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email address")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Account" })).toBeInTheDocument();

    // Login link
    const loginLink = screen.getByRole("link", { name: "Already have an account? Log in" });
    expect(loginLink).toBeInTheDocument();
    expect(loginLink).toHaveAttribute("href", "/login");
  });

  it("switches to Recruiter registration when Recruiter card is clicked", () => {
    renderRegistrationPage("/register");

    const recruiterTab = screen.getByRole("tab", { name: /Recruiter \/ Employer/i });
    fireEvent.click(recruiterTab);

    expect(recruiterTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Candidate \/ Job Seeker/i })).toHaveAttribute("aria-selected", "false");

    // Title and submit button update to employer wording
    expect(screen.getByRole("heading", { level: 1, name: "Create Employer Account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Employer Account" })).toBeInTheDocument();

    // Recruiter-specific helper message
    expect(
      screen.getByText("Recruiters can create and post jobs once their company profile is registered.")
    ).toBeInTheDocument();

    // Form inputs remain available
    expect(screen.getByPlaceholderText("Full name")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email address")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
  });

  it("initializes directly in Recruiter mode when visiting /register?role=recruiter", () => {
    renderRegistrationPage("/register?role=recruiter");

    const recruiterTab = screen.getByRole("tab", { name: /Recruiter \/ Employer/i });
    expect(recruiterTab).toHaveAttribute("aria-selected", "true");

    expect(screen.getByRole("heading", { level: 1, name: "Create Employer Account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Employer Account" })).toBeInTheDocument();
    expect(
      screen.getByText("Recruiters can create and post jobs once their company profile is registered.")
    ).toBeInTheDocument();
  });

  it("displays professional restricted-access panel when Administrator card is selected", () => {
    renderRegistrationPage("/register");

    const adminTab = screen.getByRole("tab", { name: /Administrator/i });
    fireEvent.click(adminTab);

    expect(adminTab).toHaveAttribute("aria-selected", "true");

    // Restricted panel headings and explanation
    expect(screen.getByText("Administrator access is restricted.")).toBeInTheDocument();
    expect(
      screen.getByText("Admin accounts are provisioned securely by the platform operator.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Public registration for administrator accounts is disabled to safeguard system integrity/i)
    ).toBeInTheDocument();

    // Direct link to Administrator login
    const adminLoginBtn = screen.getByRole("link", { name: /Proceed to Administrator Login/i });
    expect(adminLoginBtn).toBeInTheDocument();
    expect(adminLoginBtn).toHaveAttribute("href", "/admin/login");

    // Public registration inputs and submit button are completely hidden/absent
    expect(screen.queryByPlaceholderText("Full name")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Email address")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Password")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Employer Account" })).not.toBeInTheDocument();
  });

  it("allows switching back to Candidate or Recruiter from the Administrator restricted panel", () => {
    renderRegistrationPage("/register");

    // Switch to Admin
    fireEvent.click(screen.getByRole("tab", { name: /Administrator/i }));
    expect(screen.getByText("Administrator access is restricted.")).toBeInTheDocument();

    // Click Candidate quick link inside restricted panel
    const candidateQuickBtn = screen.getByRole("button", { name: "Candidate / Job Seeker" });
    fireEvent.click(candidateQuickBtn);

    // Form is restored to candidate
    expect(screen.queryByText("Administrator access is restricted.")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Join SkillSphere" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Full name")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Account" })).toBeInTheDocument();

    // Switch back to Admin then click Recruiter quick link
    fireEvent.click(screen.getByRole("tab", { name: /Administrator/i }));
    const recruiterQuickBtn = screen.getByRole("button", { name: "Recruiter / Employer" });
    fireEvent.click(recruiterQuickBtn);

    // Form is restored to recruiter
    expect(screen.queryByText("Administrator access is restricted.")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Create Employer Account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Employer Account" })).toBeInTheDocument();
  });

  it("submits candidate registration and signs in user", async () => {
    mockApi.post.mockImplementation((endpoint) => {
      if (endpoint === "/api/auth/register") {
        return Promise.resolve({ data: { message: "Account created" } });
      }
      if (endpoint === "/api/auth/login") {
        return Promise.resolve({
          data: {
            access_token: "fake-candidate-token",
            role: "candidate",
            user_id: 101,
            full_name: "Jane Candidate",
          },
        });
      }
      return Promise.reject(new Error("Unknown route"));
    });

    renderRegistrationPage("/register");

    fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Jane Candidate" } });
    fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "jane@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "password123" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/register", {
        full_name: "Jane Candidate",
        email: "jane@example.com",
        password: "password123",
        role: "candidate",
      });
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "jane@example.com",
        password: "password123",
      });
    });
  });

  it("submits recruiter registration with recruiter role", async () => {
    mockApi.post.mockImplementation((endpoint) => {
      if (endpoint === "/api/auth/register") {
        return Promise.resolve({ data: { message: "Employer account created" } });
      }
      if (endpoint === "/api/auth/login") {
        return Promise.resolve({
          data: {
            access_token: "fake-recruiter-token",
            role: "recruiter",
            user_id: 202,
            full_name: "Robert Recruiter",
          },
        });
      }
      return Promise.reject(new Error("Unknown route"));
    });

    renderRegistrationPage("/register");

    // Switch to recruiter
    fireEvent.click(screen.getByRole("tab", { name: /Recruiter \/ Employer/i }));

    fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Robert Recruiter" } });
    fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "recruiter@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "recruiterSecret123" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Employer Account" }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/register", {
        full_name: "Robert Recruiter",
        email: "recruiter@example.com",
        password: "recruiterSecret123",
        role: "recruiter",
      });
      expect(mockApi.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "recruiter@example.com",
        password: "recruiterSecret123",
      });
    });
  });

  it("toggles password visibility with the Show/Hide button", () => {
    renderRegistrationPage("/register");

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

  it("displays error message if registration fails", async () => {
    mockApi.post.mockRejectedValueOnce({
      response: {
        data: {
          detail: "An account with this email address already exists.",
        },
      },
    });

    renderRegistrationPage("/register");

    fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Duplicate User" } });
    fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "existing@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "password123" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toBeInTheDocument();
    expect(errorAlert).toHaveTextContent("An account with this email address already exists.");
  });

  it("strictly excludes Administrator from the public role select options", () => {
    renderRegistrationPage("/register");

    expect(screen.getByRole("option", { name: "Job Seeker" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Recruiter" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /admin/i })).not.toBeInTheDocument();
  });
});
