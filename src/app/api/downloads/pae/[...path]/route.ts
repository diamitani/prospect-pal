import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth-supabase";

export const runtime = "nodejs";

/**
 * Paid package downloads. Files live outside public/ (private/pae-package)
 * so they are not freely downloadable; a signed-in account is required.
 * Unauthenticated requests get an honest 401 pointing at signup/checkout,
 * never the file.
 */
const ALLOWED_EXT = new Set([".json", ".zip", ".md", ".txt"]);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const session = await getSession().catch(() => null);
  if (!session || session.plan === "free") {
    return NextResponse.json(
      {
        error:
          "This download is part of the paid Prospect PAL package. Sign in with a paid account, or get the DIY Skill Package ($19.99 one-time) at /checkout?plan=diy.",
        signup: "/signup",
        checkout: "/checkout?plan=diy",
      },
      { status: 401 }
    );
  }
  const { path: segments } = await params;
  const rel = segments.join("/");
  if (rel.includes("..") || path.isAbsolute(rel)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  const ext = path.extname(rel).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return NextResponse.json({ error: "File type not available" }, { status: 404 });
  }
  const base = path.join(process.cwd(), "private", "pae-package");
  const filePath = path.join(base, rel);
  if (!filePath.startsWith(base + path.sep)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  try {
    const data = await readFile(filePath);
    const type =
      ext === ".zip"
        ? "application/zip"
        : ext === ".json"
          ? "application/json"
          : "text/plain; charset=utf-8";
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "content-type": type,
        "content-disposition": `attachment; filename="${path.basename(rel)}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
