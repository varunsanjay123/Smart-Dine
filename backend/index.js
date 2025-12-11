// backend/index.js
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const detectMood = require("./mood"); // still useful for grounding recommendations
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const BOT_NAME = "ChefRavi";
const OUT_OF_SCOPE_TOKEN = "OUT_OF_SCOPE";

// load restaurants
let restaurants = [];
try {
  const dataPath = path.join(__dirname, "..", "restaurants.json");
  const raw = fs.readFileSync(dataPath, "utf-8");
  restaurants = JSON.parse(raw).map(r => ({
    ...r,
    tags: Array.isArray(r.tags) ? r.tags.map(t => String(t).toLowerCase()) : [],
    cuisine: (r.cuisine || "").toLowerCase(),
    name: r.name || "Unnamed place",
    best_dish: r.best_dish || ""
  }));
  console.log(`Loaded ${restaurants.length} restaurants`);
} catch (e) {
  console.error("Failed to load restaurants.json:", e.message);
}

// ---------- Helpers ----------
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function shortlistForQuery(userMessage, mood) {
  const q = (userMessage || "").toLowerCase();
  const keywords = ["cheesy","cheap","filling","comfort","spicy","sweet","quick","healthy","vegetarian","vegan","fried","grill"];
  const scored = restaurants.map(r => {
    let score = 0;
    r.tags.forEach(tag => { if (q.includes(tag)) score += 3; });
    if (r.cuisine && q.includes(r.cuisine)) score += 2;
    keywords.forEach(k => { if (q.includes(k)) score += 1; });
    if (["sad","tired"].includes(mood)) {
      if (r.tags.includes("comfort") || r.tags.includes("filling") || r.tags.includes("cheap")) score += 2;
    }
    return { r, score };
  });
  const top = scored.sort((a,b) => b.score - a.score).slice(0, 5).map(x => x.r);
  return top.length ? top : restaurants.slice(0, Math.min(5, restaurants.length));
}

// Strict JSON classification via LLM
async function classifyWithLLM(userMessage, sessionContext = {}) {
  if (!process.env.GEMINI_API_KEY) return null;

  // Few-shot examples and strict JSON instruction
  const prompt = `
You are ${BOT_NAME}, a friendly food and mood assistant. CLASSIFY the user's message and return ONLY one valid JSON object (no explanations).
The JSON MUST have these keys:
- "intent": one of ["smalltalk","recommend","info","clarify","out_of_scope"]
- "confidence": number between 0.0 and 1.0
- "entities": object, may include "restaurant_name" if detected (string or empty)
- "smalltalk_reply": optional string (a short 1-2 sentence reply) to use immediately if intent === "smalltalk"
- "note": optional short string for debug

Examples (return exactly this format):

User: "hi there"
{"intent":"smalltalk","confidence":0.95,"entities":{"restaurant_name":""},"smalltalk_reply":"Hey! I'm ChefRavi — tell me what you're craving or how you're feeling!"}

User: "tell me about Sharma's Dhaba"
{"intent":"info","confidence":0.98,"entities":{"restaurant_name":"Sharma's Dhaba"}}

User: "i'm so tired, any comfort food suggestions?"
{"intent":"recommend","confidence":0.96,"entities":{"restaurant_name":""}}

User: "what's the best treatment for depression?"
{"intent":"out_of_scope","confidence":0.99,"entities":{}}

User message: "${userMessage}"
Respond with a single JSON object now.
`;

  try {
    const resp = await axios.post(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + process.env.GEMINI_API_KEY,
      { contents: [{ parts: [{ text: prompt }] }] },
      { timeout: 15000 }
    );

    const raw = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    // try to extract JSON from the response robustly:
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn("Classification LLM did not return JSON:", raw);
      return null;
    }
    const jsonStr = jsonMatch[0];
    const parsed = JSON.parse(jsonStr);
    return parsed;
  } catch (err) {
    console.error("Classification error:", err?.response?.data || err.message);
    return null;
  }
}

