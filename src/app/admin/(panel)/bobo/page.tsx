import { saveBoboGuideAction } from "@/lib/admin-actions";
import { getGuideConfig } from "@/lib/bobo-guide";
import { requireAdminPage } from "../../_lib/session";

export default async function BoboAdminPage({ searchParams }: { searchParams: Promise<{ saved?: string; invalid?: string }> }) {
  await requireAdminPage();
  const { saved, invalid } = await searchParams;
  const { model, skill, sealedKey } = getGuideConfig();
  const field = "w-full border border-hair bg-ink-2 px-3 py-2 text-bone";
  return <section className="max-w-2xl space-y-5">
    <h1 className="font-serif text-3xl">数字馆员 · 波波</h1>
    <p className="text-sm text-bone-dim">{sealedKey ? "已配置 DeepSeek 密钥。" : "尚未配置 DeepSeek 密钥。"} Skill 是波波每次对话使用的系统指令。</p>
    {saved && <p role="status" className="text-bone">配置已保存。</p>}
    {invalid && <p role="alert" className="text-vermilion">请检查模型名和 Skill 长度。</p>}
    <form action={saveBoboGuideAction} className="space-y-4 text-sm">
      <label className="block space-y-2">模型<input className={field} name="model" defaultValue={model} maxLength={80} required /></label>
      <label className="block space-y-2">DeepSeek API Key<input className={field} name="key" type="password" autoComplete="new-password" maxLength={256} placeholder="留空保留现有密钥" /></label>
      {sealedKey && <label className="flex items-center gap-2"><input type="checkbox" name="clearKey" />移除现有密钥</label>}
      <label className="block space-y-2">波波的 Skill<textarea className={field} name="skill" rows={10} maxLength={12000} defaultValue={skill} required /></label>
      <button className="border border-hair px-4 py-2 hover:border-vermilion">保存配置</button>
    </form>
  </section>;
}
