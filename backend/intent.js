// backend/intent.js
// Simple rule-based intent detection for smalltalk, recommend, info, clarify
function detectIntent(message) {
  if (!message) return { intent: "smalltalk", confidence: 1 };

  const m = message.toLowerCase().trim();

  // small talk / greetings
  const smalltalkPatterns = [
    /\bhi\b/, /\bhello\b/, /\bhey\b/, /\bgood (morning|evening|afternoon)\b/,
    /\bhow are you\b/, /\bwhat's up\b/, /\bhiya\b/, /\bhey there\b/, /\bthank(s| you)\b/
  ];
  for (const p of smalltalkPatterns) if (p.test(m)) return { intent: "smalltalk", confidence: 0.95 };

  // explicit recommendations / cravings
  const recommendPatterns = [
    /\b(what should i eat|recommend|suggest.*(food|place|restaurant))/,
    /\b(something (cheesy|spicy|sweet|healthy|cheap|filling|comfort).*)/,
    /\b(i want to eat|i'm craving|i want|craving|i want food|i want something)\b/,
    /\b(surprise me|suggest something|i don't know what to eat)\b/
  ];
  for (const p of recommendPatterns) if (p.test(m)) return { intent: "recommend", confidence: 0.98 };

  // info queries (about a place: hours, menu, address, rating)
  const infoPatterns = [
    /\b(hours|menu|price|cost|location|address|phone|reviews|rating|open)\b/,
    /\b(tell me about|info on|details of|what is the address of|where is)\b/
  ];
  for (const p of infoPatterns) if (p.test(m)) return { intent: "info", confidence: 0.9 };

  // Mood-only (like "i'm sad") — treat as clarify by default (ask permission) to avoid auto-suggesting
  const moodPatterns = [/\b(sad|tired|stressed|bored|angry|upset|depressed|lonely)\b/];
  for (const p of moodPatterns) if (p.test(m)) return { intent: "clarify", confidence: 0.75 };

  // Food keywords (pizza, burger, thali, biryani...) -> recommend
  const foodKeywords = ["pizza","burger","noodles","sushi","thali","biryani","dosa","pasta","chai","coffee","ramen","sandwich","burger"];
  for (const k of foodKeywords) if (m.includes(k)) return { intent: "recommend", confidence: 0.9 };

  // Short casual messages -> smalltalk
  if (m.split(/\s+/).length <= 3) return { intent: "smalltalk", confidence: 0.6 };

  // Default: ask to clarify
  return { intent: "clarify", confidence: 0.5 };
}

module.exports = detectIntent;
