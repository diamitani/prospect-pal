/**
 * DB access for ppal_connections. Server-only.
 * All queries go through the service-role client with an explicit user_id
 * filter; RLS owner policies on the table are defense-in-depth.
 * Metadata queries never select encrypted_secret.
 */
import { createAdminClient } from "@/lib/supabase-admin";
import {
  ConnectionsSetupError,
  SERVICE_ROLE_SETUP_MESSAGE,
  connectionsSetupError,
  encryptSecret,
  type ConnectionProvider,
} from "./vault";

export type ConnectionStatus = "untested" | "ok" | "error";

export interface ConnectionMetadata {
  provider: ConnectionProvider;
  instanceUrl: string | null;
  status: ConnectionStatus;
  lastTestedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  hasSecret: true;
}

function requireAdmin() {
  const setupError = connectionsSetupError();
  if (setupError) throw new ConnectionsSetupError(setupError);
  const admin = createAdminClient();
  if (!admin) throw new ConnectionsSetupError(SERVICE_ROLE_SETUP_MESSAGE);
  return admin;
}

const METADATA_COLUMNS = "provider, instance_url, status, last_tested_at, created_at, updated_at";

function toMetadata(row: Record<string, unknown>): ConnectionMetadata {
  return {
    provider: row.provider as ConnectionProvider,
    instanceUrl: (row.instance_url as string | null) ?? null,
    status: (row.status as ConnectionStatus) ?? "untested",
    lastTestedAt: (row.last_tested_at as string | null) ?? null,
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
    hasSecret: true,
  };
}

export async function listConnections(userId: string): Promise<ConnectionMetadata[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("ppal_connections")
    .select(METADATA_COLUMNS)
    .eq("user_id", userId)
    .order("provider", { ascending: true });
  if (error) throw new Error(`Could not list connections: ${error.message}`);
  return (data ?? []).map((row) => toMetadata(row as Record<string, unknown>));
}

export async function getConnectionMetadata(
  userId: string,
  provider: ConnectionProvider
): Promise<ConnectionMetadata | null> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("ppal_connections")
    .select(METADATA_COLUMNS)
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw new Error(`Could not load connection: ${error.message}`);
  return data ? toMetadata(data as Record<string, unknown>) : null;
}

/**
 * Create or replace a connection. When `secret` is omitted/empty and a row
 * already exists, the stored secret is kept (instance-URL-only update);
 * otherwise a secret is required. Saving resets test status to untested.
 */
export async function upsertConnection(input: {
  userId: string;
  provider: ConnectionProvider;
  instanceUrl: string | null;
  secret?: string | null;
}): Promise<ConnectionMetadata> {
  const admin = requireAdmin();
  const existing = await getConnectionMetadata(input.userId, input.provider);
  const secret = input.secret?.trim() ? input.secret.trim() : null;
  if (!secret && !existing) {
    throw new Error(`An API key / secret is required to connect ${input.provider}.`);
  }

  const row: Record<string, unknown> = {
    user_id: input.userId,
    provider: input.provider,
    instance_url: input.instanceUrl,
    status: "untested",
    last_tested_at: null,
  };
  if (secret) row.encrypted_secret = encryptSecret(secret);

  if (existing) {
    const { data, error } = await admin
      .from("ppal_connections")
      .update(row)
      .eq("user_id", input.userId)
      .eq("provider", input.provider)
      .select(METADATA_COLUMNS)
      .single();
    if (error) throw new Error(`Could not save connection: ${error.message}`);
    return toMetadata(data as Record<string, unknown>);
  }

  const { data, error } = await admin
    .from("ppal_connections")
    .insert(row)
    .select(METADATA_COLUMNS)
    .single();
  if (error) throw new Error(`Could not save connection: ${error.message}`);
  return toMetadata(data as Record<string, unknown>);
}

export async function deleteConnection(
  userId: string,
  provider: ConnectionProvider
): Promise<boolean> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("ppal_connections")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider)
    .select("provider");
  if (error) throw new Error(`Could not delete connection: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function recordConnectionTest(
  userId: string,
  provider: ConnectionProvider,
  ok: boolean
): Promise<void> {
  const admin = requireAdmin();
  const { error } = await admin
    .from("ppal_connections")
    .update({ status: ok ? "ok" : "error", last_tested_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw new Error(`Could not record connection test: ${error.message}`);
}
