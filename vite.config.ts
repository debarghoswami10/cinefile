import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The public address, for link previews and shared scores. Vercel provides it
// at build time. Anywhere else, set SITE_URL, such as https://cinefile.example.com
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = (process.env.SITE_URL || (host ? `https://${host}` : "")).replace(/\/$/, "");

export default defineConfig({
  base: "./", // relative paths, so the build works from any folder or host
  define: { __SITE__: JSON.stringify(site) },
  plugins: [
    react(),
    {
      name: "link-preview",
      // WhatsApp and others only accept a preview picture with a full address.
      transformIndexHtml: () =>
        site
          ? Object.entries({ "og:url": site, "og:image": `${site}/preview.png`, "og:image:width": "1200", "og:image:height": "630" }).map(
              ([property, content]) => ({ tag: "meta", attrs: { property, content }, injectTo: "head" as const }),
            )
          : [],
    },
  ],
});
