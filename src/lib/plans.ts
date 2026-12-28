/**
 * Single source of truth for Prospect PAL pricing.
 * Every surface (home, packages, checkout page, checkout API) must read
 * plan names/prices from here so a selected plan can never silently
 * become a different plan or price at checkout.
 */
export type PlanId = "diy" | "pro" | "agency";
export type BillingInterval = "monthly" | "annual";

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  description: string;
  /** one-time price in cents (diy only) */
  oneTimeCents?: number;
  /** per-month price in cents when billed monthly */
  monthlyCents?: number;
  /** per-month price in cents when billed annually (charged once a year) */
  annualPerMonthCents?: number;
  features: string[];
}

export const PLANS: Record<PlanId, Plan> = {
  diy: {
    id: "diy",
    name: "DIY Skill Package",
    tagline: "Skill package for your own stack",
    description:
      "Download the skill package and n8n JSON templates, then import them into your own n8n instance.",
    oneTimeCents: 1999,
    features: [
      "Agent skill package files (.agents/skills)",
      "n8n JSON templates to import into your own instance",
      "PAS prompt catalog",
      "Runs in your own tools (e.g. Cursor or Claude Code) with your own keys",
      "Demo/sample output is labeled demo:true until you connect real providers",
    ],
  },
  pro: {
    id: "pro",
    name: "Team Pro",
    tagline: "Team Pro Edition",
    description:
      "For revenue teams generating campaign workflows to run on their own n8n instance and connected tools.",
    monthlyCents: 9900,
    annualPerMonthCents: 7900,
    features: [
      "Campaign workflow generation (node count varies by your selections)",
      "Connect your own n8n instance in Settings → Connections and push generated JSON to it",
      "CRM dedupe-check node for the CRM you select (your CRM credentials, added in n8n)",
      "Apollo contact node when you select Apollo (your Apollo key)",
      "Approval-gated sequencer enroll node — nothing enrolls before a human approves",
      "LLM BYOK for AI copy; template mode is labeled when no key is configured",
      "Execution Analyst returns demo/sample telemetry until your instance is connected",
    ],
  },
  agency: {
    id: "agency",
    name: "Scale & Agency",
    tagline: "Scale & Agency",
    description:
      "For GTM consultancies and agencies generating outbound workflows for clients to run on their own instances.",
    monthlyCents: 19900,
    annualPerMonthCents: 15900,
    features: [
      "Everything in Team Pro",
      "Generate client workflows to deploy to each client's own n8n instance",
      "MCP tools callable with your own API key; demo outputs stay labeled demo:true",
      "CRM dedupe-check and approval-gated enroll nodes in generated workflows",
      "Apollo node when selected, LLM BYOK or labeled template mode for copy",
    ],
  },
};

export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

/** Legacy aliases that map to a real plan. Anything else is unknown. */
const PLAN_ALIASES: Record<string, PlanId> = { core: "agency", team: "pro" };

export function resolvePlanId(raw: string | null | undefined): PlanId | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (key in PLANS) return key as PlanId;
  return PLAN_ALIASES[key] ?? null;
}

export function resolveInterval(
  raw: string | null | undefined
): BillingInterval {
  return raw === "annual" ? "annual" : "monthly";
}

export interface PlanQuote {
  plan: Plan;
  interval: BillingInterval | "one-time";
  /** amount charged today, in cents */
  amountCents: number;
  /** human label, e.g. "$79/mo billed annually ($948/year)" */
  label: string;
  priceLabel: string;
  intervalLabel: string;
}

export function formatCents(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

export function quotePlan(id: PlanId, interval: BillingInterval): PlanQuote {
  const plan = PLANS[id];
  if (plan.oneTimeCents != null) {
    return {
      plan,
      interval: "one-time",
      amountCents: plan.oneTimeCents,
      label: `${formatCents(plan.oneTimeCents)} one-time`,
      priceLabel: formatCents(plan.oneTimeCents),
      intervalLabel: "One-time",
    };
  }
  if (interval === "annual") {
    const perMonth = plan.annualPerMonthCents!;
    const yearly = perMonth * 12;
    return {
      plan,
      interval,
      amountCents: yearly,
      label: `${formatCents(perMonth)}/mo billed annually (${formatCents(yearly)}/year)`,
      priceLabel: formatCents(yearly),
      intervalLabel: "Annual",
    };
  }
  const monthly = plan.monthlyCents!;
  return {
    plan,
    interval,
    amountCents: monthly,
    label: `${formatCents(monthly)}/mo billed monthly`,
    priceLabel: formatCents(monthly),
    intervalLabel: "Monthly",
  };
}

export function checkoutHref(id: PlanId, interval: BillingInterval): string {
  return id === "diy"
    ? `/checkout?plan=diy`
    : `/checkout?plan=${id}&interval=${interval}`;
}
