import type { Metadata } from "next";
import { listAuditRows } from "../../_lib/admin-data";
import { ACTION_LABEL, formatTime, shortHash } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";

export const metadata: Metadata = { title: "审计日志" };

export default async function AdminAuditPage() {
  await requireAdminPage();
  const rows = listAuditRows(200);

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Audit
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">审计日志</h1>
        <p className="text-sm text-bone-dim">
          最近 200 条，只读。审核、隐藏、恢复、删除与登录都会留痕，IP 只保存 HMAC 前 10 位。
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
          还没有任何记录。
        </p>
      ) : (
        <div className="overflow-x-auto border border-hair">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-hair text-left font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">
                <th className="px-3 py-2">时间（北京时间）</th>
                <th className="px-3 py-2">动作</th>
                <th className="px-3 py-2">操作者</th>
                <th className="px-3 py-2">条目</th>
                <th className="px-3 py-2">IP 哈希</th>
                <th className="px-3 py-2">详情</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-hair/60 align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                    {formatTime(row.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-bone">
                    {ACTION_LABEL[row.action] ?? row.action}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-bone-dim">
                    {row.actorKind === "admin" ? "管理员" : "访客"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                    {row.itemId ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                    {shortHash(row.ipHash)}
                  </td>
                  <td className="max-w-[320px] px-3 py-2 text-xs text-bone-dim">
                    <span className="break-all">{row.detail ?? "—"}</span>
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
