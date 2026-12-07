// Vercel serverless function: Vercel turns this file into the endpoint POST /api/triage.
// It reuses the same rules as the local Node server in ../backend.
import { triage, readTicket } from "../backend/triage.js";

export default function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST with {\"ticket\": \"...\"}" });
  }
  // Vercel parses JSON bodies for us; a malformed body arrives as a string or undefined.
  const body = typeof req.body === "object" ? req.body : null;
  const input = readTicket(body);
  if (input.error) return res.status(400).json({ error: input.error });
  return res.status(200).json(triage(input.ticket));
}
