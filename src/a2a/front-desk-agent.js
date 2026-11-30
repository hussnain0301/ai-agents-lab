// Front Desk Agent: receives a customer complaint, delegates triage to the Triage Agent over A2A,
// then decides which team gets the ticket and drafts a reply to the customer.
//
// Run:  npm run a2a:frontdesk -- "My parcel arrived broken"
// (start the Triage Agent first with `npm run a2a:triage`)
import { fileURLToPath } from "node:url";
import { fetchAgentCard, sendMessage, textMessage } from "./protocol.js";

export const TRIAGE_AGENT_URL = process.env.TRIAGE_AGENT_URL ?? "http://localhost:4001/";

const TEAMS = {
  billing: "Finance team",
  technical: "Engineering on-call",
  account: "Account security team",
  shipping: "Logistics team",
  other: "Customer success",
};
const RESPONSE_TIMES = { high: "within 1 hour", medium: "within 24 hours", low: "within 3 days" };

/** Front desk's own logic: turn the triage result into a routing decision and a customer reply. */
export function decide({ category, priority, summary }) {
  const team = TEAMS[category] ?? TEAMS.other;
  const eta = RESPONSE_TIMES[priority] ?? RESPONSE_TIMES.medium;
  return {
    team,
    customerReply: `Thanks for reaching out. We've passed your request to our ${team}, who will get back to you ${eta}.`,
    internalNote: `[${priority.toUpperCase()}] ${summary}`,
  };
}

/** Handle one complaint end to end. */
export async function handleComplaint(complaint, triageUrl = TRIAGE_AGENT_URL) {
  // 1. Discover: read the other agent's card to learn who it is and where to send work.
  const card = await fetchAgentCard(triageUrl);

  // 2. Delegate: send the complaint as an A2A message.
  const task = await sendMessage(card.url, textMessage(complaint));
  if (task.status?.state !== "completed") {
    const reason = task.status?.message?.parts?.[0]?.text ?? task.status?.state;
    throw new Error(`${card.name} could not triage the ticket: ${reason}`);
  }

  // 3. Use the result: read the structured artifact and act on it.
  const triage = task.artifacts[0].parts.find((p) => p.kind === "data").data;
  return { delegatedTo: card.name, taskId: task.id, triage, ...decide(triage) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const complaint = process.argv.slice(2).join(" ").trim();
  if (!complaint) {
    console.error('Usage: npm run a2a:frontdesk -- "<customer complaint>"');
    process.exit(1);
  }
  try {
    console.log(JSON.stringify(await handleComplaint(complaint), null, 2));
  } catch (err) {
    console.error(`Front Desk Agent: ${err.message}`);
    if (err.cause?.code === "ECONNREFUSED") console.error("Is the Triage Agent running? Start it with: npm run a2a:triage");
    process.exit(1);
  }
}
