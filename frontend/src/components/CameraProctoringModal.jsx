import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";

export default function CameraProctoringModal({
  assignmentId,
  interviewId,
  onConsentComplete,
  onWarning,
}) {
  const [consentGranted, setConsentGranted] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [streamError, setStreamError] = useState("");
  const [warningMessage, setWarningMessage] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const lastCaptureTimeRef = useRef(0);
  const onWarningRef = useRef(onWarning);

  useEffect(() => {
    onWarningRef.current = onWarning;
  }, [onWarning]);

  const startCamera = async () => {
    try {
      setStreamError("");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
      setConsentGranted(true);

      // Record consent on backend
      await api.post("/api/proctoring/consent", {
        assignment_id: assignmentId || null,
        interview_id: interviewId || null,
        consent_given: true,
      });

      onConsentComplete?.();
    } catch (err) {
      setStreamError(
        err?.name === "NotAllowedError"
          ? "Camera permission was denied. Please allow camera access in your browser to proceed with monitoring."
          : "Could not access camera. Please check your camera connection."
      );
    }
  };

  const captureSnapshot = useCallback(() => {
    if (!videoRef.current || !cameraActive) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(videoRef.current, 0, 0, 320, 240);
      return canvas.toDataURL("image/jpeg", 0.65);
    } catch {
      return null;
    }
  }, [cameraActive]);

  const reportEvent = useCallback(async (eventType, details) => {
    const now = Date.now();
    // Cooldown 3 seconds between snapshots
    if (now - lastCaptureTimeRef.current < 3000) return;
    lastCaptureTimeRef.current = now;

    const snapshotUrl = captureSnapshot();

    try {
      const res = await api.post("/api/proctoring/event", {
        assignment_id: assignmentId || null,
        interview_id: interviewId || null,
        event_type: eventType,
        details: details || `Candidate event: ${eventType}`,
        snapshot_data_url: snapshotUrl,
      });

      if (res.data?.warning) {
        setWarningMessage(res.data.warning);
        onWarningRef.current?.(res.data.warning);
        setTimeout(() => setWarningMessage(""), 5000);
      }
    } catch {
      // Ignore background capture error
    }
  }, [assignmentId, interviewId, captureSnapshot]);

  // Browser event listeners for monitoring
  useEffect(() => {
    if (!consentGranted || !cameraActive) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        reportEvent("tab_switch", "Candidate left or switched tab");
      }
    };

    const handleWindowBlur = () => {
      reportEvent("window_blur", "Assessment window lost focus");
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        reportEvent("fullscreen_exit", "Fullscreen mode was exited");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [consentGranted, cameraActive, reportEvent]);

  // Cleanup camera stream on exit
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  if (!consentGranted) {
    return (
      <div className="proctoring-consent-box">
        <div className="consent-icon">🛡️</div>
        <h4>Assessment & Interview Monitoring Notice</h4>
        <p className="small-meta">
          SkillSphere uses privacy-conscious, event-triggered camera monitoring to ensure session integrity.
          Snapshots are recorded only when browser focus changes occur (e.g. switching tabs). No audio or biometric facial recognition is performed.
        </p>
        {streamError && <div className="status-banner status-banner-danger">{streamError}</div>}
        <button type="button" className="button button-small" onClick={startCamera}>
          Grant Camera Permission & Begin Session
        </button>
      </div>
    );
  }

  return (
    <div className="proctoring-active-badge-bar">
      <div className="camera-feed-mini">
        <video ref={videoRef} autoPlay playsInline muted />
        <span className="live-indicator-dot" title="Camera Monitoring Active" />
      </div>
      <div className="proctoring-info-text">
        <strong>Session Monitoring Active</strong>
        <small>Event snapshots enabled</small>
      </div>
      {warningMessage && (
        <div className="proctoring-warning-toast" role="alert">
          ⚠️ {warningMessage}
        </div>
      )}
    </div>
  );
}
