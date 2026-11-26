import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LandingPage from "./LandingPage";
import App from "../App";
import { AuthProvider } from "../AuthContext";

describe("SkillSphere Modern SaaS LandingPage Component", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("renders the preserved hero section with all required texts, links, and metrics", () => {
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Hero eyebrow, title, and subtitle
    expect(screen.getByText("Careers made clearer")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Discover roles that match your skills." })).toBeInTheDocument();
    expect(
      screen.getByText("Explore opportunities and get transparent resume-to-job skill insights.")
    ).toBeInTheDocument();

    // Mandatory Hero Action buttons in hero-actions
    const heroActions = container.querySelector(".hero-actions");
    const exploreJobsBtn = heroActions.querySelector("a[href='/jobs']");
    expect(exploreJobsBtn).toBeInTheDocument();
    expect(exploreJobsBtn).toHaveTextContent("Explore Jobs");

    const joinBtn = heroActions.querySelector("a[href='/register']");
    expect(joinBtn).toBeInTheDocument();
    expect(joinBtn).toHaveTextContent("Join SkillSphere");

    const forEmployersBtn = heroActions.querySelector("a[href='/recruiter/login']");
    expect(forEmployersBtn).toBeInTheDocument();
    expect(forEmployersBtn).toHaveTextContent("For Employers");

    // Hero card metrics and features
    const heroCard = container.querySelector(".hero-card");
    expect(within(heroCard).getByText("Skill match overview")).toBeInTheDocument();
    expect(within(heroCard).getByText("92%")).toBeInTheDocument();
    expect(within(heroCard).getByText("One profile")).toBeInTheDocument();
    expect(within(heroCard).getByText("Multiple opportunities")).toBeInTheDocument();
    expect(within(heroCard).getByText("Clear matching")).toBeInTheDocument();
    expect(within(heroCard).getByText("Matched and missing skills")).toBeInTheDocument();
  });

  it("renders all 7 scroll sections below the hero with correct IDs", () => {
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(container.querySelector("#how-it-works")).toBeInTheDocument();
    expect(container.querySelector("#job-seekers")).toBeInTheDocument();
    expect(container.querySelector("#employers")).toBeInTheDocument();
    expect(container.querySelector("#smart-matching")).toBeInTheDocument();
    expect(container.querySelector("#assessments-interviews")).toBeInTheDocument();
    expect(container.querySelector("#why-skillsphere")).toBeInTheDocument();
    expect(container.querySelector("#final-cta")).toBeInTheDocument();
  });

  it("renders the 4-step workflow in How SkillSphere Works", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 2, name: "How SkillSphere Works" })).toBeInTheDocument();
    expect(screen.getByText("Create Your Profile")).toBeInTheDocument();
    expect(screen.getByText("Upload or Build Resume")).toBeInTheDocument();
    expect(screen.getByText("Transparent Skill Benchmarking")).toBeInTheDocument();
    expect(screen.getByText("Apply, Assess & Get Hired")).toBeInTheDocument();
  });

  it("renders Job Seekers section with feature cards and functional CTA links", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 2, name: /Designed for Career Clarity/i })).toBeInTheDocument();
    expect(screen.getByText("Unified Candidate Profile")).toBeInTheDocument();
    expect(screen.getByText("AI Resume Studio & Sync")).toBeInTheDocument();
    expect(screen.getByText("Explainable Skill Match Scores")).toBeInTheDocument();
    expect(screen.getByText("Vetted Job Discovery")).toBeInTheDocument();
    expect(screen.getByText("Live Application Journey Tracker")).toBeInTheDocument();

    const exploreAllLink = screen.getByRole("link", { name: "Explore All Opportunities" });
    expect(exploreAllLink).toHaveAttribute("href", "/jobs");

    const createAccountLink = screen.getByRole("link", { name: "Create Free Candidate Account" });
    expect(createAccountLink).toHaveAttribute("href", "/register");
  });

  it("renders Employers section with feature cards and employer portal links", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 2, name: /Accelerate Technical Recruitment/i })).toBeInTheDocument();
    expect(screen.getByText("Structured Job Postings")).toBeInTheDocument();
    expect(screen.getByText("Automated Candidate Ranking")).toBeInTheDocument();
    expect(screen.getByText("Centralized Question Bank & Tests")).toBeInTheDocument();
    expect(screen.getByText("Multi-Round Interview Manager")).toBeInTheDocument();
    expect(screen.getByText("Formal Offer Letters & Onboarding")).toBeInTheDocument();

    const employerPortalLink = screen.getByRole("link", { name: "Sign In to Employer Portal" });
    expect(employerPortalLink).toHaveAttribute("href", "/recruiter/login");

    const registerEmployerLink = screen.getByRole("link", { name: "Register as an Employer" });
    expect(registerEmployerLink).toHaveAttribute("href", "/register?role=recruiter");
  });

  it("supports interactive role switching in Smart Skill Matching illustrative sample UI", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Initial default role is Full-Stack
    expect(screen.getByText("Senior Full-Stack Engineer")).toBeInTheDocument();
    expect(screen.getByText("88%")).toBeInTheDocument();
    expect(screen.getByText("High Compatibility")).toBeInTheDocument();
    expect(screen.getByText("React.js")).toBeInTheDocument();
    expect(screen.getByText("Python / FastAPI")).toBeInTheDocument();
    expect(screen.getByText("Kubernetes Orchestration")).toBeInTheDocument();

    // Switch to Frontend role
    const frontendTab = screen.getByRole("button", { name: "Frontend" });
    fireEvent.click(frontendTab);

    expect(screen.getByText("Lead Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("94%")).toBeInTheDocument();
    expect(screen.getByText("Exceptional Match")).toBeInTheDocument();
    expect(screen.getByText("React.js & Next.js")).toBeInTheDocument();

    // Switch to Backend role
    const backendTab = screen.getByRole("button", { name: "Backend" });
    fireEvent.click(backendTab);

    expect(screen.getByText("Backend Systems Architect")).toBeInTheDocument();
    expect(screen.getAllByText("85%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Strong Alignment")).toBeInTheDocument();
    expect(screen.getByText("Distributed Systems & Microservices")).toBeInTheDocument();
  });

  it("renders Assessments & Interviews pillars and Why SkillSphere pillars", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Verified Question Bank Assessments")).toBeInTheDocument();
    expect(screen.getByText("Integrity & Focus Proctoring")).toBeInTheDocument();
    expect(screen.getByText("Structured Multi-Round Interviews")).toBeInTheDocument();

    expect(screen.getByText("100% Transparent Hiring")).toBeInTheDocument();
    expect(screen.getByText("70%+ Time-to-Hire Reduction")).toBeInTheDocument();
    expect(screen.getByText("Skill-First Meritocracy")).toBeInTheDocument();
    expect(screen.getByText("Unified End-to-End Lifecycle")).toBeInTheDocument();
  });

  it("renders the Final CTA section with all 3 working action buttons", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const exploreRolesLink = screen.getByRole("link", { name: "Explore Open Roles" });
    expect(exploreRolesLink).toHaveAttribute("href", "/jobs");

    const joinCandidateLink = screen.getByRole("link", { name: "Join as Candidate" });
    expect(joinCandidateLink).toHaveAttribute("href", "/register");

    const forRecruitersLink = screen.getByRole("link", { name: "For Employers & Recruiters" });
    expect(forRecruitersLink).toHaveAttribute("href", "/recruiter/login");
  });

  it("renders the professional footer with navigation columns and system status badge", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Platform Operational • Live Cloud Ready")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "For Job Seekers" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "For Employers" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Platform & Resources" })).toBeInTheDocument();
  });

  it("shows Back to Top button on scroll and scrolls to top on click", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Initially back to top is not visible
    expect(screen.queryByRole("button", { name: "Back to top" })).not.toBeInTheDocument();

    // Simulate scroll past 300px
    window.scrollY = 450;
    fireEvent.scroll(window);

    const backToTopBtn = screen.getByRole("button", { name: "Back to top" });
    expect(backToTopBtn).toBeInTheDocument();

    fireEvent.click(backToTopBtn);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("smooth scrolls to sections when clicking quick nav links", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const howItWorksNav = screen.getAllByRole("link", { name: "How It Works" })[0];
    fireEvent.click(howItWorksNav);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
});
