// Step 3 of RAG: find the chunks whose meaning is closest to the question.

// Cosine similarity: 1 = same direction (same meaning), 0 = unrelated.
export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function topK(queryVector, chunks, k = 4) {
  return chunks
    .map((chunk) => ({ ...chunk, score: cosine(queryVector, chunk.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
