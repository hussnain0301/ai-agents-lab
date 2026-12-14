// Chat with a document from the terminal.
//   node cli.js notes.pdf "What is a token?"   -> one answer
//   node cli.js notes.pdf                      -> keep asking (empty line to quit)
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { createInterface } from "node:readline/promises";
import { extractPages } from "./src/pdf.js";
import { createRag } from "./src/rag.js";

const [file, question] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node cli.js <file.pdf|.txt|.md> ["question"]');
  process.exit(1);
}

const rag = createRag();
const pages = await extractPages(await readFile(file), basename(file));
const started = Date.now();
const index = await rag.index(pages);
console.error(`Indexed ${index.length} chunks from ${pages.length} page(s) in ${((Date.now() - started) / 1000).toFixed(1)}s`);

async function answer(q) {
  const { answer, sources } = await rag.ask(index, q);
  console.log(`\n${answer}`);
  sources.forEach((s, i) => console.log(`  [${i + 1}] page ${s.page} (match ${s.score.toFixed(2)}): ${s.text.slice(0, 90)}...`));
}

if (question) {
  await answer(question);
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for (;;) {
    const q = (await rl.question("\nAsk (empty to quit): ")).trim();
    if (!q) break;
    await answer(q);
  }
  rl.close();
}
