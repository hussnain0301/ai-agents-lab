// Step 1 of RAG: cut each page into small overlapping pieces ("chunks").
// Small pieces make search precise; the overlap stops an idea being cut in half at a boundary.

export function chunkPages(pages, { size = 800, overlap = 150 } = {}) {
  const chunks = [];
  for (const { page, text } of pages) {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    splitText(clean, size, overlap).forEach((piece, i) => chunks.push({ id: `p${page}-${i + 1}`, page, text: piece }));
  }
  return chunks;
}

function splitText(text, size, overlap) {
  if (text.length <= size) return [text];
  const words = text.split(" ").map((w) => w.slice(0, size - overlap - 1)); // guard against giant "words"
  const pieces = [];
  let current = [];
  let length = 0; // length of current.join(" ")

  for (const word of words) {
    if (current.length && length + 1 + word.length > size) {
      pieces.push(current.join(" "));
      // Start the next piece with the last few words of this one (up to `overlap` characters).
      const tail = [];
      let tailLength = 0;
      for (let i = current.length - 1; i >= 0; i--) {
        const extra = current[i].length + (tail.length ? 1 : 0);
        if (tailLength + extra > overlap) break;
        tail.unshift(current[i]);
        tailLength += extra;
      }
      current = tail;
      length = tailLength;
    }
    length += (current.length ? 1 : 0) + word.length;
    current.push(word);
  }
  if (current.length) pieces.push(current.join(" "));
  return pieces;
}
