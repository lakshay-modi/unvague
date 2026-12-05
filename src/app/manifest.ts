import type { MetadataRoute } from "next";

/** Lets people add Unvague to their phone's home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Unvague · Clear briefs. Zero guesswork.",
    short_name: "Unvague",
    description: "Paste a client request. See what's confirmed, unclear and missing, and get the questions to send back.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f2",
    theme_color: "#f5f5f2",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
