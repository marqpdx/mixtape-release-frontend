// apps/hildegard/next.config.ts
// The board is a private, read-only app. It reads Puddlejump's files and the
// repos' git logs on the host it runs on (Cass), and is reached only over the
// private network. It serves no member data.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
