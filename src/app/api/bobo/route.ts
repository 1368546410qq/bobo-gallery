import { z } from "zod";
import { getGuideConfig, unsealGuideKey } from "@/lib/bobo-guide";
import { consume } from "@/lib/ratelimit";
import { requestIpHash } from "@/lib/upload-guard";
import { getVisitorFromCookie } from "@/lib/visitor";

export const runtime = "nodejs";

const chatSchema = z.object({ messages: z.array(z.object({
  role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000),
})).min(1).max(9) });

export async function POST(request: Request) {
  const error = (message: string, status: number) => Response.json({ message }, { status });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return error("请输入想跟波波说的话。", 415);
  const visitor = await getVisitorFromCookie(request.headers.get("cookie"));
  if (!visitor) return error("请先在陈列室留下名字。", 401);
  if (!consume("bobo:ip:" + requestIpHash(request), 30, 60000).allowed ||
      !consume("bobo:visitor:" + visitor.id, 8, 60000).allowed) return error("波波正在忙，请稍等再聊。", 429);
  const body = await request.text();
  if (body.length > 20000) return error("消息太长了。", 413);
  let json: unknown;
  try { json = JSON.parse(body); } catch { return error("消息格式有误。", 400); }
  const payload = chatSchema.safeParse(json);
  if (!payload.success || payload.data.messages.at(-1)?.role !== "user") return error("请输入想跟波波说的话。", 400);
  const config = getGuideConfig();
  if (!config.enabled) return error("数字馆员已关闭。", 403);
  if (!config.sealedKey) return error("波波还没开口。请等馆员完成对话配置。", 503);
  try {
    const result = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST", cache: "no-store",
      headers: { Authorization: "Bearer " + unsealGuideKey(config.sealedKey), "Content-Type": "application/json" },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
      body: JSON.stringify({ model: config.model, max_tokens: 650, thinking: { type: "disabled" },
        messages: [{ role: "system", content: config.skill }, ...payload.data.messages] }),
    });
    if (!result.ok) return error("波波暂时连不上对话服务。", 502);
    const data = await result.json();
    const reply: unknown = data.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) return error("波波还没想好怎么回答，请再问一次。", 502);
    return Response.json({ reply: reply.trim().slice(0, 2000) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return error("波波暂时连不上对话服务。", 502);
  }
}
