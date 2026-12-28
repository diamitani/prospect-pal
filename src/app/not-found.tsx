import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "'Inter', system-ui, sans-serif", background: "#fafafa" }}>
      <div style={{ textAlign: "center", maxWidth: 480 }}>
        <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#58718A" }}>Prospect PAL by Salesgency</p>
        <h1 style={{ fontSize: 40, fontWeight: 900, margin: "8px 0" }}>Page not found</h1>
        <p style={{ color: "#6B7280", lineHeight: 1.6 }}>That page does not exist or has moved. Head back home, check pricing, or try the free wizard demo.</p>
        <p style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
          <Link href="/home">Home</Link>
          <Link href="/home#pricing">Pricing</Link>
          <Link href="/wizard">Free wizard demo</Link>
          <Link href="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
