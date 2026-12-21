import type { operations } from "./schema.js";
export type { paths, components, operations } from "./schema.js";

export interface QuotedOptions {
  /** A server-side sandbox key or short-lived live token, without the Bearer prefix. */
  token?: string | (() => string | Promise<string>);
  /** Absolute API base, including /v1. */
  baseUrl?: string;
  fetch?: (url: URL, init: RequestInit) => Promise<Response>;
}

type Field<Key extends string, T, Required extends boolean> = [
  NonNullable<T>,
] extends [never]
  ? {}
  : Required extends true
    ? { [K in Key]: T }
    : { [K in Key]?: NonNullable<T> };
type Parts<T> = T extends { parameters: infer P }
  ? Field<"path", P extends { path: infer A } ? A : never, true> &
      Field<
        "query",
        P extends { query?: infer Q } ? Q : never,
        P extends { query: unknown } ? true : false
      > &
      Field<
        "headers",
        P extends { header?: infer H } ? H : never,
        P extends { header: unknown } ? true : false
      >
  : {};
type Payload<T> = T extends { content: infer C } ? C[keyof C] : never;
type Body<T> = T extends { requestBody?: infer R }
  ? Field<"body", Payload<R>, T extends { requestBody: unknown } ? true : false>
  : {};
type Success<R> = {
  [K in keyof R]: K extends string | number
    ? `${K}` extends `2${string}`
      ? [Payload<R[K]>] extends [never]
        ? void
        : Payload<R[K]>
      : never
    : never;
}[keyof R];

export type Operation = keyof operations;
export type Input<K extends Operation> = Parts<operations[K]> &
  Body<operations[K]> & { signal?: AbortSignal };
export type Output<K extends Operation> = K extends "authorizeDelegation"
  ? string
  : Success<operations[K]["responses"]>;
export type Quoted = {
  readonly [K in Operation]: (
    ...args: {} extends Input<K> ? [input?: Input<K>] : [input: Input<K>]
  ) => Promise<Output<K>>;
};
export interface QuotedError extends Error {
  name: "QuotedError";
  status: number;
  problem: {
    detail?: string;
    title?: string;
    type?: string;
    [key: string]: unknown;
  };
  requestId: string | null;
  retryAfter: string | null;
}
export declare function isQuotedError(error: unknown): error is QuotedError;
export declare function createQuoted(options?: QuotedOptions): Quoted;
