// frontend/src/App.jsx
import { useState, useRef, useEffect } from "react";
import axios from "axios";

const BOT_NAME = "ChefRavi"; // change this to whatever name you want

// generate a session id, prefer crypto.randomUUID if available
function getOrCreateSessionId() {
  let sid = localStorage.getItem("smartdine_sessionId");
  if (!sid) {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      sid = crypto.randomUUID();
    } else {
      // fallback simple UUID-like generator
      sid = 'sd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,9);
    }
    localStorage.setItem("smartdine_sessionId", sid);
  }
  return sid;
}

function App() {
  const sessionId = getOrCreateSessionId();
  const [messages, setMessages] = useState([
    { sender: "bot", text: `Hi! I'm ${BOT_NAME} 🤖🍽️ Tell me how you're feeling or what you're craving!` }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const chatRef = useRef(null);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userText = input.trim();
    const newMessage = { sender: "user", text: userText };
    setMessages(prev => [...prev, newMessage]);
    setInput("");
    setLoading(true);

    try {
      const response = await axios.post("http://localhost:5000/chat", {
        message: userText,
        sessionId
      }, { timeout: 20000 });

      const botReply = {
        sender: "bot",
        text: response.data.reply,
      };
      setMessages(prev => [...prev, botReply]);
    } catch (error) {
      setMessages(prev => [...prev, { sender: "bot", text: "Error contacting backend." }]);
    } finally {
      setLoading(false);
    }
  };

  const surpriseMe = async () => {
    if (loading) return;
    setLoading(true);
    try {
      // include sessionId so server can use context if needed
      const response = await axios.get("http://localhost:5000/surprise", {
        params: { sessionId }
      });

      const place = response.data.restaurant;
      setMessages(prev => [
        ...prev,
        { sender: "bot", text: `🎉 Surprise Recommendation! Try ${place.name}. They serve ${place.best_dish || "great food"}.` }
      ]);
    } catch (error) {
      setMessages(prev => [...prev, { sender: "bot", text: "Unable to fetch surprise suggestion." }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") sendMessage();
  };

  return (
    <div style={styles.container}>
      <h2 style={styles.header}>{BOT_NAME} — SmartDine Chatbot 🤖🍕</h2>

      <div style={styles.chatBox} ref={chatRef}>
        {messages.map((msg, index) => (
          <div
            key={index}
            style={{
              ...styles.message,
              alignSelf: msg.sender === "user" ? "flex-end" : "flex-start",
              backgroundColor: msg.sender === "user" ? "#4CAF50" : "#EEEEEE",
              color: msg.sender === "user" ? "#fff" : "#000",
            }}
          >
            {msg.text}
          </div>
        ))}

        {loading && (
          <div style={{ ...styles.message, alignSelf: "flex-start", fontStyle: "italic" }}>
            {BOT_NAME} is thinking...
          </div>
        )}
      </div>

      <div style={styles.inputArea}>
        <input
          style={styles.input}
          placeholder="Type your message here..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
        />
        <button style={styles.sendButton} onClick={sendMessage} disabled={loading}>
          {loading ? "Sending..." : "Send"}
        </button>
      </div>

      <button style={styles.surpriseButton} onClick={surpriseMe} disabled={loading}>
        🎉 Surprise Me
      </button>
    </div>
  );
}

const styles = {
  container: {
    maxWidth: "600px",
    margin: "0 auto",
    padding: "20px",
    fontFamily: "Arial",
  },
  header: {
    textAlign: "center",
    marginBottom: "20px",
  },
  chatBox: {
    border: "1px solid #ccc",
    borderRadius: "10px",
    height: "500px",
    padding: "10px",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    backgroundColor: "#fafafa",
  },
  message: {
    maxWidth: "70%",
    padding: "10px",
    borderRadius: "10px",
    fontSize: "15px",
    lineHeight: "1.4",
  },
  inputArea: {
    display: "flex",
    gap: "10px",
    marginTop: "15px",
  },
  input: {
    flex: 1,
    padding: "10px",
    borderRadius: "5px",
    border: "1px solid #aaa",
    fontSize: "16px",
  },
  sendButton: {
    padding: "10px 20px",
    backgroundColor: "#4CAF50",
    color: "#fff",
    border: "none",
    borderRadius: "5px",
    cursor: "pointer",
  },
  surpriseButton: {
    marginTop: "15px",
    width: "100%",
    padding: "12px",
    backgroundColor: "#f39c12",
    color: "#fff",
    fontSize: "16px",
    border: "none",
    borderRadius: "5px",
    cursor: "pointer",
  },
};

export default App;
