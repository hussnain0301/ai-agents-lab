// Calls the Vercel function directly with a fake req/res, the way Vercel invokes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../../api/triage.js";

function call(method, body) {
  const res = {
    statusCode: 200,
    headers: {},
    payload: undefined,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.payload = data; return this; },
  };
  handler({ method, body }, res);
  return res;
}

test("POST /api/triage labels a ticket", () => {
  const res = call("POST", { ticket: "My parcel arrived crushed and the glass is broken." });
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.category, "shipping");
  assert.equal(res.payload.priority, "high");
});

test("rejects bad input and wrong method", () => {
  assert.equal(call("POST", { ticket: "" }).statusCode, 400);
  assert.equal(call("POST", "not json").statusCode, 400);
  assert.equal(call("POST", undefined).statusCode, 400);
  const get = call("GET");
  assert.equal(get.statusCode, 405);
  assert.equal(get.headers.Allow, "POST");
});
