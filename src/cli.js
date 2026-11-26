// Usage: npm run triage -- "My parcel never arrived and tracking hasn't updated in a week"
import { triage } from "./harness.js";
import { MODEL } from "./ollama.js";

const ticket = process.argv.slice(2).join(" ").trim();
if (!ticket) {
  console.error('Usage: npm run triage -- "<ticket text>"');
  process.exit(1);
}

const { trace, ...answer } = await triage(ticket);
console.log(`model: ${MODEL}`);
console.log(JSON.stringify(answer, null, 2));
if (process.env.TRACE) console.log(JSON.stringify(trace, null, 2));
