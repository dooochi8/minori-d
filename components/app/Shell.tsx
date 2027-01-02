import Link from "next/link";
import { UserMenu } from "@/components/auth/UserMenu";
import styles from "./shell.module.css";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <a className={styles.brand} href={href} aria-label="minori space のホーム">
      <img src="/brand/minori-space-mark.svg" width={36} height={32} alt="" />
      <span>minori space</span>
    </a>
  );
}

type Props = { user: { name: string; email: string }; current: "decks" | "templates" | "connections"; children: React.ReactNode };

/** 一覧と型の画面の枠。minori v2 と同じく、上の中央に茶色の丸いナビを置く */
export function Shell({ user, current, children }: Props) {
  return (
    <div className={styles.shell}>
      <header className={styles.masthead}>
        <Brand />
        <nav className={styles.nav} aria-label="メニュー">
          <Link href="/" aria-current={current === "decks" ? "page" : undefined}>資料</Link>
          <Link href="/templates" aria-current={current === "templates" ? "page" : undefined}>会社の型</Link>
          <Link href="/connections" aria-current={current === "connections" ? "page" : undefined}>AI とつなぐ</Link>
        </nav>
        <div className={styles.user}>
          <UserMenu name={user.name} email={user.email} />
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
