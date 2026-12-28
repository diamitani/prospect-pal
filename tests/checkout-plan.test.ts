import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCheckoutParams } from "@/app/checkout/plan-param";
import { checkoutHref, quotePlan } from "@/lib/plans";

describe("checkout plan param: no silent DIY/monthly default", () => {
  it("missing plan is an error (plan picker), never DIY", () => {
    for (const raw of [null, undefined, "", "   "]) {
      const parsed = parseCheckoutParams(raw, null);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.reason).toBe("missing_plan");
    }
  });

  it("bogus plan is an error, never DIY", () => {
    for (const raw of ["bogus", "license", "enterprise", "diy2", "pro-max"]) {
      const parsed = parseCheckoutParams(raw, "monthly");
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.reason).toBe("unknown_plan");
        expect(parsed.planParam).toBe(raw);
      }
    }
  });

  it("bogus interval is an error, never silent monthly", () => {
    const parsed = parseCheckoutParams("pro", "weekly");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.reason).toBe("unknown_interval");
  });

  it("valid diy/pro/agency + annual unchanged", () => {
    expect(parseCheckoutParams("diy", null)).toEqual({
      ok: true,
      planId: "diy",
      interval: "monthly",
    });
    expect(parseCheckoutParams("pro", "monthly")).toEqual({
      ok: true,
      planId: "pro",
      interval: "monthly",
    });
    expect(parseCheckoutParams("pro", "annual")).toEqual({
      ok: true,
      planId: "pro",
      interval: "annual",
    });
    expect(parseCheckoutParams("agency", "annual")).toEqual({
      ok: true,
      planId: "agency",
      interval: "annual",
    });
    // No interval param defaults to monthly only for an explicit valid plan.
    expect(parseCheckoutParams("agency", null)).toEqual({
      ok: true,
      planId: "agency",
      interval: "monthly",
    });
  });

  it("prices are exactly $19.99 / $99 / $79 / $199 / $159", () => {
    expect(quotePlan("diy", "monthly").amountCents).toBe(1999);
    expect(quotePlan("diy", "annual").amountCents).toBe(1999);
    expect(quotePlan("pro", "monthly").amountCents).toBe(9900);
    expect(quotePlan("pro", "annual").label).toContain("$79/mo billed annually");
    expect(quotePlan("pro", "annual").amountCents).toBe(7900 * 12);
    expect(quotePlan("agency", "monthly").amountCents).toBe(19900);
    expect(quotePlan("agency", "annual").label).toContain(
      "$159/mo billed annually"
    );
    expect(quotePlan("agency", "annual").amountCents).toBe(15900 * 12);
    expect(checkoutHref("agency", "annual")).toBe(
      "/checkout?plan=agency&interval=annual"
    );
  });

  it("checkout page renders a picker with links to every valid plan", () => {
    const src = readFileSync(
      path.resolve(__dirname, "../src/app/checkout/page.tsx"),
      "utf8"
    );
    expect(src).toContain("Choose a plan");
    expect(src).toContain("PLAN_IDS.map");
    expect(src).toContain('checkoutHref(id, "monthly")');
    expect(src).toContain('checkoutHref(id, "annual")');
    // No silent fallback to a paid plan anywhere on the page.
    expect(src).not.toMatch(/\|\|\s*"diy"/);
    expect(src).not.toMatch(/\?\?\s*"diy"/);
  });
});
