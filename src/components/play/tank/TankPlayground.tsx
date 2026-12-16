"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ChosenSet } from "../BoboPicker";
import { playButton, playField } from "../PlayUI";
import { GameLobby } from "../GameLobby";
import type { TankRoomSnapshot } from "@/lib/play/tank-rooms";
import { ARENA, createArena, IDLE, pilot, updateArena, type Arena, type Command } from "./arena";
import { drawArena } from "./draw";

const PLAYER = "local";
const BOT = "bot";
const keys = { ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right", " ": "fire" } as const;
type Control = (typeof keys)[keyof typeof keys];
const buttons = [["left", "↶", "左转"], ["up", "▲", "前进"], ["down", "▼", "后退"], ["right", "↷", "右转"], ["fire", "开火", "开火"]] as const;

class RoomRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(body: object, signal?: AbortSignal) {
  const response = await fetch("/api/play/tank", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const data = await response.json();
  if (!response.ok) throw new RoomRequestError(data.message ?? "连接中断，请重试。", response.status);
  return data as T;
}

export default function TankPlayground({ tags, named, shareCode }: { shareCode: string | null; tags: { slug: string; name: string }[]; named: boolean }) {
  const [mode, setMode] = useState<"solo" | "create" | "join">("solo");
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [room, setRoom] = useState<TankRoomSnapshot | null>(null);
  const [solo, setSolo] = useState(false);
  const [code, setCode] = useState("");
  const [seats, setSeats] = useState(4);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [localHud, setLocalHud] = useState<Arena | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLElement>(null);
  const selected = useRef(new Map<string, HTMLImageElement>());
  const local = useRef<Arena | null>(null);
  const roomState = useRef<TankRoomSnapshot | null>(null);
  const keyboard = useRef(new Set<Control>());
  const held = useRef(new Map<number, Control>());
  const aim = useRef<number | undefined>(undefined);
  const pointShot = useRef(false);
  const aimShotUntil = useRef(0);
  const shotQueued = useRef(false);
  const actionLock = useRef(false);
  const artwork = chosen?.items[0];
  const roomCode = room?.code;
  const playing = solo || !!room?.arena;

  function controls(): Command {
    const pressed = (key: Control) => keyboard.current.has(key) || [...held.current.values()].includes(key);
    const turn = Number(pressed("right")) - Number(pressed("left"));
    return { turn, move: Number(pressed("up")) - Number(pressed("down")), fire: pressed("fire") || pointShot.current || performance.now() < aimShotUntil.current,
      aim: turn ? undefined : aim.current };
  }
  function clear() {
    keyboard.current.clear(); held.current.clear(); aim.current = undefined; pointShot.current = false; shotQueued.current = false; aimShotUntil.current = 0;
  }
  useEffect(() => {
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => { window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", clear); };
  }, []);

  function accept(next: TankRoomSnapshot | null) { roomState.current = next; setRoom(next); if (!next) setRecovering(false); }

  useEffect(() => {
    if (!roomCode) return;
    const cancel = new AbortController();
    let timer = 0;
    let errors = 0;
    async function sync() {
      try {
        const input = document.hidden ? IDLE : controls();
        const queued = shotQueued.current;
        shotQueued.current = false;
        const next = await request<TankRoomSnapshot>({ action: "sync", code: roomCode, input: { ...input, fire: input.fire || queued } },
          AbortSignal.any([cancel.signal, AbortSignal.timeout(4000)]));
        if (!cancel.signal.aborted && !actionLock.current && roomState.current?.code === roomCode) {
          if (errors) { errors = 0; setRecovering(false); }
          accept(next);
        }
      } catch (failure) {
        if (!cancel.signal.aborted && roomState.current?.code === roomCode) {
          const gone = failure instanceof RoomRequestError && failure.status >= 400 && failure.status < 500;
          if (++errors >= 5 || gone) {
            setError(failure instanceof Error ? failure.message : "连接中断。");
            accept(null);
          } else setRecovering(true);
        }
      } finally {
        if (!cancel.signal.aborted) timer = window.setTimeout(sync, errors ? 450 : roomState.current?.arena && !roomState.current.arena.finished ? 45 : 400);
      }
    }
    void sync();
    return () => { cancel.abort(); clearTimeout(timer); };
  }, [roomCode]);

  useEffect(() => {
    if (!playing) return;
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    surface.current?.scrollIntoView({ block: "start", behavior: "instant" });
    surface.current?.focus({ preventScroll: true });
    let frame = 0, last = 0, remaining = 0, hudTime = 0;
    let previous: Arena | null = null;
    let presented: Arena | null = null;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    element.width = ARENA.width * ratio; element.height = ARENA.height * ratio;
    ctx.scale(ratio, ratio);
    function render(now: number) {
      if (!ctx) return;
      const arena = solo ? local.current : roomState.current?.arena;
      if (arena) {
        if (solo && last && !document.hidden && document.hasFocus()) {
          remaining += Math.min((now - last) / 1000, .08);
          while (remaining >= 1 / 60) {
            const command = controls();
            updateArena(arena, 1 / 60, new Map([[PLAYER, { ...command, fire: command.fire || shotQueued.current }], [BOT, pilot(arena, BOT)]]));
            shotQueued.current = false;
            remaining -= 1 / 60;
          }
          if (now - hudTime >= 100) { hudTime = now; setLocalHud({ ...arena, tanks: arena.tanks.map((tank) => ({ ...tank })) }); }
        }
        for (const { skin } of arena.tanks) {
          if (!skin || selected.current.has(skin)) continue;
          const image = new Image(); image.src = skin; selected.current.set(skin, image);
        }
        if (!solo) {
          const factor = Math.min(1, (now - (last || now)) / 45);
          const old = previous && previous.time >= arena.time && previous.finished === arena.finished ? presented : null;
          presented = { ...arena, tanks: arena.tanks.map((tank) => {
            const pose = old?.tanks.find(({ id }) => id === tank.id);
            if (!pose) return tank;
            const angle = Math.atan2(Math.sin(tank.angle - pose.angle), Math.cos(tank.angle - pose.angle));
            return { ...tank, x: pose.x + (tank.x - pose.x) * factor, y: pose.y + (tank.y - pose.y) * factor, angle: pose.angle + angle * factor };
          }) };
          previous = arena;
        }
        drawArena(ctx, presented ?? arena, selected.current, solo ? PLAYER : roomState.current?.player ?? "", reduced.matches);
      }
      last = now;
      frame = requestAnimationFrame(render);
    }
    frame = requestAnimationFrame(render);
    return () => { cancelAnimationFrame(frame); clear(); };
  }, [playing, solo]);

  function startSolo(skin = artwork) {
    clear();
    local.current = createArena([{ id: PLAYER, name: "你", skin: skin?.thumb ?? null }, { id: BOT, name: "巡场机", skin: null }]);
    setLocalHud({ ...local.current }); setError(""); setSolo(true);
    surface.current?.focus({ preventScroll: true });
  }

  async function lobby(action: string, skin = artwork) {
    if (actionLock.current || !skin) return;
    actionLock.current = true; setBusy(true); setError("");
    try {
      if (action === "leave") { accept(null); clear(); }
      const next = await request<TankRoomSnapshot>({ action, item: skin.id, seats, code: room?.code ?? code.trim().toUpperCase() });
      if (action !== "leave") accept(next);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "连接中断。"); }
    finally { setBusy(false); actionLock.current = false; }
  }

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const tank = (solo ? local.current?.tanks : roomState.current?.arena?.tanks)?.find(({ id }) => id === (solo ? PLAYER : roomState.current?.player));
    if (!tank) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * ARENA.width;
    const y = (event.clientY - rect.top) / rect.height * ARENA.height;
    aim.current = Math.atan2(y - tank.y, x - tank.x);
  }

  const modes = { solo: "单人试炼", create: "创建房间", join: "加入房间" };
  const online = mode !== "solo";
  const validCode = /^[0-9a-f]{8}$/i.test(code.trim());
  function select(next: typeof mode) {
    setMode(next);
    setError("");
  }
  const arena = solo ? localHud : room?.arena;
  const headline = arena?.finished ? (arena.winner ? (arena.winner === (solo ? PLAYER : room?.player) ? "你赢得了本场" : "本场胜者 · " + arena.tanks.find(({ id }) => id === arena.winner)?.name) : "本场平局") : null;
  return <div className="space-y-4">
    {error && <p role="alert" className="border border-vermilion px-3 py-2 text-sm">{error}</p>}
    {recovering && <p role="status" className="text-sm text-bone-dim">正在重新连接房间…</p>}
    <div hidden={playing || !!room}>
      <GameLobby game="tank" shareCode={shareCode} tags={tags} active={modes[mode]}
        tip="用方向键或屏幕按钮移动，留意墙上的反弹路线。"
        busy={busy} disabled={(online && !named) || (mode === "join" && !validCode)}
        startLabel={online ? modes[mode] : "开始游戏"}
        modes={[
          { label: modes.solo, select: () => select("solo"), description: "和巡场机一对一练习，随时可以退出重来。" },
          { label: modes.create, select: () => select("create"), description: "选择房间人数，把房间号发给朋友。至少两人到齐后由你开始对战。" },
          { label: modes.join, select: () => select("join"), description: "输入朋友发来的 8 位房间号，进入后等待房主开始对战。" },
        ]}
        onChoose={(choice) => {
          setChosen(choice);
          if (mode === "solo") startSolo(choice.items[0]);
          else void lobby(mode, choice.items[0]);
        }}>
        {online && (!named ? <p className="text-sm text-bone-dim">联机需要访客名字，请先在
          <a href="/" className="mx-1 underline">陈列室</a>留名。</p> :
          mode === "create" ? <label className="flex items-center gap-3 text-sm">房间人数
            <select className={playField} value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
              {[2, 3, 4].map((n) => <option key={n} value={n}>{n} 人房</option>)}
            </select>
          </label> : <label className="flex flex-wrap items-center gap-3 text-sm">房间号
            <input className={playField + " w-40 uppercase"} maxLength={8} placeholder="8 位房间号" value={code}
              onChange={(event) => setCode(event.target.value.trim())} autoCapitalize="characters" spellCheck={false} />
            {!!code && !validCode && <span className="text-bone-dim">请输入 8 位数字或字母 A–F</span>}
          </label>)}
      </GameLobby>
    </div>
    {room && !playing && <section className="tank-panel space-y-4" aria-label="联机房间">
      <p className="font-mono-label">房间 <strong className="select-all text-[#ffd17d]">{room.code}</strong> · {room.players.length} / {room.seats}</p>
      <p className="text-sm text-bone-dim">{room.host === room.player
        ? "将上方房间号发给朋友，至少两人即可开始。" : "已加入房间，等待房主开始对战。"}</p>
      <ul className="flex flex-wrap gap-2">{room.players.map((player) => <li className="border border-hair px-2 py-1" key={player.id}>{player.name}{room.host === player.id && " · 房主"}</li>)}</ul>
      <div className="flex gap-2">{room.host === room.player && <button className={playButton} disabled={busy || room.players.length < 2} onClick={() => void lobby("start")}>开始对战</button>}<button className={playButton} disabled={busy} onClick={() => void lobby("leave")}>离开房间</button></div>
    </section>}
    {playing && <section ref={surface} tabIndex={0} aria-label="波波动荡对战区" className="tank-panel scroll-mt-12 space-y-3"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) clear(); }}
      onKeyDown={(event) => { const key = keys[event.key.toLowerCase() as keyof typeof keys] ?? keys[event.key as keyof typeof keys]; if (!key || event.target !== event.currentTarget) return; event.preventDefault(); keyboard.current.add(key); if (key === "fire" && !event.repeat) shotQueued.current = true; }}
      onKeyUp={(event) => { const key = keys[event.key.toLowerCase() as keyof typeof keys] ?? keys[event.key as keyof typeof keys]; if (key) { keyboard.current.delete(key); if (key === "left" || key === "right") aim.current = undefined; } }}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-label text-sm">
        <span className="mr-auto tabular-nums">剩余 {Math.ceil(arena?.time ?? ARENA.roundSeconds)} 秒</span>
        {arena?.tanks.map((tank) => <span key={tank.id} style={{ color: tank.color }}>{tank.name} <span aria-label={tank.hp + " 点装甲"}>{"◆".repeat(tank.hp) + "◇".repeat(3 - tank.hp)}</span></span>)}
      </header>
      <div className="tank-field relative mx-auto">
        <canvas ref={canvas} className="block aspect-[45/29] w-full cursor-crosshair touch-none" aria-label="坦克竞技场"
          onPointerMove={point} onPointerDown={(event) => { surface.current?.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId); point(event); pointShot.current = true; aimShotUntil.current = performance.now() + 900; }}
          onPointerUp={() => { pointShot.current = false; }} onLostPointerCapture={() => { pointShot.current = false; }} />
        {headline && <div className="tank-result" role="status"><h2 className="font-serif text-3xl">{headline}</h2>
          {solo ? <button className={playButton} onClick={() => startSolo()}>再战一场</button> : room?.host === room?.player && <button className={playButton} onClick={() => void lobby("start")} disabled={busy || !room || room.players.length < 2}>再战一场</button>}</div>}
      </div>
      <div className="tank-controls" aria-label="坦克触屏操作">{buttons.map(([key, label, name]) =>
        <button type="button" key={key} className={playButton} aria-label={name} disabled={Boolean(headline)}
          onPointerDown={(event) => { event.preventDefault(); surface.current?.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId); held.current.set(event.pointerId, key); if (key === "fire") shotQueued.current = true; }}
          onPointerUp={(event) => { held.current.delete(event.pointerId); }} onLostPointerCapture={(event) => { held.current.delete(event.pointerId); }}
          onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); keyboard.current.add(key); if (key === "fire") shotQueued.current = true; } }}
          onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") keyboard.current.delete(key); }} onBlur={() => keyboard.current.delete(key)}>{label}</button>)}</div>
      <div className="flex flex-wrap items-center gap-3"><p className="mr-auto text-xs text-bone-dim">WASD / 方向键驾驶，空格开火。炮弹会撞墙反弹。</p>
        <button className={playButton} disabled={busy} onClick={() => { if (solo) setSolo(false); else void lobby("leave"); }}>退出对战</button></div>
    </section>}
  </div>;
}
