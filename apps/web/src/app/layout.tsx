import type { Metadata } from "next";
import { APP_NAME, APP_TAGLINE } from "@twiggy/shared";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME} — ${APP_TAGLINE}`,
  description:
    "AI-powered food commerce platform with backend-enforced safety and an open MCP ecosystem.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
