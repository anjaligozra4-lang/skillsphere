import { useState } from "react";
import api from "../api";

export default function AiHiringCopilot({ onFeedback, onNavigate }) {
  const [messages, setMessages] = useState([
    {
      sender: "copilot",
      text: "Hello! I am your SkillSphere AI Hiring Copilot. I analyze your live candidate pipeline, assessment outcomes, scheduled interviews, and open offers in real time. How can I assist you today?",
      chips: [
        "Which candidates are best matched?",
        "Show upcoming interviews",
        "Which offers are awaiting acceptance?",
        "What recruiter tasks are overdue?",
      ],
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [loading, setLoading] = useState(false);

  const sendMessage = async (textToSend) => {
    const query = (textToSend || inputValue).trim();
    if (!query || loading) return;

    const userMsg = { sender: "user", text: query };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setLoading(true);

    try {
      const res = await api.post("/api/copilot/chat", { message: query });
      const copilotMsg = {
        sender: "copilot",
        text: res.data.reply || res.data.answer || res.data.message || "",
        chips: res.data.suggested_chips || [],
      };
      setMessages((prev) => [...prev, copilotMsg]);
    } catch (err) {
      const errMsg = {
        sender: "copilot",
        text: "Sorry, I encountered an issue querying the database. Please try again.",
        chips: ["Which candidates are best matched?", "Show upcoming interviews"],
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleChipClick = (chip) => {
    sendMessage(chip);
  };

  return (
    <section className="panel copilot-panel" id="recruiter-ai-copilot">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Enterprise Intelligence</span>
          <h2>AI Hiring Copilot</h2>
          <p className="small-meta">Grounded candidate matching, pipeline intelligence, and operational task analysis.</p>
        </div>
      </div>

      <div className="copilot-chat-container">
        <div className="copilot-messages-box">
          {messages.map((m, idx) => (
            <div className={`copilot-bubble-row ${m.sender}`} key={idx}>
              <div className="copilot-avatar">
                {m.sender === "copilot" ? "🤖" : "👤"}
              </div>
              <div className="copilot-bubble-content">
                <div className="copilot-bubble-text" style={{ whiteSpace: "pre-line" }}>
                  {m.text}
                </div>
                {m.chips && m.chips.length > 0 && (
                  <div className="copilot-chips-wrap">
                    {m.chips.map((chip, cIdx) => (
                      <button
                        type="button"
                        className="copilot-chip-btn"
                        key={cIdx}
                        onClick={() => handleChipClick(chip)}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="copilot-bubble-row copilot">
              <div className="copilot-avatar">🤖</div>
              <div className="copilot-bubble-content">
                <div className="copilot-typing-indicator">
                  <span></span><span></span><span></span>
                </div>
              </div>
            </div>
          )}
        </div>

        <form
          className="copilot-input-bar"
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
        >
          <input
            placeholder="Ask a question about candidates, interviews, offers, or tasks..."
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={loading}
          />
          <button type="submit" className="button button-small" disabled={loading || !inputValue.trim()}>
            Ask Copilot
          </button>
        </form>
      </div>
    </section>
  );
}
