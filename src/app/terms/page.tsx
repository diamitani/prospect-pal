import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of Service — Prospect PAL by Salesgency" };

export default function TermsPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "48px 24px", fontFamily: "'Inter', system-ui, sans-serif", lineHeight: 1.65, color: "#14142D" }}>
      <p><Link href="/home">← Prospect PAL by Salesgency</Link></p>
      <h1>Terms of Service</h1>
      <p>Last updated: December 28, 2026.</p>
      <p>Prospect PAL is a product of Salesgency (a d/b/a of Diamitani Industries). By using this site, the free wizard demo, or a paid plan, you agree to these terms.</p>
      <h2>What Prospect PAL does</h2>
      <p>Prospect PAL helps you design outbound prospecting workflows: intake, ICP and persona definition, messaging drafts, and workflow/agent packages you can run in your own tools (for example n8n). Drafts are for your review. Nothing is sent to your prospects by Prospect PAL unless you connect your own sending tools and approve or activate sending yourself.</p>
      <h2>Your responsibilities</h2>
      <ul>
        <li>You are responsible for the lawfulness of your outreach, including anti-spam, privacy, and platform rules that apply to you and your recipients.</li>
        <li>Keep your account credentials and API keys secure. Bring-your-own-key integrations run on your keys and your accounts.</li>
        <li>Do not use Prospect PAL to send deceptive, harassing, or unlawful messages, or to evade suppression/opt-out requests.</li>
      </ul>
      <h2>Plans and payment</h2>
      <p>Current pricing is shown on the <Link href="/home#pricing">pricing section</Link>: DIY Skill Package $19.99 one-time; Team Pro $99/month or $79/month billed annually; Scale &amp; Agency $199/month or $159/month billed annually. Checkout shows the exact plan, billing period, and amount before you pay. If online checkout is unavailable, no payment is taken and we will tell you how to reserve a plan instead. Subscriptions renew until cancelled; cancellation stops future renewals.</p>
      <h2>Demo and downloads</h2>
      <p>The wizard demo generates sample output from the inputs you enter. Paid packages and full downloads require the applicable plan or account access. Sample/template material is provided as-is for evaluation.</p>
      <h2>No guarantees</h2>
      <p>Prospect PAL is provided &quot;as is&quot; without warranties of any kind. We do not guarantee replies, meetings, revenue, deliverability, or that generated copy or workflows are error-free. Review everything before you use or send it.</p>
      <h2>Limitation of liability</h2>
      <p>To the maximum extent permitted by law, Salesgency / Diamitani Industries is not liable for indirect, incidental, or consequential damages arising from your use of Prospect PAL or outreach you send with it.</p>
      <h2>Contact</h2>
      <p>Questions about these terms: support@prospectpal.ai.</p>
      <p><Link href="/privacy">Privacy Policy</Link></p>
    </main>
  );
}
