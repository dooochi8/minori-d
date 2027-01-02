import { globSync } from "node:fs";
import { expect, it, vi } from "vitest";

const WITHOUT_LOGIN = ["app/login/page.tsx", "app/s/[token]/page.tsx"];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => null,
  requireUser: async () => {
    throw new Error("ログイン画面へ");
  },
}));
vi.mock("@/lib/db", () => ({
  db: new Proxy({}, {
    get() {
      throw new Error("DB を読んだ");
    },
  }),
}));

type PageModule = {
  default: (props: object) => Promise<unknown>;
  generateMetadata?: (props: object) => Promise<unknown>;
};
const pages = import.meta.glob<PageModule>("../app/**/page.tsx");
const props = () => ({
  params: Promise.resolve({ id: "someone-elses", token: "A".repeat(43) }),
  searchParams: Promise.resolve({ deck: "someone-elses" }),
});
const outcome = (run: Promise<unknown>) => run.then(() => "開いた", (error: Error) => error.message);

it("ログインしていないと、ログイン画面と共有のページのほかは、DB を読む前にログイン画面へ回す", async () => {
  const open: string[] = [];
  for (const [path, load] of Object.entries(pages)) {
    const page = await load();
    const results = [await outcome(page.default(props()))];
    if (page.generateMetadata) results.push(await outcome(page.generateMetadata(props())));
    if (results.some((result) => result !== "ログイン画面へ")) open.push(path.replace("../", ""));
  }
  expect(Object.keys(pages).length).toBeGreaterThan(WITHOUT_LOGIN.length);
  expect(open.sort()).toEqual(WITHOUT_LOGIN);
});

it("ログインの確認を待つ前に画面を送り始める loading.tsx を置かない", () => {
  expect(globSync("app/**/loading.tsx")).toEqual([]);
});
