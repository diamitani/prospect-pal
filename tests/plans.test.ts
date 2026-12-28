import { describe, expect, it } from "vitest";
import { checkoutHref, quotePlan, resolvePlanId } from "@/lib/plans";

describe("pricing single source of truth", () => {
  it("agency is $199/mo monthly and $159/mo billed annually, never $99", () => {
    expect(quotePlan("agency", "monthly").amountCents).toBe(19900);
    const annual = quotePlan("agency", "annual");
    expect(annual.amountCents).toBe(15900 * 12);
    expect(annual.label).toContain("$159/mo billed annually");
  });
  it("team pro honors annual $79/mo", () => {
    expect(quotePlan("pro", "monthly").amountCents).toBe(9900);
    expect(quotePlan("pro", "annual").amountCents).toBe(7900 * 12);
    expect(checkoutHref("pro", "annual")).toBe("/checkout?plan=pro&interval=annual");
  });
  it("diy is $19.99 one-time regardless of interval", () => {
    expect(quotePlan("diy", "annual").amountCents).toBe(1999);
    expect(quotePlan("diy", "monthly").interval).toBe("one-time");
  });
  it("unknown plans (license, empty) resolve to null, never a default paid plan", () => {
    expect(resolvePlanId("license")).toBeNull();
    expect(resolvePlanId(null)).toBeNull();
    expect(resolvePlanId("")).toBeNull();
    expect(resolvePlanId("agency")).toBe("agency");
    expect(resolvePlanId("core")).toBe("agency");
  });
});
