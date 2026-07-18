import path from "node:path";
import type { NextConfig } from "next";

const DEFAULT_API_ORIGIN = "https://genapi.zaby.io";
const apiBaseUrl = resolvePublicApiBaseUrl(process.env);
const runtimeConnectOrigin = runtimeOrigin(apiBaseUrl);

const nextConfig: NextConfig = {
  turbopack: { root: path.resolve(__dirname, "../..") },
  allowedDevOrigins: ["127.0.0.1"],
  env: {
    ZABY_BASE_URL: apiBaseUrl,
    NEXT_PUBLIC_ZABY_API_BASE_URL: apiBaseUrl,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "object-src 'none'",
              "frame-ancestors 'none'",
              "form-action 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              `connect-src 'self' ${runtimeConnectOrigin} https: http:`,
              "worker-src 'self' blob:",
            ].join("; "),
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), fullscreen=(self)",
          },
        ],
      },
    ];
  },
  transpilePackages: ["@zaby-ai/aiui-react", "@zaby-ai/aiui-core"],
};

export default nextConfig;

export function resolvePublicApiBaseUrl(
  env: Record<string, string | undefined>,
) {
  return (
    env.ZABY_BASE_URL ||
    env.NEXT_PUBLIC_ZABY_API_BASE_URL ||
    env.ZABY_API_ORIGIN ||
    DEFAULT_API_ORIGIN
  );
}

function runtimeOrigin(value: string) {
  try {
    return new URL(value).origin;
  } catch {
    return DEFAULT_API_ORIGIN;
  }
}
