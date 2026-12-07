import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://unvague.vercel.app/", changeFrequency: "weekly", priority: 1 },
    { url: "https://unvague.vercel.app/how", changeFrequency: "weekly", priority: 0.6 },
    { url: "https://unvague.vercel.app/trust", changeFrequency: "monthly", priority: 0.4 },
  ];
}
