import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../api";
import ResumeStudio from "./ResumeStudio";

vi.mock("../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    defaults: { baseURL: "" },
  },
}));

describe("ResumeStudio Component - Full Create, Edit, and Lifecycle Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("1 & 2. renders empty state and clicking Create Resume from Scratch immediately opens editor with fields", async () => {
    api.get.mockImplementation((url) => {
      if (url.includes("/templates")) {
        return Promise.resolve({
          data: [
            { id: "modern", name: "Modern Minimal", accent_color: "#4f46e5", description: "Modern" },
            { id: "technical", name: "Tech Specialist", accent_color: "#0d9488", description: "Tech" },
          ],
        });
      }
      if (url.includes("/documents")) {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    });

    render(<ResumeStudio />);

    // Empty state should be visible
    expect(await screen.findByText("No Resumes Created in Studio Yet")).toBeInTheDocument();

    const createBtn = screen.getByTestId("create-first-resume-btn");
    expect(createBtn).toBeInTheDocument();

    // Click button to open editor immediately
    fireEvent.click(createBtn);

    // Editor should open immediately with form fields visible
    expect(screen.getByTestId("resume-studio-editor")).toBeInTheDocument();
    expect(screen.getByTestId("resume-title-input")).toBeInTheDocument();
    expect(screen.getByTestId("input-full-name")).toBeInTheDocument();
    expect(screen.getByTestId("input-email")).toBeInTheDocument();
    expect(screen.getByTestId("input-summary")).toBeInTheDocument();
    expect(screen.getByTestId("input-skills")).toBeInTheDocument();
  });

  it("3. allows user to enter personal information, summary, and skills", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    const createBtn = await screen.findByTestId("create-resume-from-scratch-btn");
    fireEvent.click(createBtn);

    const nameInput = screen.getByTestId("input-full-name");
    const emailInput = screen.getByTestId("input-email");
    const summaryInput = screen.getByTestId("input-summary");
    const skillsInput = screen.getByTestId("input-skills");

    fireEvent.change(nameInput, { target: { value: "Alex Morgan" } });
    fireEvent.change(emailInput, { target: { value: "alex@example.com" } });
    fireEvent.change(summaryInput, { target: { value: "Experienced Staff Software Engineer." } });
    fireEvent.change(skillsInput, { target: { value: "React, Node.js, Python, PostgreSQL" } });

    expect(nameInput.value).toBe("Alex Morgan");
    expect(emailInput.value).toBe("alex@example.com");
    expect(summaryInput.value).toBe("Experienced Staff Software Engineer.");
    expect(skillsInput.value).toBe("React, Node.js, Python, PostgreSQL");
  });

  it("4. supports adding and removing repeatable experience entries", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));

    // Default draft has 1 initial experience row
    expect(screen.getByTestId("experience-row-0")).toBeInTheDocument();

    // Click Add Experience
    const addExpBtn = screen.getByTestId("add-experience-btn");
    fireEvent.click(addExpBtn);

    expect(screen.getByTestId("experience-row-1")).toBeInTheDocument();

    // Edit second row
    const title1 = screen.getByTestId("exp-title-1");
    fireEvent.change(title1, { target: { value: "Senior Backend Developer" } });
    expect(title1.value).toBe("Senior Backend Developer");

    // Remove first row
    const removeBtn0 = screen.getByTestId("remove-experience-btn-0");
    fireEvent.click(removeBtn0);

    // Now only 1 row remains and its title is the one we set
    expect(screen.queryByTestId("experience-row-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("exp-title-0").value).toBe("Senior Backend Developer");
  });

  it("5. supports adding and removing repeatable education entries", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));

    expect(screen.getByTestId("education-row-0")).toBeInTheDocument();

    const addEduBtn = screen.getByTestId("add-education-btn");
    fireEvent.click(addEduBtn);

    expect(screen.getByTestId("education-row-1")).toBeInTheDocument();

    const inst1 = screen.getByTestId("edu-institution-1");
    fireEvent.change(inst1, { target: { value: "MIT" } });
    expect(inst1.value).toBe("MIT");

    const removeBtn0 = screen.getByTestId("remove-education-btn-0");
    fireEvent.click(removeBtn0);

    expect(screen.queryByTestId("education-row-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("edu-institution-0").value).toBe("MIT");
  });

  it("6. supports adding and removing repeatable project entries", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));

    expect(screen.getByTestId("project-row-0")).toBeInTheDocument();

    const addProjBtn = screen.getByTestId("add-project-btn");
    fireEvent.click(addProjBtn);

    expect(screen.getByTestId("project-row-1")).toBeInTheDocument();

    const name1 = screen.getByTestId("proj-name-1");
    fireEvent.change(name1, { target: { value: "Distributed Event Bus" } });
    expect(name1.value).toBe("Distributed Event Bus");

    const removeBtn0 = screen.getByTestId("remove-project-btn-0");
    fireEvent.click(removeBtn0);

    expect(screen.queryByTestId("project-row-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("proj-name-0").value).toBe("Distributed Event Bus");
  });

  it("7. cancel closes editor without saving", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));
    expect(screen.getByTestId("resume-studio-editor")).toBeInTheDocument();

    const cancelBtn = screen.getByTestId("cancel-resume-btn");
    fireEvent.click(cancelBtn);

    // Should return to library view
    expect(screen.queryByTestId("resume-studio-editor")).not.toBeInTheDocument();
    expect(screen.getByTestId("resume-studio-panel")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("8 & 9. save persists resume to backend, shows toast, and adds to listing", async () => {
    let storedDocs = [];
    api.get.mockImplementation((url) => {
      if (url.includes("/documents")) return Promise.resolve({ data: storedDocs });
      if (url.includes("/templates")) return Promise.resolve({ data: [{ id: "modern", name: "Modern Minimal" }] });
      return Promise.resolve({ data: [] });
    });

    api.post.mockImplementation((url, payload) => {
      if (url.includes("/documents")) {
        const newDoc = {
          id: 42,
          title: payload.title,
          selected_template: payload.selected_template,
          content: payload.content,
          current_version: 1,
          updated_at: new Date().toISOString(),
        };
        storedDocs = [newDoc];
        return Promise.resolve({ data: newDoc });
      }
      return Promise.resolve({ data: {} });
    });

    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));

    // Fill in title and details
    fireEvent.change(screen.getByTestId("resume-title-input"), { target: { value: "Lead Systems Architect CV" } });
    fireEvent.change(screen.getByTestId("input-full-name"), { target: { value: "Jordan Reed" } });
    fireEvent.change(screen.getByTestId("input-email"), { target: { value: "jordan@example.com" } });

    // Save
    const saveBtn = screen.getByTestId("save-resume-btn");
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/api/resume-studio/documents", expect.objectContaining({
        title: "Lead Systems Architect CV",
        selected_template: "modern",
        content: expect.objectContaining({
          personal_info: expect.objectContaining({
            full_name: "Jordan Reed",
            email: "jordan@example.com",
          }),
        }),
      }));
    });

    // Success banner is visible
    expect(await screen.findByText(/Resume created and saved successfully!/i)).toBeInTheDocument();

    // Close editor back to library
    fireEvent.click(screen.getByTestId("back-to-documents-btn"));

    // Newly saved resume appears in listing
    expect(await screen.findByText("Lead Systems Architect CV")).toBeInTheDocument();
  });

  it("10. saved resume can be reopened and edited", async () => {
    const savedDoc = {
      id: 55,
      title: "Cloud Infrastructure Specialist",
      selected_template: "modern",
      current_version: 2,
      updated_at: "2026-11-22T10:00:00Z",
      content: {
        personal_info: {
          full_name: "Taylor Swift",
          email: "taylor@cloud.dev",
        },
        summary: "Expert in Kubernetes and Terraform.",
        skills: ["Kubernetes", "AWS", "Terraform"],
        experience: [{ title: "DevOps Lead", company: "SkyNet", start_date: "2020", end_date: "Present", description: "Built pipelines." }],
        education: [{ institution: "Stanford", degree: "BS CS", year: "2019", details: "" }],
        projects: [{ name: "K8s Autoscaler", description: "Custom HPA", technologies: ["Go"] }],
      },
    };

    api.get.mockImplementation((url) => {
      if (url.includes("/documents/55")) return Promise.resolve({ data: savedDoc });
      if (url.includes("/documents")) return Promise.resolve({ data: [savedDoc] });
      return Promise.resolve({ data: [] });
    });

    api.put.mockResolvedValue({ data: { ...savedDoc, title: "Cloud Infrastructure Specialist - Updated" } });

    render(<ResumeStudio />);

    // Document is in the listing
    expect(await screen.findByText("Cloud Infrastructure Specialist")).toBeInTheDocument();

    // Click Open Studio Editor
    const openBtn = screen.getByTestId("open-doc-btn-55");
    fireEvent.click(openBtn);

    // Editor should open with existing data populated
    expect(await screen.findByTestId("resume-studio-editor")).toBeInTheDocument();
    expect(screen.getByTestId("input-full-name").value).toBe("Taylor Swift");
    expect(screen.getByTestId("input-email").value).toBe("taylor@cloud.dev");
    expect(screen.getByTestId("input-summary").value).toBe("Expert in Kubernetes and Terraform.");

    // Update title and save
    fireEvent.change(screen.getByTestId("resume-title-input"), { target: { value: "Cloud Infrastructure Specialist - Updated" } });
    fireEvent.click(screen.getByTestId("save-resume-btn"));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith("/api/resume-studio/documents/55", expect.objectContaining({
        title: "Cloud Infrastructure Specialist - Updated",
      }));
    });

    expect(await screen.findByText(/Resume updated successfully!/i)).toBeInTheDocument();
  });

  it("11 & 12. preview resume tab renders formatted layout and allows template selection", async () => {
    api.get.mockResolvedValue({ data: [] });
    render(<ResumeStudio />);

    fireEvent.click(await screen.findByTestId("create-resume-from-scratch-btn"));

    fireEvent.change(screen.getByTestId("input-full-name"), { target: { value: "Morgan Freeman" } });
    fireEvent.change(screen.getByTestId("input-summary"), { target: { value: "Distinctive narrative voice and engineering acumen." } });

    // Switch to Preview Tab
    fireEvent.click(screen.getByTestId("tab-preview-btn"));

    expect(screen.getByTestId("studio-preview-container")).toBeInTheDocument();
    expect(screen.getByTestId("resume-preview-sheet")).toBeInTheDocument();
    expect(screen.getByText("Morgan Freeman")).toBeInTheDocument();
    expect(screen.getByText("Distinctive narrative voice and engineering acumen.")).toBeInTheDocument();

    // Switch to Template Tab
    fireEvent.click(screen.getByTestId("tab-template-btn"));
    expect(screen.getByTestId("studio-template-panel")).toBeInTheDocument();

    // Select Technical template
    const techCard = screen.getByTestId("template-card-technical");
    fireEvent.click(techCard);
    expect(techCard).toHaveClass("selected");
  });

  it("13. exports PDF using centralized authenticated API client and triggers download", async () => {
    const savedDoc = {
      id: 55,
      title: "Cloud Infrastructure Specialist",
      selected_template: "modern",
      content: { personal_info: { full_name: "Taylor Swift" } },
    };

    api.get.mockImplementation((url, config) => {
      if (url.includes("/documents/55/export-pdf")) {
        return Promise.resolve({
          data: new Blob(["%PDF-1.4 test binary data"], { type: "application/pdf" }),
        });
      }
      if (url.includes("/documents/55")) return Promise.resolve({ data: savedDoc });
      if (url.includes("/documents")) return Promise.resolve({ data: [savedDoc] });
      return Promise.resolve({ data: [] });
    });

    // Mock window.URL methods
    const createObjectURLMock = vi.fn().mockReturnValue("blob:http://localhost/test-uuid");
    const revokeObjectURLMock = vi.fn();
    window.URL.createObjectURL = createObjectURLMock;
    window.URL.revokeObjectURL = revokeObjectURLMock;

    render(<ResumeStudio />);

    const openBtn = await screen.findByTestId("open-doc-btn-55");
    fireEvent.click(openBtn);

    expect(await screen.findByTestId("resume-studio-editor")).toBeInTheDocument();

    const exportBtn = screen.getByTestId("export-pdf-btn");
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/api/resume-studio/documents/55/export-pdf", {
        responseType: "blob",
      });
      expect(createObjectURLMock).toHaveBeenCalled();
    });

    expect(await screen.findByText(/Resume PDF exported successfully!/i)).toBeInTheDocument();
  });

  it("14. handles export PDF error properly and displays a readable message", async () => {
    const savedDoc = {
      id: 55,
      title: "Cloud Infrastructure Specialist",
      selected_template: "modern",
      content: { personal_info: { full_name: "Taylor Swift" } },
    };

    api.get.mockImplementation((url) => {
      if (url.includes("/documents/55/export-pdf")) {
        return Promise.reject({
          response: {
            data: { detail: "Authentication required" },
          },
        });
      }
      if (url.includes("/documents/55")) return Promise.resolve({ data: savedDoc });
      if (url.includes("/documents")) return Promise.resolve({ data: [savedDoc] });
      return Promise.resolve({ data: [] });
    });

    render(<ResumeStudio />);

    const openBtn = await screen.findByTestId("open-doc-btn-55");
    fireEvent.click(openBtn);

    expect(await screen.findByTestId("resume-studio-editor")).toBeInTheDocument();

    const exportBtn = screen.getByTestId("export-pdf-btn");
    fireEvent.click(exportBtn);

    expect(await screen.findByText("Authentication required")).toBeInTheDocument();
  });
});
