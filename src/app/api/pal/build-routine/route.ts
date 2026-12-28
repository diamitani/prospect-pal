/**
 * POST /api/pal/build-routine
 *
 * Production backend Prospect PAL Generator.
 * Compiles custom outbound workflows, tailored PAS copy, CRM shields, and
 * agent skills.
 *
 * LLM BYOK: PAS copy is generated with a real LLM call when a key is
 * available — first a one-off key sent in this request body
 * ({ llm: { provider, apiKey, model? } }, used once, never stored or
 * echoed), otherwise the user's saved LLM connection from the vault
 * (anthropic / openai / openrouter, selected provider first). With no key
 * the generator returns labeled template copy.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  generateProspectPalRoutine,
  llmProviderForEngine,
  type GeneratorIntake,
  type LlmGenerationOptions,
  type LlmProvider,
  type SectionToolSelection,
} from "@/lib/prospect-pal-generator";
import { requireUser } from "@/lib/harness/auth";
import { getConnectionSecret } from "@/lib/connections/vault";

export const runtime = "nodejs";
export const maxDuration = 60;

const LLM_PROVIDERS: LlmProvider[] = ["anthropic", "openai", "openrouter"];

function isLlmProvider(v: unknown): v is LlmProvider {
  return typeof v === "string" && (LLM_PROVIDERS as string[]).includes(v);
}

async function resolveLlm(
  userId: string,
  tools: Partial<SectionToolSelection>,
  oneOff: { provider?: unknown; apiKey?: unknown; model?: unknown } | undefined
): Promise<LlmGenerationOptions | null> {
  const selected = llmProviderForEngine(tools.aiEngine);
  const selectedByok: LlmProvider = isLlmProvider(selected) ? selected : "anthropic";

  // One-off key: used for this generation only, never persisted.
  if (oneOff && typeof oneOff.apiKey === "string" && oneOff.apiKey.trim()) {
    return {
      provider: isLlmProvider(oneOff.provider) ? oneOff.provider : selectedByok,
      apiKey: oneOff.apiKey.trim(),
      model: typeof oneOff.model === "string" && oneOff.model.trim() ? oneOff.model.trim() : undefined,
      keySource: "one_off",
    };
  }

  // Vault: selected provider first, then any other saved LLM connection.
  const order: LlmProvider[] = [
    selectedByok,
    ...LLM_PROVIDERS.filter((p) => p !== selectedByok),
  ];
  for (const provider of order) {
    const saved = await getConnectionSecret(userId, provider).catch(() => null);
    if (saved?.secret) {
      return { provider, apiKey: saved.secret, keySource: "vault" };
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const intake: Partial<GeneratorIntake> = body.intake || {};
    const tools: Partial<SectionToolSelection> = body.tools || {};

    const llm = await resolveLlm(auth.owner.userId, tools, body.llm);
    const result = await generateProspectPalRoutine(intake, tools, { llm });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Backend Prospect PAL generator error:", error);
    const msg = error instanceof Error ? error.message : "Generator failed";
    return NextResponse.json(
      {
        success: false,
        error: msg,
      },
      { status: 500 }
    );
  }
}