// LLM to craft final recommendation (grounded using shortlist)
async function craftRecommendationWithLLM(userMessage, mood, shortlist) {
  if (!process.env.GEMINI_API_KEY) {
    return null;
  }

  const prompt = `
You are ${BOT_NAME}, a warm, friendly food assistant. User message: "${userMessage}".
Detected mood: "${mood}".
Shortlist (use facts from these to explain why you recommend):
${JSON.stringify(shortlist, null, 2)}

Task:
1) If mood is sad/tired, start with one short empathetic sentence.
2) Recommend ONE restaurant from the shortlist.
3) Explain in 1-2 sentences why the restaurant matches the user's craving/mood (use facts present in the shortlist JSON).
4) Keep the tone warm and concise (2-3 short paragraphs max).

Respond with plain text (no JSON).
`;

  try {
    const resp = await axios.post(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + process.env.GEMINI_API_KEY,
      { contents: [{ parts: [{ text: prompt }] }] },
      { timeout: 15000 }
    );
    return resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (err) {
    console.error("Recommendation LLM error:", err?.response?.data || err.message);
    return null;
  }
}

// ---------- /chat route ----------
app.post("/chat", async (req, res) => {
  const userMessage = String(req.body?.message || "").trim();
  if (!userMessage) return res.status(400).json({ reply: "Please send a message." });

  // 1) Ask the LLM to classify and optionally provide a smalltalk reply
  const classification = await classifyWithLLM(userMessage);

  // If classification failed, fallback: minimal behavior to avoid blocking UX
  if (!classification) {
    // fallback: treat short messages as smalltalk, longer as clarify
    if (userMessage.split(/\s+/).length <= 3) {
      return res.json({ reply: "Hi! I'm ChefRavi — tell me what you're craving or how you're feeling." });
    } else {
      return res.json({ reply: "I couldn't analyze that. Do you want a food recommendation? If yes, say 'yes' or tell me what you're craving." });
    }
  }

  // 2) Handle out_of_scope
  if (classification.intent === "out_of_scope") {
    return res.json({
      reply: "Sorry — I can't help with that. If you'd like, I can suggest food options instead. Would you like a recommendation?"
    });
  }

  // 3) If LLM provided a smalltalk reply, use it immediately
  if (classification.intent === "smalltalk") {
    const reply = classification.smalltalk_reply || `Hi! I'm ${BOT_NAME} — tell me what you're craving or how you're feeling.`;
    return res.json({ reply });
  }

  // 4) Info intent: try to use the entity or ask for a restaurant name
  if (classification.intent === "info") {
    const name = (classification.entities && classification.entities.restaurant_name) ? classification.entities.restaurant_name.toLowerCase() : "";
    // Try to find a matching restaurant
    let found = null;
    if (name) found = restaurants.find(r => r.name && r.name.toLowerCase().includes(name));
    // If exact not found, try fuzzy substring search for any restaurant mentioned
    if (!found) {
      for (const r of restaurants) {
        if (userMessage.toLowerCase().includes((r.name || "").toLowerCase())) {
          found = r; break;
        }
      }
    }
    if (found) {
      const infoText = `${found.name} — cuisine: ${found.cuisine || "N/A"}. Best dish: ${found.best_dish || "N/A"}. Price: ${found.price_range || "N/A"}.`;
      return res.json({ reply: infoText });
    } else {
      return res.json({ reply: "Which restaurant would you like information about? Please include the name." });
    }
  }

  // 5) Recommend intent: compute shortlist locally, then ask LLM to choose and explain
  if (classification.intent === "recommend") {
    const mood = detectMood(userMessage);
    const shortlist = shortlistForQuery(userMessage, mood);
    // call LLM to craft final recommendation
    const recText = await craftRecommendationWithLLM(userMessage, mood, shortlist);
    if (recText) return res.json({ reply: recText });
    // fallback simple reply
    const fallback = `${["sad","tired"].includes(mood) ? "I hear you — that can be rough. " : ""}Try ${shortlist[0].name}. They serve ${shortlist[0].best_dish || "great food"} — a solid pick for now.`;
    return res.json({ reply: fallback });
  }

  // 6) Clarify intent: ask a short clarifying question (LLM could have suggested one; else canned)
  if (classification.intent === "clarify") {
    // You could ask LLM to craft a clarifying question; for now return a short canned prompt
    return res.json({ reply: "Do you want a food recommendation, or are you just sharing how you feel? If you'd like a suggestion, tell me what you're craving." });
  }

  // Default fallback
  return res.json({ reply: "Sorry, I couldn't understand that. Would you like a food recommendation? Tell me what you feel like." });
});

// surprise endpoint unchanged
app.get("/surprise", (req, res) => {
  if (!restaurants.length) return res.status(500).json({ error: "No restaurants available" });
  const random = restaurants[Math.floor(Math.random() * restaurants.length)];
  res.json({ restaurant: random });
});

app.listen(5000, () => console.log("Backend running on http://localhost:5000"));
