import { operations } from "./operations.js";

const empty = (value) => value == null || value === "";

function append(params, values) {
  for (const [name, value] of Object.entries(values ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item != null) params.append(name, String(item));
    }
  }
}

function route(path, values) {
  return path.replace(/\{([^}]+)\}/g, (_, key) => {
    const value = values?.[key];
    if (empty(value) || value === "." || value === "..")
      throw new TypeError("Invalid path parameter " + key);
    return encodeURIComponent(String(value));
  });
}

export function isQuotedError(error) {
  return (
    error instanceof Error &&
    error.name === "QuotedError" &&
    Number.isInteger(error.status)
  );
}

async function read(response) {
  const raw = await response.text();
  let data;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      if (response.ok) throw new Error("Expected JSON from the Quoted API.");
    }
  }
  if (response.ok) return data;
  const problem = data && typeof data === "object" ? data : {};
  throw Object.assign(
    new Error(
      problem.detail ??
        problem.error_description ??
        problem.title ??
        "Quoted API error " + response.status
    ),
    {
      name: "QuotedError",
      status: response.status,
      problem,
      requestId: response.headers.get("x-request-id"),
      retryAfter: response.headers.get("retry-after"),
    }
  );
}

export function createQuoted({
  token,
  baseUrl = "https://api.quoted.studio/v1",
  fetch: send = globalThis.fetch,
} = {}) {
  const base = new URL(baseUrl);
  if (
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !(
      base.protocol === "https:" ||
      (base.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
    )
  ) {
    throw new TypeError(
      "Use an HTTPS API base or local development URL without credentials, query or fragment."
    );
  }
  if (token && typeof window !== "undefined")
    throw new Error("Use authenticated Quoted calls on your server.");
  const root = base.href.replace(/\/+$/, "");
  return Object.freeze(
    Object.fromEntries(
      Object.entries(operations).map(([name, op]) => [
        name,
        async ({ path, query, headers: supplied, body, signal } = {}) => {
          const headers = new Headers({
            Accept: "application/json, application/problem+json",
          });
          const input = new Headers(supplied);
          for (const h of op.headers)
            if (input.has(h)) headers.set(h, input.get(h));
          for (const [where, key] of op.mandatory) {
            const value =
              where === "header"
                ? headers.get(key)
                : where === "path"
                  ? path?.[key]
                  : query?.[key];
            if (empty(value))
              throw new TypeError("Missing " + where + " parameter " + key);
          }
          const url = new URL(root + route(op.path, path));
          append(url.searchParams, query);
          // An OAuth authorization request starts a browser navigation. A fetch
          // following this redirect would lose the user's interactive approval.
          if (name === "authorizeDelegation") return url.href;
          if (op.bearer) {
            const credential =
              typeof token === "function" ? await token() : token;
            if (credential)
              headers.set("Authorization", "Bearer " + credential);
            else if (op.bearer === "required")
              throw new TypeError(name + " requires a server-side token.");
          }
          if (op.required && body == null)
            throw new TypeError(name + " requires a body.");
          let payload;
          if (body !== undefined) {
            if (!op.content)
              throw new TypeError(name + " does not take a body.");
            headers.set("Content-Type", op.content);
            if (op.content === "application/x-www-form-urlencoded") {
              payload = new URLSearchParams();
              append(payload, body);
            } else payload = JSON.stringify(body);
          }
          const response = await send(url, {
            method: op.method,
            headers,
            body: payload,
            signal,
            redirect: "manual",
            credentials: "omit",
            cache: "no-store",
          });
          if (
            response.type === "opaqueredirect" ||
            (response.status >= 300 && response.status < 400)
          ) {
            throw new TypeError("Quoted API redirects are not allowed.");
          }
          return read(response);
        },
      ])
    )
  );
}
