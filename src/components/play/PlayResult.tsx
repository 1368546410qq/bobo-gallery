"use client";

import { useState, type ReactNode } from "react";
import { NameGate } from "@/components/social/NameGate";
import { submitGameScore } from "@/lib/play/actions";
import type { ScoreMode } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { encodeSet } from "@/lib/play/share";
import type { ChosenSet } from "./BoboPicker";
import type { RoundResult } from "./GameShell";
import { playButton, playField, playMeta } from "./PlayUI";

export function PlayResult({ chosen, round, named, replay, repick, onScored, mode, details, stats }: {
  mode?: ScoreMode; details?: ReactNode;
  stats?: readonly (readonly [string, ReactNode])[];
  chosen: ChosenSet; round: RoundResult; named: boolean;
  replay: () => void; repick: () => void;
  onScored: (board: Leaderboard) => void;
}) {
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [needsName, setNeedsName] = useState(false);
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState("");
  const code = encodeSet(chosen.set);

  async function submit() {
    if (!mode || pending || submitted) return;
    setPending(true);
    try {
      const result = await submitGameScore(mode, round.score, round.durationMs, code, round.period, round.assisted);
      if (result.ok) {
        setSubmitted(true);
        onScored(result.board);
        setNotice(result.newRecord ? "新纪录 · 成绩已上榜。" : "成绩已保存 · 未超过个人纪录。");
      } else {
        if (result.needsName && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        setNeedsName(Boolean(result.needsName));
        setNotice(result.message);
      }
    } catch {
      setNotice("暂时无法提交，请重试。");
    } finally {
      setPending(false);
    }
  }

  async function share() {
    const url = new URL(`/play/${chosen.set.game}`, location.origin);
    if (mode === "g1-test") url.searchParams.set("test", "1");
    url.searchParams.set("set", code);
    setLink(url.href);
    try { await navigator.clipboard.writeText(url.href); setNotice("链接已复制。"); }
    catch { setNotice("请手动复制下方链接。"); }
  }

  return (
    <section aria-label="本局结算" className="space-y-3 border-t border-hair pt-4">
      <h2 className="font-serif text-xl">本局结算 · {round.score} 分
        {round.newRecord && <span className="play-record-stamp ml-3 inline-block border border-vermilion px-1.5 py-0.5 align-middle text-xs text-vermilion">新纪录</span>}
      </h2>
      {details}
      {stats && <dl className="grid grid-cols-2 gap-x-5 gap-y-2 border-y border-hair py-3 tabular-nums">
        {stats.map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
          <dt className={playMeta}>{label}</dt><dd>{value}</dd>
        </div>)}
      </dl>}
      <p className={playMeta}>用时 {(round.durationMs / 1000).toFixed(1)} 秒 · 本局标本</p>
      <ul className="flex flex-wrap gap-3">
        {chosen.items.map((item) => (
          <li key={item.id}>
            <a href={`/#plate-${encodeURIComponent(item.id)}`} className="block w-20 text-xs hover:text-vermilion" title={item.name}>
              {item.thumb ? <img src={item.thumb} alt="" className="aspect-square w-full object-cover" /> : null}
              <span className="block truncate">{item.name}</span>
            </a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {mode && <button className={playButton} type="button" onClick={() => void submit()} disabled={pending || submitted}>
          {pending ? "正在提交…" : submitted ? "已提交" : "提交成绩"}
        </button>}
        <button className={playButton} type="button" onClick={replay}>再来一局</button>
        <button className={playButton} type="button" onClick={repick}>换一套波波</button>
        <button className={playButton} type="button" onClick={() => void share()}>分享这套波波</button>
      </div>
      {link && <input className={`${playField} w-full`} readOnly aria-label="分享链接" value={link} onFocus={(event) => event.target.select()} />}
      {notice && <p role="status" className="text-sm text-bone-dim">{notice}</p>}
      {needsName && !named && <NameGate startOpen />}
    </section>
  );
}
