import { z } from "zod";
import { createRoom, findRoom, joinRoom, leaveRoom, roomSnapshot, startRoom, touchRoom } from "@/lib/play/tank-rooms";
import { listPickerItems } from "@/lib/query";
import { getVisitorFromCookie } from "@/lib/visitor";
import { consume } from "@/lib/ratelimit";

export const runtime = "nodejs";
const code = z.string().regex(/^[0-9A-F]{8}$/);
const item = z.string().regex(/^[\w-]{1,64}$/);
const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), seats: z.number().int().min(2).max(4), item }),
  z.object({ action: z.literal("join"), code, item }),
  z.object({ action: z.enum(["start", "leave"]), code }),
  z.object({ action: z.literal("sync"), code, input: z.object({ move: z.number().min(-1).max(1),
    turn: z.number().min(-1).max(1), aim: z.number().min(-7).max(7).optional(), fire: z.boolean() }) }),
]);

export async function POST(request: Request) {
  const reply = (data: object, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ message: "无效指令。" }, 415);
  const visitor = await getVisitorFromCookie(request.headers.get("cookie"));
  if (!visitor) return reply({ message: "请先起一个访客名字，再加入联机。" }, 401);
  const raw = await request.text();
  if (raw.length > 1024) return reply({ message: "指令太长。" }, 413);
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return reply({ message: "无效指令。" }, 400); }
  const parsed = payload.safeParse(json);
  if (!parsed.success) return reply({ message: "无效指令。" }, 400);
  const data = parsed.data;
  if (data.action !== "sync" && !consume("tank:lobby:" + visitor.id, 25, 60000).allowed) return reply({ message: "房间操作太频繁，稍等再试。" }, 429);
  if (data.action === "create" || data.action === "join") {
    const skin = listPickerItems({}, { ids: [data.item] })[0]?.thumb;
    if (!skin) return reply({ message: "这件标本当前无法用于联机。" }, 422);
    if (data.action === "create") {
      const room = createRoom(visitor, skin, data.seats);
      return room ? reply(roomSnapshot(room, visitor.id)) : reply({ message: "已有你创建的房间，或当前房间已满。" }, 409);
    }
    const room = findRoom(data.code);
    if (!room) return reply({ message: "房间已结束或房间号有误。" }, 404);
    return joinRoom(room, visitor, skin) ? reply(roomSnapshot(room, visitor.id)) : reply({ message: "房间已满或比赛已经开始。" }, 409);
  }
  const room = findRoom(data.code);
  if (!room || !touchRoom(room, visitor.id, data.action === "sync" ? data.input : undefined)) return reply({ message: "已离开房间，请重新加入。" }, 404);
  if (data.action === "leave") { leaveRoom(room, visitor.id); return reply({}); }
  if (data.action === "start" && !startRoom(room, visitor.id)) return reply({ message: "至少两人到齐后，由房主开战。" }, 409);
  return reply(roomSnapshot(room, visitor.id));
}
