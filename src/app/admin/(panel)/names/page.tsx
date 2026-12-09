import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listPendingNameRequests } from "../../../../lib/query";
import { approveNameRequestAction, rejectNameRequestAction } from "../../../../lib/social-actions";
import { formatTime } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";

export const metadata: Metadata = { title: "改名审核" };

const settleClass = "border border-hair px-2 py-1 text-xs text-bone-dim hover:text-bone";

export default async function AdminNamesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; note?: string }>;
}) {
  await requireAdminPage();
  const { ok, note } = await searchParams;
  const rows = listPendingNameRequests();

  /** Decides one request, then bounces back with the outcome so this RSC can show it. */
  async function settle(formData: FormData): Promise<void> {
    "use server";
    const requestId = String(formData.get("requestId") ?? "");
    const state =
      String(formData.get("decision") ?? "") === "reject"
        ? await rejectNameRequestAction(requestId)
        : await approveNameRequestAction(requestId);
    redirect(`/admin/names?ok=${state.ok ? "1" : "0"}&note=${encodeURIComponent(state.message)}`);
  }

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Rename Queue
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">改名审核</h1>
        <p className="text-sm text-bone-dim">
          访客改名字要经你点头才生效。通过后他的署名立刻换成新名字，驳回则继续用旧名字。
        </p>
      </header>

      {note ? (
        <p className={ok === "1" ? "border border-hair px-3 py-2 text-sm text-bone" : "border border-vermilion/50 px-3 py-2 text-sm text-vermilion"}>
          {note}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
          眼下没有待审的改名申请。访客在藏品页提交申请后会排到这里。
        </p>
      ) : (
        <div className="overflow-x-auto border border-hair">
          <table className="w-full min-w-[700px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-hair text-left font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">
                <th className="px-3 py-2">旧名</th>
                <th className="px-3 py-2">新名</th>
                <th className="px-3 py-2">申请时间（北京时间）</th>
                <th className="px-3 py-2">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-hair/60 align-top">
                  <td className="px-3 py-2 text-bone-dim">{row.fromName}</td>
                  <td className="px-3 py-2 text-bone">
                    <span className="mr-2 text-bone-dim">→</span>
                    {row.toName}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                    {formatTime(row.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <form action={settle}>
                        <input type="hidden" name="requestId" value={row.id} />
                        <input type="hidden" name="decision" value="approve" />
                        <button type="submit" className={settleClass}>
                          通过
                        </button>
                      </form>
                      <form action={settle}>
                        <input type="hidden" name="requestId" value={row.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <button type="submit" className="border border-vermilion/50 px-2 py-1 text-xs text-vermilion hover:bg-vermilion hover:text-bone">
                          驳回
                        </button>
                      </form>
                    </div>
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
