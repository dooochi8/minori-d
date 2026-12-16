import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "minori space",
  description: "HTML のスライドを見る・発表する・共有する、自分用の資料ポータル",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
