import { createFileRoute } from "@tanstack/react-router";

import { SITE_URL } from "@/lib/site";

// Live SSR answers 307 on the bare list paths and adds their default search
// params, so the sitemap lists those final URLs to stay redirect-free.
// Auth-only pages (/login, /signup, /library) stay out.
const routes = [
    "/",
    "/tracks?view=sections",
    "/tracks?genre=all&sort=date-desc&view=all",
    "/artist",
    "/live?genre=all&sort=starts-asc&status=all&view=sections",
    "/live/battles",
    "/live/parties?genre=all&region=all&regionType=global&sort=starts-asc&status=all&view=sections",
    "/live/streams?genre=all&region=all&regionType=global&sort=starts-asc&status=all&view=sections",
    "/genres",
  ],
  sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes
  .map(
    (route) => `  <url>
    <loc>${SITE_URL}${route.replaceAll("&", "&amp;")}</loc>
  </url>`
  )
  .join("\n")}
</urlset>`;

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () =>
        new Response(sitemap, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
          },
        }),
    },
  },
});
