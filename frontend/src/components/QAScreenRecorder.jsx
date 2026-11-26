import React, { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export const QA_MODULES = [
  "Module 1: Assessment Premature Auto-Submission & Workflow",
  "Module 2: Camera, Microphone & Proctoring",
  "Module 3: Recruiter Assessment Creation & Publishing",
  "Module 4: Assessment Assignment & Invitations",
  "Module 5: Candidate Dashboard & Hiring Status Pipeline",
  "Module 6: Interview Scheduling & Candidate Flow",
  "Module 7: LiveKit Live Interview Connection",
  "Module 8: Interview Recording, Playback & Feedback",
  "Module 9: Email Notifications",
  "Module 10: Candidate Profile & Resume Synchronization",
  "Module 11: AI Resume Studio",
  "Module 12: LinkedIn & GitHub Profile Import",
  "Module 13: ATS Score & Candidate-Job Matching",
  "Module 14: Dashboard Buttons, Controls & Navigation",
  "Module 15: Complete Project End-to-End Verification",
  "Module 16: Demo & Test Data Management",
  "Other / Custom QA Module",
];

export const TEST_RESULTS = ["Pass", "Fail", "Blocked", "In Progress"];

export default function QAScreenRecorder({ onFeedback }) {
  // Active Recording States
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [activeSessionInfo, setActiveSessionInfo] = useState({
    sessionName: "",
    moduleName: QA_MODULES[0],
    testResult: "Pass",
    notes: "",
  });

  // Modal / Setup States
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    sessionName: "",
    moduleName: QA_MODULES[0],
    testResult: "Pass",
    notes: "",
  });

  // Recorded Preview States
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [recordedInfo, setRecordedInfo] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  // Past Recordings List States
  const [recordings, setRecordings] = useState([]);
  const [loadingRecordings, setLoadingRecordings] = useState(false);
  const [moduleFilter, setModuleFilter] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal Playback & Deletion States
  const [modalVideoUrl, setModalVideoUrl] = useState(null);
  const [modalVideoTitle, setModalVideoTitle] = useState("");
  const [loadingVideoId, setLoadingVideoId] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Active Tab: 'record' or 'history'
  const [activeTab, setActiveTab] = useState("record");

  // Media references
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const timerIntervalRef = useRef(null);
  const activeSessionRef = useRef(activeSessionInfo);

  useEffect(() => {
    activeSessionRef.current = activeSessionInfo;
  }, [activeSessionInfo]);

  // Clean up timer and media tracks on unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      if (modalVideoUrl) {
        URL.revokeObjectURL(modalVideoUrl);
      }
    };
  }, [previewUrl, modalVideoUrl]);

  // Fetch past recordings
  const fetchRecordings = useCallback(async () => {
    setLoadingRecordings(true);
    try {
      const params = new URLSearchParams();
      if (moduleFilter) params.append("module_name", moduleFilter);
      if (resultFilter) params.append("test_result", resultFilter);
      if (searchQuery) params.append("search", searchQuery);

      const res = await api.get(`/api/qa-recordings?${params.toString()}`);
      setRecordings(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to load QA recordings.", true);
      setRecordings([]);
    } finally {
      setLoadingRecordings(false);
    }
  }, [moduleFilter, resultFilter, searchQuery, onFeedback]);

  useEffect(() => {
    fetchRecordings();
  }, [fetchRecordings]);

  // Format seconds to HH:MM:SS or MM:SS
  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    const formattedMinutes = String(m).padStart(2, "0");
    const formattedSeconds = String(s).padStart(2, "0");
    return `${formattedMinutes}:${formattedSeconds}`;
  };

  // Open Consent Modal to start setup
  const handleInitiateRecording = () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      onFeedback?.(
        "Screen capture (getDisplayMedia) is not supported by your current browser environment.",
        true
      );
      return;
    }
    setSessionForm({
      sessionName: `QA Session - ${new Date().toLocaleDateString()}`,
      moduleName: QA_MODULES[0],
      testResult: "Pass",
      notes: "",
    });
    setShowConsentModal(true);
  };

  // Gracefully stop recording and assemble blob
  const stopRecordingInternal = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    setIsRecording(false);
  }, []);

  // Confirm Consent and Begin getDisplayMedia Capture
  const handleConfirmStartRecording = async () => {
    setShowConsentModal(false);

    try {
      let stream = null;
      try {
        // Attempt with displaySurface browser hint and system audio
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "browser" },
          audio: true,
        });
      } catch (err) {
        // Fallback to video only if audio capture is denied or unsupported
        if (err.name === "NotAllowedError" || err.name === "AbortError") {
          throw err;
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
      }

      if (!stream) {
        onFeedback?.("No display media stream returned.", true);
        return;
      }

      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];

      // Detect supported mimeType
      let mimeType = "video/webm";
      if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
        if (MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")) {
          mimeType = "video/webm;codecs=vp9,opus";
        } else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")) {
          mimeType = "video/webm;codecs=vp8,opus";
        } else if (MediaRecorder.isTypeSupported("video/mp4")) {
          mimeType = "video/mp4";
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);

        setRecordedInfo({
          ...activeSessionRef.current,
          durationSeconds: recordingSeconds,
          blobSize: blob.size,
          mimeType,
          dateRecorded: new Date().toISOString(),
        });
        onFeedback?.("Screen recording completed. You can preview, download, or upload to server.", false);
      };

      // Handle user stopping sharing via native browser UI bar (Interrupted recording)
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopRecordingInternal();
        };
      }

      // Record active metadata
      setActiveSessionInfo({ ...sessionForm });
      setRecordingSeconds(0);
      setIsRecording(true);

      // Start timer
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      recorder.start(1000); // chunk every 1 second
      onFeedback?.("Screen recording started. Performing QA audit session...", false);
    } catch (err) {
      if (err.name === "NotAllowedError" || err.name === "AbortError") {
        onFeedback?.("Screen recording permission was denied by the user. Recording was not started.", true);
      } else {
        onFeedback?.(`Failed to start screen recording: ${err.message || err}`, true);
      }
      setIsRecording(false);
    }
  };

  // Upload to server storage
  const handleUploadToServer = async () => {
    if (!recordedBlob || !recordedInfo) {
      onFeedback?.("No active recording available to upload.", true);
      return;
    }

    setIsUploading(true);
    try {
      const ext = recordedInfo.mimeType?.includes("mp4") ? "mp4" : "webm";
      const fileName = `qa_rec_${Date.now()}.${ext}`;

      const formData = new FormData();
      formData.append("file", recordedBlob, fileName);
      formData.append("session_name", recordedInfo.sessionName || "QA Test Session");
      formData.append("module_name", recordedInfo.moduleName || QA_MODULES[0]);
      formData.append("test_result", recordedInfo.testResult || "Pass");
      formData.append("duration_seconds", String(recordedInfo.durationSeconds || recordingSeconds || 0));
      formData.append("notes", recordedInfo.notes || "");
      formData.append("title", `${recordedInfo.moduleName} - ${recordedInfo.sessionName}`);

      await api.post("/api/qa-recordings/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      onFeedback?.("QA recording successfully uploaded and securely stored on server.", false);
      fetchRecordings();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to upload recording to server.", true);
    } finally {
      setIsUploading(false);
    }
  };

  // Download locally as WebM/MP4
  const handleDownloadLocal = () => {
    if (!recordedBlob || !previewUrl) {
      onFeedback?.("No recorded file to download.", true);
      return;
    }
    const ext = recordedInfo?.mimeType?.includes("mp4") ? "mp4" : "webm";
    const filename = `SkillSphere_QA_${(recordedInfo?.sessionName || "Session")
      .replace(/[^a-zA-Z0-9_-]/g, "_")}_${Date.now()}.${ext}`;

    const a = document.createElement("a");
    a.href = previewUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    onFeedback?.(`Recording downloaded locally as ${filename}.`, false);
  };

  // Discard preview to record anew
  const handleDiscardPreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setRecordedBlob(null);
    setPreviewUrl(null);
    setRecordedInfo(null);
    setRecordingSeconds(0);
  };

  // Play a past recording in modal
  const handlePlayPastRecording = async (rec) => {
    if (!rec.has_file && !rec.stream_url) {
      onFeedback?.("This recording metadata was saved locally; no server video file is available.", true);
      return;
    }

    setLoadingVideoId(rec.id);
    try {
      const res = await api.get(`/api/qa-recordings/${rec.id}/stream`, { responseType: "blob" });
      if (modalVideoUrl) {
        URL.revokeObjectURL(modalVideoUrl);
      }
      const url = URL.createObjectURL(res.data);
      setModalVideoUrl(url);
      setModalVideoTitle(`${rec.module_name} — ${rec.session_name}`);
    } catch (err) {
      onFeedback?.("Failed to stream recording from server.", true);
    } finally {
      setLoadingVideoId(null);
    }
  };

  // Download past recording
  const handleDownloadPastRecording = async (rec) => {
    if (!rec.has_file) {
      onFeedback?.("No server file exists for this locally saved recording.", true);
      return;
    }
    try {
      const res = await api.get(`/api/qa-recordings/${rec.id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = rec.file_name || `qa_recording_${rec.id}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onFeedback?.(`Downloaded ${rec.file_name || "recording"}.`, false);
    } catch (err) {
      onFeedback?.("Failed to download recording.", true);
    }
  };

  // Delete past recording
  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    setIsDeleting(true);
    try {
      await api.delete(`/api/qa-recordings/${deleteTargetId}`);
      onFeedback?.("QA recording safely deleted.", false);
      setDeleteTargetId(null);
      fetchRecordings();
    } catch (err) {
      onFeedback?.(err.response?.data?.detail || "Failed to delete QA recording.", true);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="qa-screen-recorder-container" style={{ padding: "1.5rem", maxWidth: "1200px", margin: "0 auto" }}>
      {/* Active Floating Recording Bar */}
      {isRecording && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "1rem",
            right: "1rem",
            zIndex: 9999,
            background: "#1f2937",
            color: "#ffffff",
            padding: "0.75rem 1.25rem",
            borderRadius: "9999px",
            boxShadow: "0 10px 25px -5px rgba(0,0,0,0.4)",
            display: "flex",
            alignItems: "center",
            gap: "1rem",
            border: "2px solid #ef4444",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span
              style={{
                display: "inline-block",
                width: "12px",
                height: "12px",
                borderRadius: "50%",
                background: "#ef4444",
                animation: "pulse 1.5s infinite",
              }}
            />
            <strong style={{ color: "#ef4444", letterSpacing: "0.05em" }}>REC</strong>
            <span style={{ fontFamily: "monospace", fontSize: "1.1rem", fontWeight: "bold" }}>
              {formatTime(recordingSeconds)}
            </span>
          </div>
          <div style={{ fontSize: "0.85rem", opacity: 0.9, maxWidth: "250px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {activeSessionInfo.sessionName || "QA Session"}
          </div>
          <button
            type="button"
            onClick={stopRecordingInternal}
            style={{
              background: "#ef4444",
              color: "#ffffff",
              border: "none",
              padding: "0.35rem 0.85rem",
              borderRadius: "9999px",
              cursor: "pointer",
              fontWeight: 600,
              fontSize: "0.85rem",
            }}
          >
            ■ Stop Recording
          </button>
        </div>
      )}

      {/* Header and Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
        <div>
          <h2 style={{ fontSize: "1.6rem", fontWeight: 700, margin: "0 0 0.5rem 0", color: "var(--text-color, #111827)" }}>
            QA Test Session Screen Recording
          </h2>
          <p style={{ margin: 0, color: "var(--text-secondary, #6b7280)", fontSize: "0.95rem" }}>
            Capture, audit, playback, and verify end-to-end recruitment workflows. Complies strictly with candidate privacy boundaries.
          </p>
        </div>

        <div>
          {!isRecording ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleInitiateRecording}
              style={{
                background: "#dc2626",
                color: "#ffffff",
                border: "none",
                padding: "0.65rem 1.25rem",
                borderRadius: "0.5rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                boxShadow: "0 4px 6px -1px rgba(220, 38, 38, 0.2)",
              }}
            >
              <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#fff" }} />
              Start QA Recording
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecordingInternal}
              style={{
                background: "#1f2937",
                color: "#ef4444",
                border: "2px solid #ef4444",
                padding: "0.65rem 1.25rem",
                borderRadius: "0.5rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              ■ Stop Recording ({formatTime(recordingSeconds)})
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: "flex", gap: "0.5rem", borderBottom: "1px solid #e5e7eb", marginBottom: "1.5rem" }}>
        <button
          type="button"
          onClick={() => setActiveTab("record")}
          style={{
            padding: "0.75rem 1.25rem",
            border: "none",
            background: "none",
            borderBottom: activeTab === "record" ? "3px solid #2563eb" : "3px solid transparent",
            color: activeTab === "record" ? "#2563eb" : "#6b7280",
            fontWeight: activeTab === "record" ? 600 : 500,
            cursor: "pointer",
          }}
        >
          Capture &amp; Preview
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("history");
            fetchRecordings();
          }}
          style={{
            padding: "0.75rem 1.25rem",
            border: "none",
            background: "none",
            borderBottom: activeTab === "history" ? "3px solid #2563eb" : "3px solid transparent",
            color: activeTab === "history" ? "#2563eb" : "#6b7280",
            fontWeight: activeTab === "history" ? 600 : 500,
            cursor: "pointer",
          }}
        >
          Saved Recordings Library ({recordings.length})
        </button>
      </div>

      {/* Tab 1: Capture & Active Preview Card */}
      {activeTab === "record" && (
        <div>
          {previewUrl && (
            <div
              style={{
                background: "#f9fafb",
                border: "1px solid #e5e7eb",
                borderRadius: "0.75rem",
                padding: "1.5rem",
                marginBottom: "2rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 600 }}>Newly Captured Recording Preview</h3>
                <span
                  style={{
                    padding: "0.25rem 0.75rem",
                    borderRadius: "9999px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    background:
                      recordedInfo?.testResult === "Pass"
                        ? "#dcfce7"
                        : recordedInfo?.testResult === "Fail"
                        ? "#fee2e2"
                        : "#fef3c7",
                    color:
                      recordedInfo?.testResult === "Pass"
                        ? "#15803d"
                        : recordedInfo?.testResult === "Fail"
                        ? "#b91c1c"
                        : "#b45309",
                  }}
                >
                  {recordedInfo?.testResult}
                </span>
              </div>

              {/* Video Player */}
              <div style={{ borderRadius: "0.5rem", overflow: "hidden", background: "#000", marginBottom: "1rem" }}>
                <video
                  data-testid="qa-preview-video"
                  controls
                  src={previewUrl}
                  style={{ width: "100%", maxHeight: "450px", display: "block" }}
                />
              </div>

              {/* Associated Metadata Summary */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "1rem",
                  background: "#fff",
                  padding: "1rem",
                  borderRadius: "0.5rem",
                  border: "1px solid #f3f4f6",
                  marginBottom: "1.25rem",
                  fontSize: "0.9rem",
                }}
              >
                <div>
                  <strong>Session:</strong> {recordedInfo?.sessionName}
                </div>
                <div>
                  <strong>Module:</strong> {recordedInfo?.moduleName}
                </div>
                <div>
                  <strong>Duration:</strong> {formatTime(recordedInfo?.durationSeconds || 0)}
                </div>
                <div>
                  <strong>Size:</strong> {((recordedInfo?.blobSize || 0) / (1024 * 1024)).toFixed(2)} MB
                </div>
                {recordedInfo?.notes && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <strong>Notes:</strong> {recordedInfo.notes}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleUploadToServer}
                  disabled={isUploading}
                  style={{
                    background: "#2563eb",
                    color: "#fff",
                    border: "none",
                    padding: "0.6rem 1.25rem",
                    borderRadius: "0.375rem",
                    cursor: isUploading ? "not-allowed" : "pointer",
                    fontWeight: 600,
                  }}
                >
                  {isUploading ? "Uploading to Server..." : "☁ Upload to Server"}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadLocal}
                  style={{
                    background: "#059669",
                    color: "#fff",
                    border: "none",
                    padding: "0.6rem 1.25rem",
                    borderRadius: "0.375rem",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  ⬇ Download .webm File
                </button>
                <button
                  type="button"
                  onClick={handleDiscardPreview}
                  style={{
                    background: "#f3f4f6",
                    color: "#4b5563",
                    border: "1px solid #d1d5db",
                    padding: "0.6rem 1.25rem",
                    borderRadius: "0.375rem",
                    cursor: "pointer",
                  }}
                >
                  Discard / Record New
                </button>
              </div>
            </div>
          )}

          {/* Privacy & Recording Protocol Guidance Box */}
          <div
            style={{
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              borderRadius: "0.75rem",
              padding: "1.25rem",
              color: "#1e3a8a",
              fontSize: "0.92rem",
            }}
          >
            <h4 style={{ margin: "0 0 0.5rem 0", color: "#1e40af", fontWeight: 700 }}>
              🛡 QA Testing &amp; Privacy Protocol
            </h4>
            <ul style={{ margin: 0, paddingLeft: "1.25rem", lineHeight: "1.6" }}>
              <li>
                <strong>Screen Sharing Only:</strong> Captures the specific browser window/tab you select during authorization.
              </li>
              <li>
                <strong>Candidate Privacy Guarantee:</strong> Candidate webcams, audio feeds, and personal identification data are <strong>never recorded</strong> without explicit informed consent.
              </li>
              <li>
                <strong>Manual Triggering:</strong> Recordings never start automatically. You retain full control to start and stop at any moment.
              </li>
              <li>
                <strong>Isolated Storage:</strong> QA screen recordings are stored separately from candidate interview recordings.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Tab 2: Saved Recordings Library */}
      {activeTab === "history" && (
        <div>
          {/* Filters */}
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
            <input
              type="text"
              placeholder="Search by title, session, or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                flex: "1 1 250px",
                padding: "0.55rem 0.85rem",
                border: "1px solid #d1d5db",
                borderRadius: "0.375rem",
              }}
            />
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              style={{
                padding: "0.55rem 0.85rem",
                border: "1px solid #d1d5db",
                borderRadius: "0.375rem",
              }}
            >
              <option value="">All Modules</option>
              {QA_MODULES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              style={{
                padding: "0.55rem 0.85rem",
                border: "1px solid #d1d5db",
                borderRadius: "0.375rem",
              }}
            >
              <option value="">All Results</option>
              {TEST_RESULTS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Recordings Table */}
          {loadingRecordings ? (
            <p style={{ textAlign: "center", color: "#6b7280", padding: "2rem" }}>Loading recordings...</p>
          ) : recordings.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem", background: "#f9fafb", borderRadius: "0.5rem" }}>
              <p style={{ color: "#6b7280", margin: 0 }}>No QA recordings found matching the filters.</p>
            </div>
          ) : (
            <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: "0.5rem" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
                <thead style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                  <tr>
                    <th style={{ padding: "0.75rem 1rem" }}>Session / Title</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Module</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Result</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Duration</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Storage</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Recorded Date</th>
                    <th style={{ padding: "0.75rem 1rem" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {recordings.map((rec) => (
                    <tr key={rec.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <div style={{ fontWeight: 600 }}>{rec.session_name}</div>
                        <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{rec.title}</div>
                      </td>
                      <td style={{ padding: "0.75rem 1rem", maxWidth: "220px", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                        {rec.module_name}
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span
                          style={{
                            padding: "0.2rem 0.6rem",
                            borderRadius: "9999px",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            background:
                              rec.test_result === "Pass"
                                ? "#dcfce7"
                                : rec.test_result === "Fail"
                                ? "#fee2e2"
                                : "#fef3c7",
                            color:
                              rec.test_result === "Pass"
                                ? "#15803d"
                                : rec.test_result === "Fail"
                                ? "#b91c1c"
                                : "#b45309",
                          }}
                        >
                          {rec.test_result}
                        </span>
                      </td>
                      <td style={{ padding: "0.75rem 1rem", fontFamily: "monospace" }}>
                        {formatTime(rec.duration_seconds)}
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span
                          style={{
                            fontSize: "0.75rem",
                            padding: "0.15rem 0.5rem",
                            borderRadius: "0.25rem",
                            background: rec.storage_type === "server" ? "#e0f2fe" : "#f3f4f6",
                            color: rec.storage_type === "server" ? "#0369a1" : "#4b5563",
                            fontWeight: 500,
                          }}
                        >
                          {rec.storage_type.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: "0.75rem 1rem", fontSize: "0.85rem", color: "#6b7280" }}>
                        {new Date(rec.created_at).toLocaleDateString()}
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <div style={{ display: "flex", gap: "0.5rem" }}>
                          {rec.has_file && (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePlayPastRecording(rec)}
                                disabled={loadingVideoId === rec.id}
                                style={{
                                  background: "#2563eb",
                                  color: "#fff",
                                  border: "none",
                                  padding: "0.35rem 0.65rem",
                                  borderRadius: "0.25rem",
                                  cursor: "pointer",
                                  fontSize: "0.8rem",
                                }}
                              >
                                {loadingVideoId === rec.id ? "Loading..." : "▶ Play"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPastRecording(rec)}
                                style={{
                                  background: "#059669",
                                  color: "#fff",
                                  border: "none",
                                  padding: "0.35rem 0.65rem",
                                  borderRadius: "0.25rem",
                                  cursor: "pointer",
                                  fontSize: "0.8rem",
                                }}
                              >
                                ⬇
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTargetId(rec.id)}
                            style={{
                              background: "#fee2e2",
                              color: "#dc2626",
                              border: "1px solid #fca5a5",
                              padding: "0.35rem 0.65rem",
                              borderRadius: "0.25rem",
                              cursor: "pointer",
                              fontSize: "0.8rem",
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal 1: Consent & QA Session Setup Modal */}
      {showConsentModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "0.75rem",
              maxWidth: "560px",
              width: "100%",
              padding: "1.75rem",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.3)",
            }}
          >
            <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "1.3rem", fontWeight: 700, color: "#111827" }}>
              QA Screen Recording Consent &amp; Setup
            </h3>
            <p style={{ margin: "0 0 1.25rem 0", color: "#4b5563", fontSize: "0.9rem", lineHeight: "1.5" }}>
              Configure your test session before initiating capture. Only the specific window or tab you select will be recorded.
            </p>

            {/* Form Fields */}
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "1.5rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.3rem" }}>
                  Session Name *
                </label>
                <input
                  type="text"
                  value={sessionForm.sessionName}
                  onChange={(e) => setSessionForm({ ...sessionForm, sessionName: e.target.value })}
                  placeholder="e.g. Module 1 Timeout Bugfix Test"
                  style={{ width: "100%", padding: "0.55rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.3rem" }}>
                  Target Module *
                </label>
                <select
                  value={sessionForm.moduleName}
                  onChange={(e) => setSessionForm({ ...sessionForm, moduleName: e.target.value })}
                  style={{ width: "100%", padding: "0.55rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" }}
                >
                  {QA_MODULES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.3rem" }}>
                  Test Outcome
                </label>
                <select
                  value={sessionForm.testResult}
                  onChange={(e) => setSessionForm({ ...sessionForm, testResult: e.target.value })}
                  style={{ width: "100%", padding: "0.55rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" }}
                >
                  {TEST_RESULTS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.3rem" }}>
                  Notes / Observations
                </label>
                <textarea
                  rows={2}
                  value={sessionForm.notes}
                  onChange={(e) => setSessionForm({ ...sessionForm, notes: e.target.value })}
                  placeholder="Steps executed or bug reproduction details..."
                  style={{ width: "100%", padding: "0.55rem 0.75rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" }}
                />
              </div>
            </div>

            {/* Privacy Check notice */}
            <div
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "0.375rem",
                padding: "0.75rem",
                fontSize: "0.82rem",
                color: "#991b1b",
                marginBottom: "1.5rem",
              }}
            >
              <strong>Candidate Privacy Guarantee:</strong> Candidate webcam, microphone, and personal confidential details are strictly excluded from automated QA recording.
            </div>

            {/* Modal Buttons */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                style={{
                  padding: "0.6rem 1.25rem",
                  background: "#f3f4f6",
                  color: "#374151",
                  border: "1px solid #d1d5db",
                  borderRadius: "0.375rem",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStartRecording}
                style={{
                  padding: "0.6rem 1.25rem",
                  background: "#dc2626",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "0.375rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Grant Permission &amp; Start Capture
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: In-Browser Video Playback Modal */}
      {modalVideoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#111827",
              color: "#fff",
              borderRadius: "0.75rem",
              maxWidth: "800px",
              width: "100%",
              padding: "1.5rem",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h4 style={{ margin: 0, fontSize: "1.1rem" }}>{modalVideoTitle}</h4>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(modalVideoUrl);
                  setModalVideoUrl(null);
                }}
                style={{
                  background: "transparent",
                  color: "#9ca3af",
                  border: "none",
                  fontSize: "1.5rem",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <video
              data-testid="qa-modal-video"
              controls
              autoPlay
              src={modalVideoUrl}
              style={{ width: "100%", maxHeight: "500px", borderRadius: "0.375rem" }}
            />
          </div>
        </div>
      )}

      {/* Modal 3: Delete Confirmation */}
      {deleteTargetId && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "0.5rem",
              maxWidth: "420px",
              width: "100%",
              padding: "1.5rem",
            }}
          >
            <h4 style={{ margin: "0 0 0.5rem 0", color: "#111827", fontSize: "1.1rem" }}>
              Delete QA Recording?
            </h4>
            <p style={{ margin: "0 0 1.25rem 0", color: "#6b7280", fontSize: "0.9rem" }}>
              This will permanently remove the recording file and its associated QA session metadata from storage. This action cannot be undone.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#f3f4f6",
                  color: "#374151",
                  border: "1px solid #d1d5db",
                  borderRadius: "0.375rem",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#dc2626",
                  color: "#fff",
                  border: "none",
                  borderRadius: "0.375rem",
                  cursor: isDeleting ? "not-allowed" : "pointer",
                  fontWeight: 600,
                }}
              >
                {isDeleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
