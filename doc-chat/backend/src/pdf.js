// Step 0: get plain text out of the uploaded file, page by page (pages are kept for citations).
export async function extractPages(data, filename = "") {
  if (/\.(txt|md)$/i.test(filename)) return [{ page: 1, text: Buffer.from(data).toString("utf8") }];
  if (!/\.pdf$/i.test(filename)) throw new Error("Upload a PDF, .txt or .md file.");

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      const text = content.items.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("");
      pages.push({ page: n, text });
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}
