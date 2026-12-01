import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libsql ships a native (N-API) binary; keep it out of the server bundle.
  serverExternalPackages: ["@libsql/client", "libsql"],
};

export default nextConfig;
