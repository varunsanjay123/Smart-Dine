function detectMood(message) {
  message = message.toLowerCase();

  if (message.includes("sad") || message.includes("bad day") || message.includes("upset")) {
    return "sad";
  }
  if (message.includes("headache") || message.includes("tired") || message.includes("stress")) {
    return "tired";
  }
  if (message.includes("angry") || message.includes("irritated")) {
    return "angry";
  }
  if (message.includes("bored") || message.includes("nothing to do")) {
    return "bored";
  }

  return "normal";
}

module.exports = detectMood;
