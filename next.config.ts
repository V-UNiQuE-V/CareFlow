import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libsql ships a native (N-API) binary; keep it out of the server bundle.
  serverExternalPackages: ["@libsql/client", "libsql"],
  // AI fixtures are read from disk at run time; make sure the host ships them.
  outputFileTracingIncludes: { "/**": ["./fixtures/llm/**/*"] },
};

export default nextConfig;
