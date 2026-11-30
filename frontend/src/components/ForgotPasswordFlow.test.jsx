import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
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
  getApiBaseUrl: () => "http://127.0.0.1:8001",
  PRODUCTION_API_URL: "https://skillsphere-3beg.onrender.com",
  LOCAL_API_URL: "http://127.0.0.1:8001",
}));

describe("SkillSphere Complete Forgot Password & Email OTP Reset Flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.scrollTo = vi.fn();
    mockApi.get.mockImplementation((url) => {
      if (url && url.includes("/api/jobs")) {
        return Promise.resolve({ data: { items: [], total: 0, page: 1, pages: 0 } });
      }
      return Promise.resolve({ data: {} });
    });
  });

  const renderAuthPage = (initialRoute = "/login") => {
    return render(
      <MemoryRouter initialEntries={[initialRoute]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    );
  };

  it("completes full end-to-end password reset flow successfully", async () => {
    renderAuthPage("/login");

    // 1. Initial login view - click "Forgot password?"
    const forgotBtn = screen.getByRole("button", { name: "Forgot password?" });
    fireEvent.click(forgotBtn);

    // 2. Step 1: Email entry
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    const emailInput = screen.getByPlaceholderText("Registered email address");
    fireEvent.change(emailInput, { target: { value: "testcandidate@skillsphere.com" } });

    mockApi.post.mockResolvedValueOnce({
      data: {
        message: "If this email is registered, a password reset code has been sent.",
        email: "testcandidate@skillsphere.com",
        cooldown_seconds: 30,
        expire_minutes: 10,
      },
    });

    const sendCodeBtn = screen.getByRole("button", { name: "Send Verification Code" });
    fireEvent.click(sendCodeBtn);

    // 3. Step 2: OTP verification
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Enter verification code" })).toBeInTheDocument();
    });
    expect(mockApi.post).toHaveBeenCalledWith("/api/auth/forgot-password/request-otp", {
      email: "testcandidate@skillsphere.com",
    });

    const otpInput = screen.getByPlaceholderText("000000");
    fireEvent.change(otpInput, { target: { value: "654321" } });

    mockApi.post.mockResolvedValueOnce({
      data: {
        message: "Verification code confirmed successfully.",
        reset_token: "jwt-signed-mock-reset-token-abc",
        email: "testcandidate@skillsphere.com",
      },
    });

    const verifyBtn = screen.getByRole("button", { name: "Verify Code" });
    fireEvent.click(verifyBtn);

    // 4. Step 3: New Password entry
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Set new password" })).toBeInTheDocument();
    });
    expect(mockApi.post).toHaveBeenCalledWith("/api/auth/forgot-password/verify-otp", {
      email: "testcandidate@skillsphere.com",
      otp: "654321",
    });

    const newPwInput = screen.getByPlaceholderText("New password (min. 8 characters)");
    const confirmPwInput = screen.getByPlaceholderText("Confirm new password");

    fireEvent.change(newPwInput, { target: { value: "UpdatedPassword123!" } });
    fireEvent.change(confirmPwInput, { target: { value: "UpdatedPassword123!" } });

    mockApi.post.mockResolvedValueOnce({
      data: {
        message: "Password has been reset successfully. Please log in with your new password.",
        email: "testcandidate@skillsphere.com",
      },
    });

    const resetSubmitBtn = screen.getByRole("button", { name: "Reset Password" });
    fireEvent.click(resetSubmitBtn);

    // 5. Verification: Returned to login view with success banner and email prefilled
    await waitFor(() => {
      expect(screen.getByText(/Password.*reset.*successfully/i)).toBeInTheDocument();
    });
    expect(mockApi.post).toHaveBeenCalledWith("/api/auth/forgot-password/reset-password", {
      email: "testcandidate@skillsphere.com",
      reset_token: "jwt-signed-mock-reset-token-abc",
      new_password: "UpdatedPassword123!",
    });
    expect(screen.getByPlaceholderText("Email address")).toHaveValue("testcandidate@skillsphere.com");
  });

  it("handles invalid email or network error in step 1", async () => {
    renderAuthPage("/login");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    const emailInput = screen.getByPlaceholderText("Registered email address");
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });

    mockApi.post.mockRejectedValueOnce({
      response: {
        status: 429,
        data: { detail: "Too many attempts. Please try again later." },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Send Verification Code" }));

    await waitFor(() => {
      expect(screen.getByText(/Too many attempts/i)).toBeInTheDocument();
    });
    // Remains on step 1
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
  });

  it("validates 6-digit OTP and displays error on incorrect code in step 2", async () => {
    renderAuthPage("/login");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    fireEvent.change(screen.getByPlaceholderText("Registered email address"), {
      target: { value: "user@example.com" },
    });

    mockApi.post.mockResolvedValueOnce({
      data: { message: "Code sent", cooldown_seconds: 30 },
    });

    fireEvent.click(screen.getByRole("button", { name: "Send Verification Code" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Enter verification code" })).toBeInTheDocument();
    });

    // Enter wrong OTP
    const otpInput = screen.getByPlaceholderText("000000");
    fireEvent.change(otpInput, { target: { value: "111111" } });

    mockApi.post.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { detail: "Incorrect verification code. 4 attempt(s) remaining." },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Verify Code" }));

    await waitFor(() => {
      expect(screen.getByText(/Incorrect verification code. 4 attempt\(s\) remaining/i)).toBeInTheDocument();
    });
  });

  it("enforces client password validation in step 3 (length and match)", async () => {
    renderAuthPage("/login");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    fireEvent.change(screen.getByPlaceholderText("Registered email address"), {
      target: { value: "user@example.com" },
    });

    mockApi.post.mockResolvedValueOnce({
      data: { message: "Code sent", cooldown_seconds: 30 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Verification Code" }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText("000000")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("000000"), { target: { value: "123456" } });
    mockApi.post.mockResolvedValueOnce({
      data: { reset_token: "mock-token" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify Code" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Set new password" })).toBeInTheDocument();
    });

    const newPwInput = screen.getByPlaceholderText("New password (min. 8 characters)");
    const confirmPwInput = screen.getByPlaceholderText("Confirm new password");

    // Mismatched passwords
    fireEvent.change(newPwInput, { target: { value: "ValidPassword123!" } });
    fireEvent.change(confirmPwInput, { target: { value: "DifferentPassword456!" } });

    // Submit button should be disabled when passwords mismatch
    const resetBtn = screen.getByRole("button", { name: "Reset Password" });
    expect(resetBtn).toBeDisabled();
  });

  it("allows changing email from step 2 back to step 1", async () => {
    renderAuthPage("/login");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    fireEvent.change(screen.getByPlaceholderText("Registered email address"), {
      target: { value: "wrong@example.com" },
    });
    mockApi.post.mockResolvedValueOnce({
      data: { message: "Code sent", cooldown_seconds: 30 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Verification Code" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Enter verification code" })).toBeInTheDocument();
    });

    const changeEmailBtn = screen.getByRole("button", { name: "Change email" });
    fireEvent.click(changeEmailBtn);

    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
  });

  it("cancels forgot password flow and restores login view when Back to login is clicked", async () => {
    renderAuthPage("/login");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();

    const backBtn = screen.getByRole("button", { name: /Back to login/i });
    fireEvent.click(backBtn);

    expect(screen.queryByRole("heading", { name: "Reset your password" })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
  });
});
