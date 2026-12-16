"use client";

import { useEffect, useRef } from "react";
import type { GameId } from "@/lib/play/catalog";
import { playButton } from "./PlayUI";
import type { PlaySettings } from "./settings";
import "./feedback.css";

export const GUIDES: Record<GameId, readonly [string, string][]> = {
  merge: [["↔", "拖动或用左右方向键瞄准。"], ["↓", "松手或按空格投下波波。"], ["◉", "相同等级相碰就会合成。"]],
  ninja: [["↗", "按住并快速划过波波，键盘用方向键瞄准、空格切割。"], ["✕", "留意带引线的炸弹。"]],
  runner: [["↑", "轻点跳跃区域或按空格，空中可再跳一次。"], ["↓", "轻点滑铲区域或按下方向键，从横梁下方滑过。"]],
  tank: [["↔", "用方向键驾驶，或按住下方操纵按钮。"], ["◎", "空格开火，炮弹会撞墙反弹。"]],
};

export function GameSettings({ game, settings, onChange, onGuide, onClose, trails }: {
  game: GameId; settings: PlaySettings; onChange: (settings: PlaySettings) => void;
  onGuide: () => void; onClose: () => void; trails?: readonly PlaySettings["trail"][];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const flags = [
    ["music", "音乐（预留）"], ["vibration", "震动反馈"], ["shake", "画面抖动"],
    ["leftHand", "左手模式"], ["assist", "辅助模式（上榜标记为「辅」）"],
    ...(game === "ninja" ? [["hoverCut", "鼠标移动即切"]] as const : []),
  ] as const;
  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); onClose(); }}
      aria-label="游戏设置" className="m-auto w-[min(24rem,92vw)] border border-hair bg-ink p-5 text-bone backdrop:bg-black/65">
      <div className="space-y-3">
        <h2 className="font-serif text-xl">游戏设置</h2>
        <label className="block text-sm">音效音量 {settings.volume}
          <input className="block w-full accent-vermilion" type="range" min="0" max="100"
            value={settings.volume} onChange={(event) => onChange({ ...settings, volume: Number(event.target.value) })} />
        </label>
        {flags.filter(([key]) => key !== "vibration" || typeof navigator.vibrate === "function").map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-vermilion" checked={settings[key]}
              onChange={(event) => onChange({ ...settings, [key]: event.target.checked })} />{label}
          </label>
        ))}
        {trails && <label className="flex items-center gap-2 text-sm">主角拖尾
          <select className="border border-hair bg-ink p-1" value={trails.includes(settings.trail) ? settings.trail : ""}
            onChange={(event) => onChange({ ...settings, trail: event.target.value as PlaySettings["trail"] })}>
            <option value="">关闭</option>
            {trails.includes("red") && <option value="red">朱红线条</option>}
            {trails.includes("stars") && <option value="stars">骨白星点</option>}
            {trails.includes("gold") && <option value="gold">金色光带</option>}
          </select>
        </label>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={playButton} onClick={onGuide}>重新查看引导</button>
          <button type="button" className={playButton} onClick={onClose}>完成</button>
        </div>
      </div>
    </dialog>
  );
}
