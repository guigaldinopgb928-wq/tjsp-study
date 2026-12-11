import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  outputFileTracingExcludes: {"*": ["./data/private/**/*", "./work/**/*"]},
  experimental: { cpus: 1, webpackMemoryOptimizations: true },
};

export default nextConfig;
