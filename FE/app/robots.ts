import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/quan-tri/", "/sinh-vien/", "/chia-se/", "/api/"],
    },
    sitemap: "https://app.dtu-academic-assistant.ap.vn/sitemap.xml",
  };
}
