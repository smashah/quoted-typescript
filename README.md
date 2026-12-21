# Quoted TypeScript SDK

Use a service template to put a maintenance request, quote comparison or work order into your app. This package contains a dependency-free ESM fetch client, TypeScript declarations and the OpenAPI 3.1 document that generated the operations. Use current Node, Bun or a Worker. The generated method names match operationId in openapi.json.

## Install

Install the pinned GitHub release using npm.

```sh
npm install https://github.com/smashah/quoted-typescript/releases/download/v0.1.0/quoted-studio-sdk-0.1.0.tgz
```

You can also [download the archive from Quoted](https://quoted.studio/sdk/quoted-studio-sdk-0.1.0.tgz) and run `npm install ./quoted-studio-sdk-0.1.0.tgz`.

## Read before writing

```ts
import { createQuoted } from "@quoted-studio/sdk";

const quoted = createQuoted();
const results = await quoted.listServices({ query: { q: "tap", limit: 5 } });
const template = await quoted.getTemplate({ path: { service: "leaking-tap-repair" } });
console.log(results.data, template.intake_questions);
```

Use public reads to render fields before asking for credentials. Check the [running API contract](https://api.quoted.studio/v1/openapi.json) for operation availability on your deployment. The package snapshot includes features that may still be awaiting release.

## Create a sandbox request after review

```ts
import { createQuoted, isQuotedError, type Input } from "@quoted-studio/sdk";

const token = process.env.QUOTED_SANDBOX_KEY;
if (!token?.startsWith("qk_test_")) throw new Error("Set a sandbox key on the server.");
const quoted = createQuoted({ token });

export async function requestAfterReview(
  body: Input<"createQuoteRequest">["body"],
  savedActionId: string,
) {
  try {
    return await quoted.createQuoteRequest({
      headers: { "Idempotency-Key": savedActionId },
      body,
    });
  } catch (error) {
    if (isQuotedError(error) && error.status === 422) return { needsReview: error.problem };
    throw error;
  }
}
```

Pass `path`, `query`, `headers`, `body` and an optional abort `signal` as one object. The SDK returns the successful body. HTTP failures expose a status, problem, request ID and Retry-After value. Network and cancellation errors pass through. The SDK never automatically retries. Persist the action ID before sending and reuse it with identical inputs on a transport retry. Generate a new ID for a new decision.

## Follow later offers

```ts
const batch = await quoted.replayEvents({ query: { since: savedCursor, limit: 50 } });
for (const event of batch.data) await processOnce(event);
await saveCursor(batch.cursor);
```

Provide your own durable processOnce and saveCursor functions. Continue immediately when next_cursor is present. Both quotes:read and jobs:read are required. Demand MCP subscriptions are a separate consented callback protocol. See [event delivery](https://quoted.studio/docs/webhooks) and [MCP](https://quoted.studio/mcp).

## Authentication and releases

Use a server-side token callback for rotating live access tokens. API secrets stay out of browsers. Use issueAccessToken with form fields. authorizeDelegation returns a navigation URL for the user's browser. It never follows the redirect. Pass an explicit baseUrl including /v1 for another HTTPS environment.

To regenerate from the pinned contract, run `pnpm run generate:client` with Bun and pnpm installed. Run `npm test` with Node 22 or later. The tests use local transports and never contact a supplier.

## Build with an assistant

Start with [the Quoted integration prompt](https://quoted.studio/integration-prompt.txt). To build the whole journey, follow the [property maintenance example](https://quoted.studio/docs/work-orders). [Join the developer pilot](https://quoted.studio/developers?from=github#waitlist) for sandbox access requests.
