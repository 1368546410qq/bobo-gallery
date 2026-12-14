import Link from "next/link";
import { logoutAction } from "../../../lib/admin-actions";
import { countCollectionsAwaitingReview, countPendingNameRequests } from "../../../lib/query";
import { countPendingItems } from "../_lib/admin-data";
import { requireAdminPage } from "../_lib/session";

const NAV = [
  { href: "/admin", label: "待审队列" },
  { href: "/admin/items", label: "全部条目" },
  { href: "/admin/collections", label: "合集" },
  { href: "/admin/names", label: "改名审核" },
  { href: "/admin/comments", label: "评论" },
  { href: "/admin/visitors", label: "访客" },
  { href: "/admin/audit", label: "审计日志" },
  { href: "/admin/bobo", label: "数字馆员" },
];

export default async function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdminPage();
  const todos: Record<string, number> = {
    "/admin": countPendingItems(),
    "/admin/names": countPendingNameRequests(),
    "/admin/collections": countCollectionsAwaitingReview(),
  };

  return (
    <div className="min-h-dvh bg-ink">
      <header className="border-b border-hair">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
          <Link href="/admin" className="font-serif-cn text-lg text-bone">
            波波陈列室 · 后台
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm text-bone-dim">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="hover:text-bone">
                {item.label}
                {(todos[item.href] ?? 0) > 0 ? (
                  <span className="ml-1 font-mono-label text-xs text-vermilion">
                    {todos[item.href]}
                  </span>
                ) : null}
              </Link>
            ))}
            <Link href="/" className="hover:text-bone">
              回到网站
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 font-mono-label text-xs text-bone-dim">
            <span>{session.username}</span>
            <form action={logoutAction}>
              <button type="submit" className="border border-hair px-2 py-1 hover:text-bone">
                退出
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
