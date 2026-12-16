import { saveBoboGuideAction } from "@/lib/admin-actions";
import { getGuideConfig } from "@/lib/bobo-guide";
import { listPickerItems } from "@/lib/query";
import { requireAdminPage } from "../../_lib/session";
import AvatarPicker from "./AvatarPicker";

export default async function BoboAdminPage({ searchParams }: { searchParams: Promise<{ saved?: string; invalid?: string; reset?: string }> }) {
  await requireAdminPage();
  const { saved, invalid, reset } = await searchParams;
  const { enabled, avatarItemId, model, skill, sealedKey } = getGuideConfig();
  const avatars = listPickerItems().flatMap(({ id, name, thumb }) => thumb ? [{ id, name, thumb }] : []);
  const field = "w-full border border-hair bg-ink-2 px-3 py-2 text-bone";
  return <section className="max-w-2xl space-y-5">
    <h1 className="font-serif text-3xl">数字馆员 · 波波</h1>
    {saved && <p role="status" className="text-bone">配置已保存。{reset && "所选作品已不可用，已恢复默认头像。"}</p>}
    {invalid && <p role="alert" className="text-vermilion">请检查模型名、密钥格式和 Skill 长度。</p>}
    <form action={saveBoboGuideAction} className="space-y-5 text-sm">
      <label className="flex cursor-pointer items-center justify-between gap-4 border-y border-hair py-4">
        <span>启用数字馆员
          <span className="mt-1 block text-xs text-bone-dim">关闭后，首页隐藏对话入口，停止接收消息。现有配置会保留。</span>
        </span>
        <input type="checkbox" role="switch" name="enabled" defaultChecked={enabled}
          className="size-5 shrink-0 cursor-pointer accent-vermilion" />
      </label>
      <AvatarPicker key={avatarItemId} initialId={avatarItemId} items={avatars} />
      <p className="border-t border-hair pt-5 text-bone-dim">{sealedKey ? "已配置 DeepSeek 密钥。" : "尚未配置 DeepSeek 密钥。"} Skill 是波波每次对话使用的系统指令。</p>
      <label className="block space-y-2">模型<input className={field} name="model" defaultValue={model} maxLength={80} required /></label>
      <label className="block space-y-2">DeepSeek API Key<input className={field} name="key" type="password" autoComplete="new-password" maxLength={256} placeholder="留空保留现有密钥" /></label>
      {sealedKey && <label className="flex items-center gap-2"><input type="checkbox" name="clearKey" />移除现有密钥</label>}
      <label className="block space-y-2">波波的 Skill<textarea className={field} name="skill" rows={10} maxLength={12000} defaultValue={skill} required /></label>
      <button type="submit" className="border border-vermilion px-5 py-2 hover:bg-vermilion">保存配置</button>
    </form>
  </section>;
}
