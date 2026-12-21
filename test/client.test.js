import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createQuoted, isQuotedError } from "../src/index.js";

test("every published operation is callable with the documented request path and verb", async () => {
  const contract = JSON.parse(
    readFileSync(new URL("../openapi.json", import.meta.url), "utf8")
  );
  const methods = [];
  for (const [route, verbs] of Object.entries(contract.paths)) {
    for (const [method, operation] of Object.entries(verbs)) {
      if (!operation.operationId) continue;
      const id = operation.operationId;
      methods.push(id);
      const args = { path: {}, query: {}, headers: {} };
      for (const field of operation.parameters ?? []) {
        const target = field.in === "header" ? "headers" : field.in;
        args[target][field.name] = "value";
      }
      if (operation.requestBody) args.body = {};
      let calls = 0;
      const client = createQuoted({
        token: "test",
        fetch: async (url, init) => {
          calls++;
          assert.equal(
            url.pathname,
            "/v1" + route.replaceAll(/\{[^}]+\}/g, "value"),
            id
          );
          assert.equal(init.method, method.toUpperCase(), id);
          assert.equal(init.redirect, "manual");
          if (
            operation.security?.some(
              (rule) =>
                rule.sandboxKey ||
                rule.delegatedAccess ||
                rule.clientCredentials
            )
          ) {
            assert.equal(init.headers.get("authorization"), "Bearer test", id);
          }
          return Response.json({ id });
        },
      });
      const result = await client[id](args);
      if (id === "authorizeDelegation") {
        assert.equal(calls, 0);
        assert.equal(new URL(result).pathname, "/v1/oauth/authorize");
      } else {
        assert.equal(calls, 1);
        assert.deepEqual(result, { id });
      }
    }
  }
  assert.deepEqual(Object.keys(createQuoted()).sort(), methods.sort());
});

test("encodes path and query values and preserves retry guidance", async () => {
  const client = createQuoted({
    fetch: async (url) => {
      assert.equal(url.pathname, "/v1/services/a%2Fb/template");
      return Response.json(
        { detail: "Slow down" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    },
  });
  await assert.rejects(
    client.getTemplate({ path: { service: "a/b" } }),
    (e) =>
      isQuotedError(e) &&
      e.status === 429 &&
      e.retryAfter === "60" &&
      e.problem.detail === "Slow down"
  );
  const publicClient = createQuoted({
    fetch: async (url, init) => {
      assert.equal(url.searchParams.get("q"), "a + b");
      assert.equal(init.headers.has("Authorization"), false);
      return Response.json({ data: [] });
    },
  });
  await publicClient.listServices({ query: { q: "a + b" } });
});

test("validates required input and authentication before sending a write", async () => {
  const client = createQuoted({
    fetch: () => assert.fail("unexpected request"),
  });
  await assert.rejects(
    client.createQuoteRequest({ body: {} }),
    /Idempotency-Key/
  );
  await assert.rejects(
    client.createQuoteRequest({
      headers: { "Idempotency-Key": "one" },
      body: {},
    }),
    /token/
  );
  await assert.rejects(
    client.getTemplate({ path: { service: ".." } }),
    /Invalid path/
  );
});

test("sends the confirmed body once and threads the event cursor", async () => {
  let calls = 0;
  const client = createQuoted({
    token: async () => "sandbox",
    fetch: async (url, init) => {
      if (calls++ === 0) {
        assert.equal(init.headers.get("Idempotency-Key"), "one");
        assert.deepEqual(JSON.parse(init.body), { lines: [] });
        return Response.json({ id: "request" });
      }
      assert.equal(url.searchParams.get("since"), "cursor=+");
      return Response.json({ cursor: "next", data: [] });
    },
  });
  await client.createQuoteRequest({
    body: { lines: [] },
    headers: { "Idempotency-Key": "one" },
  });
  assert.equal(
    (await client.replayEvents({ query: { since: "cursor=+" } })).cursor,
    "next"
  );
  assert.equal(calls, 2);
});

test("does not forward credentials on a redirect", async () => {
  let calls = 0;
  const client = createQuoted({
    token: "test",
    fetch: async (_, init) => {
      calls++;
      assert.equal(init.redirect, "manual");
      return Response.redirect("https://example.org/", 307);
    },
  });
  await assert.rejects(client.replayEvents(), /redirects are not allowed/);
  assert.equal(calls, 1);
});
