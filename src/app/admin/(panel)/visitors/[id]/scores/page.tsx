import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteGameScoreAction } from "@/lib/admin-actions";
import { listVisitorScores } from "@/lib/play/scores";
import { findVisitor } from "@/lib/visitor";
import { requireAdminPage } from "../../../../_lib/session";
import { formatTime } from "../../../../_lib/format";

export default async function VisitorScoresPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const visitor = findVisitor(id);
  if (!visitor) notFound();
  const rows = listVisitorScores(id);

  return (
    <section className="space-y-4">
      <Link href="/admin/visitors" className="bar-quiet">← 访客管理</Link>
      <h1 className="font-serif-cn text-2xl">{visitor.name} · 游戏成绩</h1>
      <p className="text-sm text-bone-dim">共 {rows.length} 局。删除立即生效并记录到审计日志。</p>
      <ul className="divide-y divide-hair">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{row.game} · {row.score} 分 · {(row.durationMs / 1000).toFixed(1)} 秒 · {formatTime(row.createdAt)}</span>
            <form action={deleteGameScoreAction}>
              <input type="hidden" name="visitorId" value={id} />
              <input type="hidden" name="scoreId" value={row.id} />
              <button type="submit" className="border border-vermilion/50 px-2 py-1 text-xs text-vermilion" aria-label={`删除 ${row.game} 的 ${row.score} 分成绩（${formatTime(row.createdAt)}）`}>删除</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
