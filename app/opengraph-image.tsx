import { ImageResponse } from "next/og";

// Social platforms ignore SVG og:images, so generate a real PNG card.
export const alt = "LeaveBehind. One frozen token should not trap the whole basket.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#ffffff", color: "#0a0a0a", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40, fontWeight: 700 }}>
          <div style={{ width: 72, height: 72, display: "flex", alignItems: "center", justifyContent: "center", background: "#0057ff", borderRadius: 18, color: "#fff", fontSize: 40, fontWeight: 800 }}>
            <span>L</span><span style={{ color: "#c6f542" }}>›</span>
          </div>
          LeaveBehind
        </div>
        <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, marginTop: 48, display: "flex", flexDirection: "column" }}>
          <span>One frozen token should not trap</span>
          <span style={{ color: "#0057ff" }}>the whole basket.</span>
        </div>
        <div style={{ fontSize: 34, color: "#555555", marginTop: 36 }}>
          Price the leave-behind exit built into every Montra Composite.
        </div>
      </div>
    ),
    size
  );
}
