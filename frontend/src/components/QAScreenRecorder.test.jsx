import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import QAScreenRecorder, { QA_MODULES } from "./QAScreenRecorder";

vi.mock("../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));
import api from "../api";

// Helpers to mock MediaStream and MediaRecorder
function createMockStream() {
  const trackListeners = {};
  const mockTrack = {
    kind: "video",
    stop: vi.fn(),
    addEventListener: vi.fn((event, cb) => {
      trackListeners[event] = cb;
    }),
    removeEventListener: vi.fn(),
    set onended(cb) {
      trackListeners["ended"] = cb;
    },
    get onended() {
      return trackListeners["ended"];
    },
  };

  return {
    stream: {
      getTracks: vi.fn(() => [mockTrack]),
      getVideoTracks: vi.fn(() => [mockTrack]),
    },
    mockTrack,
    triggerTrackEnded: () => {
      if (mockTrack.onended) mockTrack.onended();
      if (trackListeners["ended"]) trackListeners["ended"]();
    },
  };
}

class MockMediaRecorder {
  static isTypeSupported = vi.fn(() => true);

  constructor(stream, options) {
    this.stream = stream;
    this.options = options;
    this.state = "inactive";
    this.ondataavailable = null;
    this.onstop = null;
  }

  start(timeslice) {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    if (this.ondataavailable) {
      this.ondataavailable({ data: new Blob(["mock-video-chunk"], { type: "video/webm" }) });
    }
    if (this.onstop) {
      this.onstop();
    }
  }
}

describe("QAScreenRecorder Component", () => {
  const samplePastRecordings = [
    {
      id: 501,
      title: "Module 1 Timeout Bugfix Verification",
      session_name: "Timeout Verification",
      module_name: "Module 1: Assessment Premature Auto-Submission & Workflow",
      test_result: "Pass",
      duration_seconds: 45,
      storage_type: "server",
      has_file: true,
      file_name: "qa_rec_501.webm",
      stream_url: "/api/qa-recordings/501/stream",
      download_url: "/api/qa-recordings/501/download",
      created_at: "2026-11-25T11:00:00Z",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    window.MediaRecorder = MockMediaRecorder;
    window.URL.createObjectURL = vi.fn(() => "blob:http://localhost/mock-video");
    window.URL.revokeObjectURL = vi.fn();

    // Default mock navigator.mediaDevices
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getDisplayMedia: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
  });

  it("renders QA Screen Recording control panel and initial state", async () => {
    api.get.mockResolvedValue({ data: [] });

    render(<QAScreenRecorder onFeedback={vi.fn()} />);

    expect(screen.getByText("QA Test Session Screen Recording")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start QA Recording/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Capture & Preview/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Saved Recordings Library/i })).toBeInTheDocument();
  });

  it("initiates recording flow by opening explicit consent and setup modal", async () => {
    api.get.mockResolvedValue({ data: [] });

    render(<QAScreenRecorder onFeedback={vi.fn()} />);

    // Click Start QA Recording
    const startBtn = screen.getByRole("button", { name: /Start QA Recording/i });
    fireEvent.click(startBtn);

    // Consent modal must appear
    expect(await screen.findByText("QA Screen Recording Consent & Setup")).toBeInTheDocument();
    expect(screen.getAllByText(/Candidate Privacy Guarantee/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Candidate webcam, microphone, and personal confidential details are strictly excluded/i)).toBeInTheDocument();

    // Cancel modal
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.queryByText("QA Screen Recording Consent & Setup")).not.toBeInTheDocument();
    });
  });

  it("handles permission denied (NotAllowedError) gracefully without starting recording", async () => {
    const onFeedbackMock = vi.fn();
    api.get.mockResolvedValue({ data: [] });

    navigator.mediaDevices.getDisplayMedia = vi.fn().mockRejectedValue({
      name: "NotAllowedError",
      message: "Permission denied",
    });

    render(<QAScreenRecorder onFeedback={onFeedbackMock} />);

    // Open consent modal and grant permission
    fireEvent.click(screen.getByRole("button", { name: /Start QA Recording/i }));
    expect(await screen.findByText("QA Screen Recording Consent & Setup")).toBeInTheDocument();

    const grantBtn = screen.getByRole("button", { name: /Grant Permission & Start Capture/i });
    fireEvent.click(grantBtn);

    await waitFor(() => {
      expect(onFeedbackMock).toHaveBeenCalledWith(
        expect.stringContaining("permission was denied by the user"),
        true
      );
    });

    // Recording should not be active
    expect(screen.queryByText("REC")).not.toBeInTheDocument();
  });

  it("starts recording, displays active indicator and elapsed timer, then stops and displays preview", async () => {
    const onFeedbackMock = vi.fn();
    api.get.mockResolvedValue({ data: [] });

    const { stream } = createMockStream();
    navigator.mediaDevices.getDisplayMedia = vi.fn().mockResolvedValue(stream);

    render(<QAScreenRecorder onFeedback={onFeedbackMock} />);

    // Start recording flow
    fireEvent.click(screen.getByRole("button", { name: /Start QA Recording/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Grant Permission & Start Capture/i }));

    // Verify recording is active
    expect(await screen.findByText("REC")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Stop Recording/i }).length).toBeGreaterThan(0);

    // Stop recording
    const stopButtons = screen.getAllByRole("button", { name: /Stop Recording/i });
    fireEvent.click(stopButtons[0]);

    // Verify preview card is shown
    expect(await screen.findByText("Newly Captured Recording Preview")).toBeInTheDocument();
    expect(screen.getByTestId("qa-preview-video")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload to Server/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download .webm File/i })).toBeInTheDocument();
  });

  it("handles interrupted recording when user clicks native browser stop sharing", async () => {
    api.get.mockResolvedValue({ data: [] });

    const { stream, triggerTrackEnded } = createMockStream();
    navigator.mediaDevices.getDisplayMedia = vi.fn().mockResolvedValue(stream);

    render(<QAScreenRecorder onFeedback={vi.fn()} />);

    // Start recording
    fireEvent.click(screen.getByRole("button", { name: /Start QA Recording/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Grant Permission & Start Capture/i }));

    expect(await screen.findByText("REC")).toBeInTheDocument();

    // Trigger native browser stop sharing track ended event
    triggerTrackEnded();

    // Verify preview card appears gracefully without errors
    expect(await screen.findByText("Newly Captured Recording Preview")).toBeInTheDocument();
  });

  it("loads saved recordings library, plays in modal, and allows deletion", async () => {
    api.get.mockImplementation((url) => {
      if (url.includes("/api/qa-recordings?")) {
        return Promise.resolve({ data: samplePastRecordings });
      }
      if (url.includes("/stream")) {
        return Promise.resolve({ data: new Blob(["video-bytes"], { type: "video/webm" }) });
      }
      return Promise.resolve({ data: [] });
    });
    api.delete.mockResolvedValue({ data: { success: true } });

    render(<QAScreenRecorder onFeedback={vi.fn()} />);

    // Switch to Saved Recordings Library tab
    const historyTab = screen.getByRole("button", { name: /Saved Recordings Library/i });
    fireEvent.click(historyTab);

    // Check table row
    expect(await screen.findByText("Timeout Verification")).toBeInTheDocument();
    expect(screen.getAllByText("Pass").length).toBeGreaterThan(0);

    // Play recording
    const playBtn = screen.getByRole("button", { name: /Play/i });
    fireEvent.click(playBtn);

    expect(await screen.findByTestId("qa-modal-video")).toBeInTheDocument();

    // Close modal
    fireEvent.click(screen.getByRole("button", { name: "✕" }));

    // Delete recording
    const deleteBtn = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(deleteBtn);

    expect(await screen.findByText("Delete QA Recording?")).toBeInTheDocument();
    const confirmDeleteBtn = screen.getByRole("button", { name: "Delete Permanently" });
    fireEvent.click(confirmDeleteBtn);

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/api/qa-recordings/501");
    });
  });
});
