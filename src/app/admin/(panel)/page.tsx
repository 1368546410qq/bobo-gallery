import type { Metadata } from "next";
import { listPendingItems } from "../_lib/admin-data";
import { requireAdminPage } from "../_lib/session";
import { PendingQueue } from "./pending-queue";

export const metadata: Metadata = { title: "待审队列" };

export default async function AdminPendingPage() {
  await requireAdminPage();
  const items = listPendingItems();

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Moderation
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">待审队列</h1>
        <p className="text-sm text-bone-dim">
          访客投稿一律进这里，通过之后才会出现在公开墙上。缩略图走管理专用路由，未通过的内容公开墙看不到。
        </p>
      </header>
      <PendingQueue items={items} />
    </section>
  );
}
