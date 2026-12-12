import type { Metadata } from "next";
import { listVisitors } from "../../../../lib/query";
import { requireAdminPage } from "../../_lib/session";
import { VisitorTable } from "./visitor-table";

export const metadata: Metadata = { title: "管理访客" };

export default async function AdminVisitorsPage() {
  await requireAdminPage();
  const rows = listVisitors();

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Visitors
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">管理访客</h1>
        <p className="text-sm text-bone-dim">
          共 {rows.length} 个身份。这里的改名直接生效，不必再走访客自己提交的改名审核；删除身份会连带清掉
          他留下的赞、评论和游戏成绩，审计日志里留痕。
        </p>
      </header>

      <VisitorTable rows={rows} />
    </section>
  );
}
