import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../api";
import CandidateResumeSync, { studioValues, uploadValues } from "./CandidateResumeSync";

vi.mock("../api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

describe("Candidate resume profile sync", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
  });

  it("maps explicit Resume Studio and uploaded parser fields without inventing values", () => {
    expect(studioValues({
      personal_info: { full_name: "Riya", email: "riya@example.com" },
      skills: ["Python"], languages: [], experience: [],
    })).toMatchObject({ full_name: "Riya", contact_email: "riya@example.com", skills: "Python", experience: "" });
    expect(uploadValues({ full_name: "Riya", location: "Pune", skills: ["Python"], languages: ["Hindi"] }))
      .toMatchObject({ full_name: "Riya", location: "Pune", skills: "Python", languages: "Hindi" });
  });

  it("shows an editable before and after preview and saves only individually approved fields", async () => {
    api.get.mockResolvedValueOnce({ data: { full_name: "Riya Sharma", skills: ["JavaScript"], contact_email: "old@example.com" } })
      .mockResolvedValueOnce({ data: { full_name: "Riya S.", skills: ["Python", "JavaScript"] } });
    api.post.mockResolvedValueOnce({ data: { already_synced: false } });
    const onSynced = vi.fn();
    render(<CandidateResumeSync
      sourceType="studio" sourceId={7}
      extractedValues={{ full_name: "Riya Sharma", skills: ["Python"] }}
      onSynced={onSynced}
    />);

    fireEvent.click(screen.getByRole("button", { name: /sync resume to my profile/i }));
    const currentLabels = await screen.findAllByText("Current:");
    expect(currentLabels[0].parentElement).toHaveTextContent("Riya Sharma");
    const nameInput = screen.getAllByLabelText(/From resume:/i)[0];
    expect(nameInput).toHaveValue("Riya Sharma");
    fireEvent.change(nameInput, { target: { value: "Riya S." } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Approve Full name update" }));
    fireEvent.click(screen.getByRole("button", { name: /confirm approved changes/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/resume-studio/profile-sync", {
      source_type: "studio", source_id: 7, approved_fields: ["full_name"],
      values: { full_name: "Riya S.", skills: ["Python"] },
    }));
    await waitFor(() => expect(onSynced).toHaveBeenCalledWith({ full_name: "Riya S.", skills: ["Python", "JavaScript"] }));
  });

  it("requires an explicit field approval before calling the sync API", async () => {
    api.get.mockResolvedValueOnce({ data: { full_name: "Current Name" } });
    const feedback = vi.fn();
    render(<CandidateResumeSync sourceType="upload" sourceId={12} extractedValues={{ full_name: "Resume Name" }} onFeedback={feedback} />);
    fireEvent.click(screen.getByRole("button", { name: /sync resume to my profile/i }));
    fireEvent.click(await screen.findByRole("button", { name: /confirm approved changes/i }));
    expect(api.post).not.toHaveBeenCalled();
    expect(feedback).toHaveBeenCalledWith("Select at least one profile change to approve.", true);
  });

  it("reports an API failure without showing a success message", async () => {
    api.get.mockResolvedValueOnce({ data: { full_name: "Current Name" } });
    api.post.mockRejectedValueOnce({ response: { data: { detail: "Profile sync unavailable" } } });
    const feedback = vi.fn();
    render(<CandidateResumeSync sourceType="upload" sourceId={12} extractedValues={{ full_name: "Resume Name" }} onFeedback={feedback} />);
    fireEvent.click(screen.getByRole("button", { name: /sync resume to my profile/i }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Approve Full name update" }));
    fireEvent.click(screen.getByRole("button", { name: /confirm approved changes/i }));
    await waitFor(() => expect(feedback).toHaveBeenCalledWith("Profile sync unavailable", true));
    expect(feedback).not.toHaveBeenCalledWith(expect.stringMatching(/synced to your profile/i));
  });

  it("opens preview and populates values when skills and languages are comma-separated strings without crashing", async () => {
    api.get.mockResolvedValueOnce({
      data: {
        full_name: "Jane Doe",
        contact_email: "jane@example.com",
        skills: ["Django"],
        languages: ["English"],
      },
    }).mockResolvedValueOnce({
      data: {
        full_name: "Jane Doe",
        contact_email: "jane@example.com",
        skills: ["Python", "FastAPI"],
        languages: ["English", "French"],
      },
    });
    api.post.mockResolvedValueOnce({ data: { already_synced: false } });
    const onSynced = vi.fn();

    render(
      <CandidateResumeSync
        sourceType="studio"
        sourceId={42}
        extractedValues={{
          full_name: "Jane Doe",
          skills: "Python, FastAPI",
          languages: "English, French",
        }}
        onSynced={onSynced}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /sync resume to my profile/i }));
    // Preview should open without throwing TypeError on value.join
    expect(await screen.findByRole("heading", { name: /review profile changes/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Python, FastAPI")).toBeInTheDocument();
    expect(screen.getByDisplayValue("English, French")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Approve Technical skills update" }));
    fireEvent.click(screen.getByRole("button", { name: /confirm approved changes/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/resume-studio/profile-sync", {
      source_type: "studio",
      source_id: 42,
      approved_fields: ["skills"],
      values: {
        full_name: "Jane Doe",
        skills: "Python, FastAPI",
        languages: "English, French",
      },
    }));
    await waitFor(() => expect(onSynced).toHaveBeenCalled());
  });
});
