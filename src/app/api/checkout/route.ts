import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-supabase";
import { quotePlan, resolveInterval, resolvePlanId } from "@/lib/plans";

export const runtime = "nodejs";

/**
 * Checkout must charge exactly the plan/interval the customer selected
 * (see src/lib/plans.ts). Unknown plans are rejected, never remapped to
 * a default paid plan. When Stripe is not configured we say so honestly
 * (503) instead of faking a successful purchase.
 */
export async function POST(req: NextRequest) {
  try {
    const { planId, interval, email } = await req.json().catch(() => ({}));
    const resolved = resolvePlanId(planId);
    if (!resolved) {
      return NextResponse.json(
        {
          error:
            "Unknown plan. Choose DIY Skill Package ($19.99 one-time), Team Pro ($99/mo or $79/mo billed annually), or Scale & Agency ($199/mo or $159/mo billed annually).",
        },
        { status: 400 }
      );
    }
    const quote = quotePlan(resolved, resolveInterval(interval));
    const session = await getSession().catch(() => null);
    const userEmail = email || session?.email;
    const origin =
      req.nextUrl.origin ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://prospect.salesgency.com";

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        {
          error: `Online checkout for ${quote.plan.name} (${quote.label}) is not configured yet, so no payment was taken. Email support@prospectpal.ai to reserve this plan and we will send a payment link.`,
          code: "checkout_not_configured",
          plan: resolved,
          interval: quote.interval,
          amountCents: quote.amountCents,
        },
        { status: 503 }
      );
    }

    const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
    const stripeSession = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      ...(userEmail ? { customer_email: userEmail } : {}),
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `Prospect PAL by Salesgency — ${quote.plan.name} (${quote.label})`,
              description: quote.plan.description,
            },
            unit_amount: quote.amountCents,
            ...(quote.interval === "one-time"
              ? {}
              : {
                  recurring: {
                    interval: quote.interval === "annual" ? "year" : "month",
                  },
                }),
          },
          quantity: 1,
        },
      ],
      mode: quote.interval === "one-time" ? "payment" : "subscription",
      success_url: `${origin}/checkout/success?plan=${resolved}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout?plan=${resolved}&interval=${quote.interval}&cancelled=true`,
      metadata: { userId: session?.id || "anonymous", planId: resolved, interval: quote.interval },
    });
    return NextResponse.json({ url: stripeSession.url, sessionId: stripeSession.id });
  } catch (error) {
    console.error("[Checkout API Error]:", error);
    return NextResponse.json(
      { error: "Checkout initiation failed. No payment was taken." },
      { status: 500 }
    );
  }
}
