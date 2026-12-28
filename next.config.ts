import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Paid package files are served only through the auth-gated
  // /api/downloads/pae route; trace them into that function's bundle.
  outputFileTracingIncludes: {
    "/api/downloads/pae/[...path]": ["./private/pae-package/**/*"],
  },
};

export default nextConfig;
