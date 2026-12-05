import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

const fontFile = (w: number) => join(process.cwd(), "node_modules/@fontsource/bricolage-grotesque/files", `bricolage-grotesque-latin-${w}-normal.woff`);

export const alt = "Unvague: paste the request, get the brief, no guessing.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Preview card shown when the link is shared on WhatsApp, LinkedIn, X and others. */
export default async function OgImage() {
  const [bold, extra] = await Promise.all([readFile(fontFile(700)), readFile(fontFile(800))]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: "#f5f5f2", color: "#121212", fontFamily: "Bricolage" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "#d7f75b", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#121212" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z" />
              <path d="M9 8h6M9 12h6M9 16h3" />
            </svg>
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>Unvague</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 800, lineHeight: 1, letterSpacing: -4 }}>
          <div>Paste the request.</div>
          <div>Get the brief.</div>
          <div style={{ display: "flex" }}>
            <div style={{ background: "#d7f75b", borderRadius: 24, padding: "4px 22px", marginLeft: -22 }}>No guessing.</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 14, fontSize: 28, color: "#4a4d54" }}>
          <div style={{ display: "flex", background: "#dcf5e5", color: "#0f6b39", borderRadius: 14, padding: "6px 16px" }}>Confirmed</div>
          <div style={{ display: "flex", background: "#ffedb8", color: "#8a5000", borderRadius: 14, padding: "6px 16px" }}>Unclear</div>
          <div style={{ display: "flex", border: "2px dashed #b9bcc2", borderRadius: 14, padding: "4px 16px" }}>Missing</div>
          <div style={{ display: "flex", marginLeft: "auto", alignItems: "center" }}>Free · English & Hinglish</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Bricolage", data: bold, weight: 700, style: "normal" },
        { name: "Bricolage", data: extra, weight: 800, style: "normal" },
      ],
    },
  );
}
