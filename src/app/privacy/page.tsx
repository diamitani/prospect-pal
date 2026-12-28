import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy — Prospect PAL by Salesgency" };

export default function PrivacyPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "48px 24px", fontFamily: "'Inter', system-ui, sans-serif", lineHeight: 1.65, color: "#14142D" }}>
      <p><Link href="/home">← Prospect PAL by Salesgency</Link></p>
      <h1>Privacy Policy</h1>
      <p>Last updated: December 28, 2026.</p>
      <p>Prospect PAL is a product of Salesgency (a d/b/a of Diamitani Industries). This page explains, in plain language, what data the site handles.</p>
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account data</strong> if you sign up: email address and authentication data handled by our auth provider (Supabase), plus profile/workspace details you enter.</li>
        <li><strong>Wizard inputs</strong>: the company, offer, ICP, personas, triggers, and documents you enter to generate a routine. Demo generation may run in your browser or on our server to produce your output.</li>
        <li><strong>Checkout data</strong>: name and email you enter at checkout. Card payments are processed by Stripe; we do not store card numbers.</li>
        <li><strong>Basic technical data</strong>: standard server logs (IP address, user agent, pages requested) used for security and debugging.</li>
      </ul>
      <h2>What we do not do</h2>
      <ul>
        <li>We do not sell your personal data.</li>
        <li>We do not send outreach to your prospects from the demo. Sending only happens through tools you connect and activate.</li>
        <li>Bring-your-own-key integrations use your keys in your accounts; do not paste secrets you do not intend to use.</li>
      </ul>
      <h2>Service providers</h2>
      <p>We use providers such as Vercel (hosting), Supabase (auth/database), and Stripe (payments) to run the service. If you connect third-party tools (for example Composio, HubSpot, or n8n), data you send to them is governed by their policies too.</p>
      <h2>Your choices</h2>
      <p>You can ask us to access, correct, or delete your account data by emailing support@prospectpal.ai. If you received outreach from a Prospect PAL customer and want to opt out, use the opt-out in that message or contact the sender; we will also honor suppression requests sent to us.</p>
      <h2>Contact</h2>
      <p>Privacy questions: support@prospectpal.ai.</p>
      <p><Link href="/terms">Terms of Service</Link></p>
    </main>
  );
}
