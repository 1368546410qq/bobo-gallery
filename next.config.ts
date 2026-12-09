import type { NextConfig } from "next";

// Standalone is what the Docker image ships; a normal build keeps `next start` working locally.
const standalone = process.env.NEXT_OUTPUT === "standalone";

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const } : {}),
  images: { unoptimized: true },
  serverExternalPackages: ["better-sqlite3", "sharp"],
  outputFileTracingExcludes: {
    "*": ["**/data/**", "**/backups/**", "**/.git/**"],
  },
};

export default nextConfig;
