import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

const createConversationId = () => `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function getChatErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  const status = error?.response?.status;
  const isLocalRateLimit = typeof detail === "string" && /^(Too many chat messages|Chat is busy)/i.test(detail);
  const isRateLimit =
    status === 429 ||
    isLocalRateLimit ||
    (typeof detail === "string" && /(HTTP 429|rate[- ]limit|too many requests|resource_exhausted|quota|high demand)/i.test(detail));

  if (isRateLimit) {
    return "AI is temporarily unavailable due to high demand. Please try again shortly.";
  }

  if (
    status >= 500 ||
    !detail ||
    typeof detail !== "string" ||
    /(gemini|openai|httpx|traceback|exception|error|failed|status code)/i.test(detail)
  ) {
    return "Unable to send message. Please check your connection and try again.";
  }

  return detail;
}

function getRetryDelaySeconds(error) {
  const headerVal = error?.response?.headers?.["retry-after"] || error?.response?.headers?.["Retry-After"];
  if (headerVal) {
    const parsed = parseInt(headerVal, 10);
    if (!isNaN(parsed) && parsed > 0) return Math.min(parsed, 60);
  }
  const dataVal = error?.response?.data?.retry_after;
  if (typeof dataVal === "number" && dataVal > 0) return Math.min(Math.ceil(dataVal), 60);
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") {
    const match = detail.match(/in\s+(\d+)\s+seconds?/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!isNaN(parsed) && parsed > 0) return Math.min(parsed, 60);
    }
  }
  return 0;
}

export default function CandidateChatbot() {
  const { token, role } = useAuth();
  const { pathname } = useLocation();
  const isCandidate = Boolean(token && role === "candidate");
  const canUseCandidateFeatures = isCandidate && !/^\/(assessment|video-assessment|live-interview)\//.test(pathname);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("chat"); // "chat" | "applications" | "notifications"

  // Chat state
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Applications tracking state
  const [applications, setApplications] = useState([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [appsError, setAppsError] = useState(null);

  // Notifications state
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [retrySecondsLeft, setRetrySecondsLeft] = useState(0);
  const lastFailedMessageRef = useRef("");

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const conversationIdRef = useRef(createConversationId());

  // Countdown timer for retry delay
  useEffect(() => {
    if (retrySecondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setRetrySecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [retrySecondsLeft]);

  // Auto-resize input textarea to fit multi-line content
  const adjustInputHeight = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 120);
    el.style.height = `${Math.max(nextHeight, 38)}px`;
  }, []);

  useEffect(() => {
    adjustInputHeight();
  }, [inputText, adjustInputHeight]);

  // Quick reply suggestions
  const quickReplies = canUseCandidateFeatures ? [
    "What is the status of my applications?",
    "Do I have any scheduled interviews?",
    "How do skill assessments work?",
    "How does AI skill matching work?",
    "Need help? Contact support",
  ] : [
    "How do I find jobs on SkillSphere?",
    "How does SkillSphere help with hiring?",
    "Where can I manage my account?",
    "Need help? Contact support",
  ];

  // Scroll chat to bottom
  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (activeTab === "chat") {
      scrollToBottom();
    }
  }, [messages, chatLoading, activeTab]);

  // Load chat history
  const loadChatHistory = useCallback(async () => {
    if (!canUseCandidateFeatures) return;
    try {
      const res = await api.get("/api/candidate/chat/history");
      const history = Array.isArray(res.data) ? res.data : [];
      if (history.length > 0) {
        setMessages(
          history.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            timestamp: m.created_at,
          }))
        );
      } else {
        setMessages([
          {
            id: "welcome",
            role: "assistant",
            content:
              "Hello! I am your SkillSphere Copilot. I can help track your job applications, explain proctored assessments, prepare for interviews, or answer career questions. What would you like to know?",
            timestamp: new Date().toISOString(),
          },
        ]);
      }
      setHistoryLoaded(true);
    } catch {
      setMessages([
        {
          id: "welcome-fallback",
          role: "assistant",
          content:
            "Hello! I am your SkillSphere Copilot. How can I assist with your applications, interviews, or assessments today?",
          timestamp: new Date().toISOString(),
        },
      ]);
    }
  }, [canUseCandidateFeatures]);

  // Load applications tracking
  const loadApplications = useCallback(async () => {
    if (!canUseCandidateFeatures) return;
    setLoadingApps(true);
    setAppsError(null);
    try {
      const res = await api.get("/api/candidate/applications/tracking");
      setApplications(Array.isArray(res.data) ? res.data : []);
    } catch {
      setAppsError("Unable to load application progress. Please try again.");
    } finally {
      setLoadingApps(false);
    }
  }, [canUseCandidateFeatures]);

  // Load notifications
  const loadNotifications = useCallback(async () => {
    if (!canUseCandidateFeatures) return;
    try {
      const res = await api.get("/api/candidate/notifications");
      if (res.data) {
        setNotifications(res.data.items || []);
        setUnreadCount(res.data.unread_count || 0);
      }
    } catch {
      // Quiet fail on polling
    }
  }, [canUseCandidateFeatures]);

  useEffect(() => {
    setIsOpen(false);
    conversationIdRef.current = createConversationId();
    setActiveTab("chat");
    setMessages(isCandidate ? [] : [{
      id: `welcome-${Date.now()}`,
      role: "assistant",
      content: role === "admin"
        ? "Hello! I can help you navigate SkillSphere administration and platform features."
        : role === "recruiter"
          ? "Hello! I can help you navigate jobs, applicants, interviews, and assessments."
          : "Hello! I can help you find your way around SkillSphere and explore its career features.",
      timestamp: new Date().toISOString(),
    }]);
    setApplications([]);
    setNotifications([]);
    setUnreadCount(0);
    setHistoryLoaded(false);
    if (canUseCandidateFeatures) loadNotifications();
  }, [token, role, isCandidate, loadNotifications, canUseCandidateFeatures]);

  // Initial load and polling for notifications every 20 seconds
  useEffect(() => {
    if (canUseCandidateFeatures) loadNotifications();
    if (!canUseCandidateFeatures) return undefined;
    const interval = setInterval(loadNotifications, 20000);
    return () => clearInterval(interval);
  }, [canUseCandidateFeatures, loadNotifications]);

  // On opening chatbot, load relevant data
  useEffect(() => {
    if (isOpen) {
      if (canUseCandidateFeatures && !historyLoaded) {
        loadChatHistory();
      }
      if (canUseCandidateFeatures && applications.length === 0) {
        loadApplications();
      }
      if (canUseCandidateFeatures) loadNotifications();
    }
  }, [isOpen, canUseCandidateFeatures, historyLoaded, applications.length, loadChatHistory, loadApplications, loadNotifications]);

  // Send message
  const handleSendMessage = async (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text || chatLoading) return;

    setInputText("");
    setChatError(null);
    setRetrySecondsLeft(0);
    lastFailedMessageRef.current = "";

    const tempUserMsg = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, tempUserMsg]);
    setChatLoading(true);

    try {
      const res = await api.post("/api/chat", {
        message: text,
        conversation_id: conversationIdRef.current,
        history: messages
          .filter((message) => message.role === "user" || message.role === "assistant")
          .slice(-12)
          .map(({ role: messageRole, content }) => ({ role: messageRole, content })),
      });
      if (res?.data?.conversation_id) conversationIdRef.current = res.data.conversation_id;
      const replyContent = res?.data?.reply || "I couldn't generate a reply just now. Please try again.";

      const botMsg = {
        id: `bot-${Date.now()}`,
        role: "assistant",
        content: replyContent,
        timestamp: res?.data?.timestamp || new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (error) {
      lastFailedMessageRef.current = text;
      setInputText(text);
      setChatError(getChatErrorMessage(error));
      const delay = getRetryDelaySeconds(error);
      if (delay > 0) {
        setRetrySecondsLeft(delay);
      }
    } finally {
      setChatLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleRetry = () => {
    if (chatLoading || retrySecondsLeft > 0) return;
    const textToRetry = lastFailedMessageRef.current || inputText;
    if (!textToRetry.trim()) return;
    handleSendMessage(textToRetry);
  };

  // Clear chat history
  const handleClearHistory = async () => {
    if (!window.confirm("Are you sure you want to clear your conversation history?")) {
      return;
    }
    try {
      if (!canUseCandidateFeatures) {
        setMessages([{ id: `welcome-${Date.now()}`, role: "assistant", content: "How can I help you navigate SkillSphere?", timestamp: new Date().toISOString() }]);
        return;
      }
      await api.delete("/api/candidate/chat/history");
      conversationIdRef.current = createConversationId();
      setMessages([
        {
          id: `welcome-${Date.now()}`,
          role: "assistant",
          content: "Conversation history cleared. How can I help you today?",
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch {
      setChatError("Failed to clear chat history.");
    }
  };

  // Mark single notification as read
  const handleMarkNotificationRead = async (id) => {
    try {
      await api.post(`/api/candidate/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Ignore
    }
  };

  // Mark all notifications as read
  const handleMarkAllNotificationsRead = async () => {
    try {
      await api.post("/api/candidate/notifications/mark-all-read");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return "";
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  const formatDate = (isoString) => {
    if (!isoString) return "";
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString([], { month: "short", day: "numeric" });
    } catch {
      return "";
    }
  };

  return (
    <aside className="chatbot-wrapper" aria-label="SkillSphere AI Assistant">
      {/* Floating Chatbot Toggle Button */}
      <button
        type="button"
        className={`chatbot-fab ${isOpen ? "is-active" : ""}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Toggle AI Career Assistant"
        title="Open SkillSphere Copilot"
      >
        <span className="chatbot-fab-icon">
          {isOpen ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
          )}
        </span>
        {!isOpen && unreadCount > 0 && (
          <span className="chatbot-fab-badge" aria-label={`${unreadCount} unread notifications`}>
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Chatbot Window */}
      {isOpen && (
        <section className="chatbot-panel" role="dialog" aria-modal="false" aria-labelledby="chatbot-heading">
          {/* Header */}
          <header className="chatbot-header">
            <div className="chatbot-header-info">
              <div className="chatbot-avatar">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2 2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" />
                  <rect x="3" y="8" width="18" height="12" rx="4" />
                  <circle cx="9" cy="14" r="1.5" fill="currentColor" />
                  <circle cx="15" cy="14" r="1.5" fill="currentColor" />
                </svg>
              </div>
              <div>
                <h3 id="chatbot-heading">SkillSphere Copilot</h3>
                <span className="chatbot-status">
                  <span className="chatbot-status-dot" /> Online Career Assistant
                </span>
              </div>
            </div>
            <div className="chatbot-header-actions">
              {activeTab === "chat" && (
                <button
                  type="button"
                  className="chatbot-btn-ghost"
                  onClick={handleClearHistory}
                  title="Clear conversation history"
                  aria-label="Clear conversation history"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className="chatbot-btn-ghost"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </header>

          {/* Navigation Tabs */}
          {canUseCandidateFeatures && <nav className="chatbot-tabs" aria-label="Chatbot sections">
            <button
              type="button"
              className={`chatbot-tab ${activeTab === "chat" ? "is-active" : ""}`}
              onClick={() => setActiveTab("chat")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>AI Chat</span>
            </button>
            <button
              type="button"
              className={`chatbot-tab ${activeTab === "applications" ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab("applications");
                loadApplications();
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
              <span>My Applications</span>
              {applications.length > 0 && (
                <span className="chatbot-tab-count">{applications.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`chatbot-tab ${activeTab === "notifications" ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab("notifications");
                loadNotifications();
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="chatbot-tab-badge">{unreadCount}</span>
              )}
            </button>
          </nav>}

          {/* Section 1: AI Chat Tab */}
          {(activeTab === "chat" || !canUseCandidateFeatures) && (
            <div className="chatbot-body chatbot-chat-tab">
              <div className="chatbot-messages">
                {messages.map((m) => (
                  <div key={m.id} className={`chatbot-msg chatbot-msg-${m.role}`}>
                    {m.role === "assistant" && (
                      <div className="chatbot-msg-avatar">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M9 12l2 2 4-4" />
                        </svg>
                      </div>
                    )}
                    <div className="chatbot-bubble">
                      <div className="chatbot-bubble-text">{m.content}</div>
                      {m.role === "assistant" && (m.content.includes("/support") || m.content.toLowerCase().includes("support ticket")) && (
                        <div className="chatbot-support-action" style={{ marginTop: "8px" }}>
                          <a
                            href="/support"
                            className="chatbot-support-link-btn"
                            onClick={() => setIsOpen(false)}
                          >
                            Go to Help & Support →
                          </a>
                        </div>
                      )}
                      <span className="chatbot-bubble-time">{formatTime(m.timestamp)}</span>
                    </div>
                  </div>
                ))}

                {chatLoading && (
                  <div className="chatbot-msg chatbot-msg-assistant">
                    <div className="chatbot-msg-avatar">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <circle cx="12" cy="12" r="9" />
                      </svg>
                    </div>
                    <div className="chatbot-bubble chatbot-typing">
                      <span className="chatbot-dot" />
                      <span className="chatbot-dot" />
                      <span className="chatbot-dot" />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {chatError && (
                <div className="chatbot-error-banner" role="alert">
                  <div className="chatbot-error-content">
                    <svg className="chatbot-error-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span className="chatbot-error-text">{chatError}</span>
                  </div>
                  <button
                    type="button"
                    className="chatbot-retry-btn"
                    onClick={handleRetry}
                    disabled={chatLoading || retrySecondsLeft > 0}
                    aria-label="Retry sending message"
                  >
                    {retrySecondsLeft > 0 ? `Retry (${retrySecondsLeft}s)` : "Retry"}
                  </button>
                </div>
              )}

              {/* Quick reply suggestions */}
              <div className="chatbot-quick-replies">
                {quickReplies.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    className="chatbot-chip"
                    onClick={() => handleSendMessage(qr)}
                    disabled={chatLoading}
                  >
                    {qr}
                  </button>
                ))}
              </div>

              {/* Chat Input */}
              <form
                className="chatbot-input-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  className="chatbot-input-textarea"
                  placeholder="Ask Copilot about applications, interviews..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  disabled={chatLoading}
                  maxLength={1000}
                  aria-label="Ask Copilot"
                />
                <button
                  type="submit"
                  className="chatbot-send-btn"
                  disabled={!inputText.trim() || chatLoading}
                  aria-label="Send message"
                  title="Send message"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </form>
            </div>
          )}

          {/* Section 2: My Applications Tab */}
          {canUseCandidateFeatures && activeTab === "applications" && (
            <div className="chatbot-body chatbot-apps-tab">
              {loadingApps ? (
                <div className="chatbot-loading-state">
                  <div className="chatbot-spinner" />
                  <p>Loading application timelines...</p>
                </div>
              ) : appsError ? (
                <div className="chatbot-empty-state">
                  <p className="chatbot-error-text">{appsError}</p>
                  <button type="button" className="chatbot-btn-primary" onClick={loadApplications}>
                    Try Again
                  </button>
                </div>
              ) : applications.length === 0 ? (
                <div className="chatbot-empty-state">
                  <div className="chatbot-empty-icon">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                    </svg>
                  </div>
                  <h4>No applications yet</h4>
                  <p>Browse open positions and apply to track your stage progression here.</p>
                </div>
              ) : (
                <div className="chatbot-apps-list">
                  {applications.map((app) => (
                    <article className="chatbot-app-card" key={app.id}>
                      <div className="chatbot-app-header">
                        <div>
                          <h4>{app.job_title}</h4>
                          <span className="chatbot-company-name">{app.company_name}</span>
                        </div>
                        <span className={`chatbot-stage-pill stage-${app.current_stage_key}`}>
                          {app.current_stage}
                        </span>
                      </div>

                      <div className="chatbot-app-meta">
                        <span>Applied: {app.applied_date || "Recent"}</span>
                        {app.match_score != null && (
                          <span className="chatbot-score-tag">
                            Match: {Number(app.match_score).toFixed(0)}%
                          </span>
                        )}
                      </div>

                      {/* 5-Stage Recruitment Timeline */}
                      <div className="chatbot-timeline" aria-label="Recruitment Stages Timeline">
                        {app.timeline?.map((step, idx) => (
                          <div
                            key={step.key}
                            className={`chatbot-timeline-step step-${step.status}`}
                          >
                            <div className="chatbot-step-marker">
                              <span className="chatbot-step-dot">
                                {step.status === "completed" && (
                                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                )}
                              </span>
                              {idx < app.timeline.length - 1 && <span className="chatbot-step-line" />}
                            </div>
                            <div className="chatbot-step-content">
                              <span className="chatbot-step-label">{step.label}</span>
                              {step.detail && <span className="chatbot-step-detail">{step.detail}</span>}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Assessment Sub-card if present */}
                      {app.assessment && app.assessment.title && (
                        <div className="chatbot-subcard">
                          <div className="chatbot-subcard-head">
                            <span className="chatbot-subcard-title">
                              Assessment: {app.assessment.title}
                            </span>
                            <span className={`chatbot-badge badge-${app.assessment.status}`}>
                              {app.assessment.status === "submitted" ? "Completed" : app.assessment.status}
                            </span>
                          </div>
                          {app.assessment.status === "submitted" && app.assessment.score != null && (
                            <div className="chatbot-subcard-score">
                              Score: <strong>{app.assessment.score}/{app.assessment.total_marks}</strong> ({Number(app.assessment.percentage).toFixed(1)}%)
                              {app.assessment.is_passed != null && (
                                <span className={`chatbot-result-pill ${app.assessment.is_passed ? "is-passed" : "is-failed"}`}>
                                  {app.assessment.is_passed ? "Selected for next round" : "Not qualified"}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Interviews Sub-card if present */}
                      {app.interviews && app.interviews.length > 0 && (
                        <div className="chatbot-subcard">
                          <span className="chatbot-subcard-title">Interviews</span>
                          {app.interviews.map((iv) => (
                            <div key={iv.id} className="chatbot-interview-row">
                              <strong>Round {iv.round_number} ({iv.round_name})</strong>
                              <span>{iv.scheduled_at_formatted || iv.scheduled_at}</span>
                              <span className="chatbot-iv-mode">{iv.interview_mode}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Final Decision Sub-card if decided */}
                      {app.decision && (
                        <div className={`chatbot-decision-card outcome-${app.raw_status}`}>
                          <strong>Decision Update:</strong>{" "}
                          <span>{app.decision.reason || app.current_stage}</span>
                          {app.decision.note && <p className="chatbot-decision-note">{app.decision.note}</p>}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Notifications Tab */}
          {canUseCandidateFeatures && activeTab === "notifications" && (
            <div className="chatbot-body chatbot-notifs-tab">
              <div className="chatbot-notifs-header">
                <span>Application & Interview Alerts</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="chatbot-btn-link"
                    onClick={handleMarkAllNotificationsRead}
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="chatbot-empty-state">
                  <div className="chatbot-empty-icon">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                  <h4>All caught up!</h4>
                  <p>You have no notifications right now. Status updates and interview invites will appear here.</p>
                </div>
              ) : (
                <div className="chatbot-notifs-list">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`chatbot-notif-item ${n.is_read ? "is-read" : "is-unread"}`}
                      onClick={() => !n.is_read && handleMarkNotificationRead(n.id)}
                    >
                      <div className="chatbot-notif-indicator" />
                      <div className="chatbot-notif-content">
                        <div className="chatbot-notif-top">
                          <strong>{n.title}</strong>
                          <span className="chatbot-notif-time">{formatDate(n.created_at)}</span>
                        </div>
                        <p>{n.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </aside>
  );
}
