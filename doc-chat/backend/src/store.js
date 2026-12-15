// The vector database: LanceDB, embedded in this process and saved to a folder on disk,
// so uploaded documents survive a restart (Day 6 kept everything in memory).
//   documents table: one row per uploaded file
//   chunks table:    one row per chunk, with its vector, searched by cosine similarity
import { connect } from "@lancedb/lancedb";

const SAFE_ID = /^[\w-]{1,64}$/; // ids go into SQL filters, so only allow letters, digits, _ and -

export async function createStore(dir) {
  const db = await connect(dir);
  const tables = {};
  for (const name of ["documents", "chunks"]) {
    if ((await db.tableNames()).includes(name)) tables[name] = await db.openTable(name);
  }

  // One write at a time, so two uploads can't both try to create the same table.
  let queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn));

  async function append(name, rows) {
    if (tables[name]) await tables[name].add(rows);
    else tables[name] = await db.createTable(name, rows);
  }

  return {
    addDocument(doc, chunks) {
      return serial(async () => {
        const rows = chunks.map((c, i) => ({
          id: `${doc.id}-${i + 1}`, doc_id: doc.id, doc_name: doc.name, page: c.page, text: c.text, vector: c.vector,
        }));
        await append("chunks", rows); // chunks first: a listed document always has its chunks
        await append("documents", [{
          id: doc.id, name: doc.name, pages: doc.pages, chunks: chunks.length, created_at: doc.createdAt ?? new Date().toISOString(),
        }]);
      });
    },

    async listDocuments() {
      if (!tables.documents) return [];
      const rows = await tables.documents.query().toArray();
      return rows
        .map((r) => ({ id: r.id, name: r.name, pages: Number(r.pages), chunks: Number(r.chunks), createdAt: r.created_at }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
    },

    deleteDocument(id) {
      return serial(async () => {
        if (!SAFE_ID.test(id) || !tables.documents) return false;
        if (!(await tables.documents.countRows(`id = '${id}'`))) return false;
        if (tables.chunks) await tables.chunks.delete(`doc_id = '${id}'`);
        await tables.documents.delete(`id = '${id}'`);
        return true;
      });
    },

    // Nearest chunks to the question's vector. score = cosine similarity (1 = same meaning).
    async search(vector, { k = 4, docId } = {}) {
      if (!tables.chunks) return [];
      let query = tables.chunks.search(vector).distanceType("cosine").limit(k);
      if (docId !== undefined) {
        if (!SAFE_ID.test(docId)) return [];
        query = query.where(`doc_id = '${docId}'`);
      }
      const rows = await query.toArray();
      return rows.map((r) => ({
        docId: r.doc_id, docName: r.doc_name, page: Number(r.page), text: r.text, score: 1 - r._distance,
      }));
    },
  };
}
