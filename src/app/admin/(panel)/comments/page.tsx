import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listRecentComments } from "../../../../lib/query";
import { deleteCommentAction } from "../../../../lib/social-actions";
import { formatTime } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";

export const metadata: Metadata = { title: "评论管理" };

export default async function AdminCommentsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; note?: string }>;
}) {
  await requireAdminPage();
  const { ok, note } = await searchParams;
  const rows = listRecentComments(200);

  /** Deletes one comment, then bounces back with the outcome so this RSC can show it. */
  async function remove(formData: FormData): Promise<void> {
    "use server";
    const state = await deleteCommentAction(String(formData.get("commentId") ?? ""));
    redirect(`/admin/comments?ok=${state.ok ? "1" : "0"}&note=${encodeURIComponent(state.message)}`);
  }

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Comments
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">评论管理</h1>
        <p className="text-sm text-bone-dim">
          最近 200 条。删掉只是标记下架，访客那边立刻看不到，记录留在库里可追溯。
        </p>
      </header>

      {note ? (
        <p className={ok === "1" ? "border border-hair px-3 py-2 text-sm text-bone" : "border border-vermilion/50 px-3 py-2 text-sm text-vermilion"}>
          {note}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
          还没有人留言。墙上有访客开口后，这里就会出现。
        </p>
      ) : (
        <div className="overflow-x-auto border border-hair">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-hair text-left font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">
                <th className="px-3 py-2">作者</th>
                <th className="px-3 py-2">内容</th>
                <th className="px-3 py-2">时间（北京时间）</th>
                <th className="px-3 py-2">所在藏品</th>
                <th className="px-3 py-2">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-hair/60 align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-bone-dim">{row.authorName}</td>
                  <td className="max-w-[420px] px-3 py-2 text-sm text-bone">
                    <span className="whitespace-pre-wrap break-words">{row.body}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                    {formatTime(row.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <Link
                      href={`/item/${row.itemId}`}
                      className="font-mono-label text-[11px] text-bone-dim hover:text-bone"
                      title="打开这张藏品"
                    >
                      {row.itemId}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <form action={remove}>
                      <input type="hidden" name="commentId" value={row.id} />
                      <button
                        type="submit"
                        className="border border-vermilion/50 px-2 py-1 text-xs text-vermilion hover:bg-vermilion hover:text-bone"
                      >
                        删除
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
