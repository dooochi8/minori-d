import Link from "next/link";
import { UserMenu } from "@/components/auth/UserMenu";
import styles from "./shell.module.css";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <a className={styles.brand} href={href} aria-label="minori space のホーム">
      {/* eslint-disable-next-line @next/next/no-img-element -- 小さな固定の画像で、最適化は要らない */}
      <img src="/brand/minori-mark.webp" width={36} height={32} alt="" />
      <span>minori space</span>
    </a>
  );
}

type Props = { user: { name: string; email: string }; current: "decks" | "templates"; children: React.ReactNode };

/** 一覧と型の画面の枠。minori v2 と同じく、上の中央に茶色の丸いナビを置く */
export function Shell({ user, current, children }: Props) {
  return (
    <div className={styles.shell}>
      <header className={styles.masthead}>
        <Brand />
        <nav className={styles.nav} aria-label="メニュー">
          <Link href="/" aria-current={current === "decks" ? "page" : undefined}>資料</Link>
          <Link href="/templates" aria-current={current === "templates" ? "page" : undefined}>会社の型</Link>
        </nav>
        <div className={styles.user}>
          <UserMenu name={user.name} email={user.email} />
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
