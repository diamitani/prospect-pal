/** Shared helpers for /api/connections and /api/n8n route handlers. Server-only. */
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-supabase";
import { ConnectionsSetupError, connectionsSetupError } from "./vault";

/** Signed-in user id, or null. Never throws (missing Supabase env => null). */
export async function requireSessionUserId(): Promise<string | null> {
  try {
    const session = await getSession();
    return session?.id ?? null;
  } catch {
    return null;
  }
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Unauthorized — sign in to manage connections." }, { status: 401 });
}

/** 503 with the exact setup message when the vault env is absent, else null. */
export function vaultSetupResponse(): NextResponse | null {
  const setupError = connectionsSetupError();
  if (!setupError) return null;
  return NextResponse.json(
    { configured: false, error: setupError },
    { status: 503 }
  );
}

/** Map a thrown error to an honest JSON response; never includes secrets. */
export function connectionErrorResponse(err: unknown): NextResponse {
  if (err instanceof ConnectionsSetupError) {
    return NextResponse.json({ configured: false, error: err.message }, { status: 503 });
  }
  const message = err instanceof Error ? err.message : "Unexpected error";
  // SSRF / validation messages from assertSafeInstanceUrl and friends are
  // written for users; DB errors from the store are prefixed accordingly.
  const isValidation = /instance URL|required|must not|not allowed|Invalid/i.test(message);
  return NextResponse.json({ error: message }, { status: isValidation ? 400 : 500 });
}

export async function readJsonBody<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
