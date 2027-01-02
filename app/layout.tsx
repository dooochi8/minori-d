import type { Metadata } from "next";
import "@fontsource/zen-kaku-gothic-new/900.css";
import "@fontsource-variable/outfit/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "minori space",
  description: "スライドを作る・動かす・発表する・共有する",
  icons: { icon: "/icon.svg", apple: "/brand/minori-space-touch-icon.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
