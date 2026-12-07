// Rule-based ticket triage. No AI model here: free hosting has too little memory to run one,
// so the demo uses keyword rules that behave the same way from the outside.

export const CATEGORIES = ["billing", "technical", "account", "shipping", "other"];
export const PRIORITIES = ["low", "medium", "high"];

const CATEGORY_KEYWORDS = {
  billing: ["charge", "charged", "refund", "invoice", "payment", "paid", "pay", "price", "discount", "coupon", "bill", "subscription", "receipt", "card"],
  technical: ["error", "crash", "bug", "down", "slow", "not working", "broken page", "500", "loading", "won't load", "freezes", "app"],
  account: ["password", "login", "log in", "sign in", "account", "email address", "hacked", "username", "profile", "locked"],
  shipping: ["parcel", "package", "delivery", "delivered", "tracking", "courier", "shipping", "arrived", "wrong item", "damaged", "order never"],
};

const HIGH_WORDS = ["charged twice", "hacked", "someone logged", "can't", "cannot", "down", "broken", "crushed", "damaged", "lost", "urgent", "stolen", "never arrived", "not received", "refund"];
const LOW_WORDS = ["how do i", "how can i", "do you", "can i get", "would be great", "would be nice", "suggestion", "feature", "question", "?"];

const countMatches = (text, words) => words.filter((w) => text.includes(w)).length;

export const MAX_LENGTH = 2000;

/**
 * Check a request body and pull out the ticket. Shared by the local server and the Vercel function.
 * @returns {{ticket: string} | {error: string}}
 */
export function readTicket(body) {
  const ticket = typeof body?.ticket === "string" ? body.ticket.trim() : "";
  if (!ticket) return { error: "\"ticket\" must be a non-empty string" };
  if (ticket.length > MAX_LENGTH) return { error: `"ticket" must be at most ${MAX_LENGTH} characters` };
  return { ticket };
}

/**
 * Label a support ticket.
 * @param {string} ticket free text from the customer
 * @returns {{category: string, priority: string, summary: string, matched: string[]}}
 */
export function triage(ticket) {
  const text = ticket.toLowerCase();

  // Category: the one with the most keyword hits; "other" if nothing matches.
  let category = "other";
  let best = 0;
  for (const [name, words] of Object.entries(CATEGORY_KEYWORDS)) {
    const hits = countMatches(text, words);
    if (hits > best) {
      best = hits;
      category = name;
    }
  }

  // Priority: urgent words win over question words; otherwise medium.
  let priority = "medium";
  if (countMatches(text, HIGH_WORDS) > 0) priority = "high";
  else if (countMatches(text, LOW_WORDS) > 0) priority = "low";

  const matched = [...(CATEGORY_KEYWORDS[category] ?? []), ...HIGH_WORDS, ...LOW_WORDS].filter((w) => text.includes(w));

  return { category, priority, summary: summarise(ticket), matched: [...new Set(matched)] };
}

/** First sentence, trimmed to 15 words. */
function summarise(ticket) {
  const first = ticket.trim().split(/(?<=[.!?])\s+/)[0];
  const words = first.split(/\s+/);
  return words.length > 15 ? words.slice(0, 15).join(" ") + "…" : first;
}
