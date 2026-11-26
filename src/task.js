// The problem we solve: triage customer support tickets.
// Given free text, return { category, priority, summary }.
//
// A 0.5B model is weak at deciding several things in one prompt, so the task is split
// into focused steps. Each step asks for ONE field, with its own rules and examples.
// The examples are deliberately different from the eval tickets in data/tickets.json.

export const CATEGORIES = ["billing", "technical", "account", "shipping", "other"];
export const PRIORITIES = ["low", "medium", "high"];

export const STEPS = [
  {
    key: "category",
    allowed: CATEGORIES,
    prompt: `You sort customer support tickets into ONE category.
Categories:
- billing: payments, charges, refunds, invoices, receipts, prices, discounts, coupons
- technical: bugs, errors, crashes, app or website down or slow, features not working
- account: login, password, sign-in, email address change, hacked account, profile, delete account
- shipping: delivery, parcel, tracking, courier, wrong item received, damaged item
- other: feature ideas, compliments, partnerships, general feedback

Examples:
Ticket: "My card was declined but the money left my bank." -> {"category": "billing"}
Ticket: "Do you have a coupon for first-time buyers?" -> {"category": "billing"}
Ticket: "The search bar returns no results for any word." -> {"category": "technical"}
Ticket: "I can't sign in, it says my username does not exist." -> {"category": "account"}
Ticket: "I want to update my phone number on my profile." -> {"category": "account"}
Ticket: "The courier left my package at the wrong house." -> {"category": "shipping"}
Ticket: "My shoes came in size 9 instead of size 10." -> {"category": "shipping"}
Ticket: "Love the new design, keep it up!" -> {"category": "other"}
Ticket: "Could you add an option to export to PDF?" -> {"category": "other"}

Reply with ONLY {"category": "<one of: ${CATEGORIES.join(", ")}>"}.`,
  },
  {
    key: "priority",
    allowed: PRIORITIES,
    prompt: `You decide how urgent a customer support ticket is.
Priorities:
- high: customer lost money, cannot use the service at all, account security risk, or item arrived broken
- medium: something is wrong or late, but the customer can still work around it
- low: a question, a request for information, feedback or a feature idea

Examples:
Ticket: "My card was charged but the order was never created." -> {"priority": "high"}
Ticket: "Nobody can log in, the whole site shows an error." -> {"priority": "high"}
Ticket: "I got an email saying my password changed, but I didn't change it." -> {"priority": "high"}
Ticket: "The mug arrived shattered." -> {"priority": "high"}
Ticket: "The delivery is two days late." -> {"priority": "medium"}
Ticket: "The filter button doesn't work, but I can scroll instead." -> {"priority": "medium"}
Ticket: "What are your opening hours?" -> {"priority": "low"}
Ticket: "How can I download my receipts?" -> {"priority": "low"}
Ticket: "A calendar view would be nice." -> {"priority": "low"}

Reply with ONLY {"priority": "<one of: ${PRIORITIES.join(", ")}>"}.`,
  },
  {
    key: "summary",
    allowed: null,
    prompt: `Summarise the customer's support ticket in one short sentence of at most 15 words.
Reply with ONLY {"summary": "<sentence>"}.`,
  },
];

/** Validate one step's answer. Returns a list of problems (empty = valid). */
export function validateField(step, value) {
  if (step.allowed) {
    return step.allowed.includes(value)
      ? []
      : [`"${step.key}" must be one of ${step.allowed.join(", ")} (got ${JSON.stringify(value)}).`];
  }
  if (typeof value !== "string" || value.trim() === "") return [`"${step.key}" must be a non-empty string.`];
  if (value.split(/\s+/).length > 25) return [`"${step.key}" is too long; keep it under 15 words.`];
  return [];
}

/** Validate a whole triage answer (used by the eval to score the baseline). */
export function validate(answer) {
  if (typeof answer !== "object" || answer === null) return ["The answer must be a JSON object."];
  return STEPS.flatMap((step) => validateField(step, answer[step.key]));
}

/** Normalise harmless variations ("Billing ", "HIGH") before validating. */
export function normalise(answer) {
  if (typeof answer !== "object" || answer === null) return answer;
  const clean = { ...answer };
  for (const key of ["category", "priority"]) {
    if (typeof clean[key] === "string") clean[key] = clean[key].trim().toLowerCase();
  }
  return clean;
}
