import {
  resolvePlanId,
  type BillingInterval,
  type PlanId,
} from "@/lib/plans";

/**
 * Parse the /checkout query string.
 *
 * A missing or bogus `plan` (or a bogus `interval`) is an error the page
 * surfaces as a plan picker. It must never silently default to DIY (or to
 * monthly billing), so the buyer always checks out with the exact plan and
 * price they picked. Valid plans: diy ($19.99 one-time), pro ($99/mo, or
 * $79/mo billed annually), agency ($199/mo, or $159/mo billed annually).
 * Legacy aliases handled by resolvePlanId (core/team) stay valid.
 */
export type CheckoutParams =
  | { ok: true; planId: PlanId; interval: BillingInterval }
  | {
      ok: false;
      reason: "missing_plan" | "unknown_plan" | "unknown_interval";
      planParam: string | null;
      intervalParam: string | null;
    };

export function parseCheckoutParams(
  planParam: string | null | undefined,
  intervalParam: string | null | undefined
): CheckoutParams {
  const plan = planParam ?? null;
  const intervalRaw = intervalParam ?? null;

  if (!plan || !plan.trim()) {
    return {
      ok: false,
      reason: "missing_plan",
      planParam: plan,
      intervalParam: intervalRaw,
    };
  }

  const planId = resolvePlanId(plan);
  if (!planId) {
    return {
      ok: false,
      reason: "unknown_plan",
      planParam: plan,
      intervalParam: intervalRaw,
    };
  }

  if (
    intervalRaw !== null &&
    intervalRaw !== "" &&
    intervalRaw !== "monthly" &&
    intervalRaw !== "annual"
  ) {
    return {
      ok: false,
      reason: "unknown_interval",
      planParam: plan,
      intervalParam: intervalRaw,
    };
  }

  return {
    ok: true,
    planId,
    interval: intervalRaw === "annual" ? "annual" : "monthly",
  };
}
