import { NextResponse } from "next/server";

import type { ApiErrorPayload } from "./types";

export function noStoreJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store");
  return NextResponse.json(body, { ...init, headers });
}

export function errorJson(code: string, message: string, status: number) {
  return noStoreJson({ error: { code, message } } satisfies ApiErrorPayload, {
    status,
  });
}
