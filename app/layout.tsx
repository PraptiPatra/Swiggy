import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Squad Planner",
  description: "One plan, one room, one fair split. Localhost prototype on Swiggy MCP.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
