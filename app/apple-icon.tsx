import { ImageResponse } from "next/og";

// Next only serves apple-icon as png/jpg; the old apple-icon.svg 404'd.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0057ff", borderRadius: 40, color: "#fff", fontSize: 92, fontWeight: 800 }}>
        <span style={{ color: "#fff" }}>L</span><span style={{ color: "#c6f542" }}>›</span>
      </div>
    ),
    size
  );
}
