import type { MetadataRoute } from "next";

// Emitted as /manifest.webmanifest by the static export.
export const dynamic = "force-static";

/** The web app manifest that makes the site installable (Home Screen on iPhone, "Install app" on Android). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "esc-ai-bridge",
    short_name: "esc-ai",
    description: "Approve escape-ai runs from your phone.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#111111",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
