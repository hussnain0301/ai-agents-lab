import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPages } from "../src/pdf.js";

// Builds a tiny valid PDF with one line of text per page.
export function makePdf(pageTexts) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (const text of pageTexts) {
    const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const contentRef = objects.length;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentRef} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

test("extractPages reads each PDF page's text with its page number", async () => {
  const pages = await extractPages(makePdf(["Tokens are small pieces of text", "Temperature controls randomness"]), "notes.pdf");
  assert.deepEqual(pages.map((p) => p.page), [1, 2]);
  assert.match(pages[0].text, /Tokens are small pieces of text/);
  assert.match(pages[1].text, /Temperature controls randomness/);
});

test("extractPages treats .txt and .md files as one page of plain text", async () => {
  const pages = await extractPages(Buffer.from("# Notes\nKV cache saves memory."), "notes.md");
  assert.deepEqual(pages, [{ page: 1, text: "# Notes\nKV cache saves memory." }]);
});

test("extractPages rejects other file types", async () => {
  await assert.rejects(extractPages(Buffer.from("x"), "photo.png"), /PDF, .txt or .md/);
});
