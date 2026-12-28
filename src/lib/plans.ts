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
    tagline: "Agent Blueprints Package",
    description:
      "Download the complete blueprint package and deploy to your own n8n instance.",
    oneTimeCents: 1999,
    features: [
      "Full Agent Skill Package (.agents/skills)",
      "5 production n8n JSON templates",
      "3-sentence PAS prompt catalog",
      "Zero cloud runtime dependencies",
      "Runs locally in Cursor, Claude Code, or Antigravity",
    ],
  },
  pro: {
    id: "pro",
    name: "Team Pro",
    tagline: "Team Pro Edition",
    description:
      "For scaling revenue teams & active campaigns. Unlimited campaign generation with master compiler and live execution triage.",
    monthlyCents: 9900,
    annualPerMonthCents: 7900,
    features: [
      "Unlimited 9-node campaign generation",
      "Twenty CRM, HubSpot & Salesforce sync",
      "Execution Analyst real-time run telemetry",
      "Waterfall data adapter (Apollo + Clay)",
      "Smartlead & Instantly sequence enrollment",
      "100% BYOK key isolation guarantee",
    ],
  },
  agency: {
    id: "agency",
    name: "Scale & Agency",
    tagline: "Scale & Agency",
    description:
      "For GTM consultancies and agencies managing outbound across multiple client workspaces.",
    monthlyCents: 19900,
    annualPerMonthCents: 15900,
    features: [
      "Everything in Team Pro",
      "Multi-tenant client workspace sandboxes",
      "Custom MCP tool connectors & webhooks",
      "White-label client execution reports",
      "Priority engineer-led architecture review",
      "Dedicated Slack channel with team",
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
