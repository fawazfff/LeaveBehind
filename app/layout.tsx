import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  metadataBase: new URL("https://leavebehind.vercel.app"),
  title: "LeaveBehind | Redeem around a frozen token",
  description: "One frozen token should not trap the whole basket. LeaveBehind prices the leave-behind exit built into every Montra Composite: what you keep, what you give up, and the exact redeem call.",
  applicationName: "LeaveBehind",
  icons: { icon: "/icon.svg", apple: "/apple-icon.svg" },
  openGraph: { title: "LeaveBehind", description: "One frozen token should not trap the whole basket. Price the leave-behind exit for any Montra Composite.", type: "website", url: "https://leavebehind.vercel.app", images: [{ url: "/logo.svg", width: 512, height: 512, alt: "LeaveBehind logo" }] },
  twitter: { card: "summary", title: "LeaveBehind", description: "Redeem around a frozen token. See what you keep and what you give up.", images: ["/logo.svg"] }
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0057ff" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (<html lang="en"><body>{children}</body></html>);
}
