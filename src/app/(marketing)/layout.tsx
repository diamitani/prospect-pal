import "../globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Prospect PAL by Salesgency — Outbound Workflow Compiler for Your Own Stack",
  description: "Compile an ICP brief into an n8n outbound workflow for your own stack: CRM dedupe-check node, Apollo node when selected, BYOK AI copy or labeled template copy, and a sequencer enroll node behind a human approval gate.",
  keywords: ["outbound automation", "sales automation", "GTM engine", "n8n", "Twenty CRM", "HubSpot", "cold email", "AI agent", "CRM dedupe check", "PAS copywriting"],
  openGraph: {
    title: "Prospect PAL by Salesgency — Outbound Workflow Compiler for Your Own Stack",
    description: "Compile an ICP brief into an n8n outbound workflow for your own stack: CRM dedupe-check node, Apollo node when selected, BYOK AI copy or labeled template copy, and a sequencer enroll node behind a human approval gate.",
    type: "website",
  },
};

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: "var(--font-body)", background: "#F6F8FA", color: "#14142D", minHeight: "100vh" }}>
      {children}
    </div>
  );
}
