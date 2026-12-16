"use client";

import { useRef, useState, type ReactNode } from "react";
import { PICKERS, type GameId } from "@/lib/play/catalog";
import { BoboPicker, type ChosenSet } from "./BoboPicker";
import { GameSettings, GUIDES } from "./GameSettings";
import { readPlaySettings, savePlaySettings, type PlaySettings } from "./settings";
import styles from "./lobby.module.css";

type Option = {
  label: string;
  description: string;
  select: () => void;
  unavailable?: string;
};

type Props = {
  game: GameId;
  modes: Option[];
  active: string;
  tip: string;
  tags: { slug: string; name: string }[];
  shareCode: string | null;
  onChoose: (choice: ChosenSet) => void;
  fixed?: ChosenSet | null;
  trails?: readonly PlaySettings["trail"][];
  children?: ReactNode;
  startLabel?: string;
  disabled?: boolean;
  busy?: boolean;
};

export function GameLobby({ game, modes, active, tip, tags, shareCode, onChoose, fixed, trails,
  children, startLabel, disabled, busy }: Props) {
  const [settings, setSettings] = useState<PlaySettings | null>(null);
  const guide = useRef<HTMLDetailsElement>(null);
  const selected = modes.find((mode) => mode.label === active);
  return (
    <fieldset className={styles.lobby} disabled={busy} aria-label="开局设置">
      <div className={styles.heading}>
        <h2><span className="font-mono-label">01</span>{game === "runner" ? "选择路线" : "选择模式"}</h2>
        {game !== "tank" && <button className={styles.link} type="button"
          onClick={() => setSettings(readPlaySettings())}>游戏设置</button>}
      </div>
      <div className={styles.modes}>
        {modes.map(({ label, select, unavailable }) => (
          <button key={label} type="button" aria-pressed={active === label} disabled={!!unavailable}
            onClick={select} title={unavailable}>
            {label}{unavailable && <small>{unavailable}</small>}
          </button>
        ))}
      </div>
      <p className={styles.rule} aria-live="polite">{selected?.description}</p>
      {children}
      <details className={styles.guide} ref={guide}>
        <summary><span>玩法</span>{tip}</summary>
        <ul>{GUIDES[game].map(([symbol, text]) =>
          <li key={symbol}><span aria-hidden="true">{symbol}</span>{text}</li>)}</ul>
      </details>
      <BoboPicker game={game} config={PICKERS[game]} tags={tags} shareCode={shareCode}
        fixed={fixed} startLabel={busy ? "正在连接…" : startLabel} disabled={disabled || busy}
        onChoose={onChoose} />
      {settings && <GameSettings settings={settings} game={game} trails={trails}
        onChange={(next) => { setSettings(next); savePlaySettings(next); }}
        onClose={() => setSettings(null)} onGuide={() => {
          setSettings(null);
          if (guide.current) {
            guide.current.open = true;
            guide.current.querySelector("summary")?.focus();
          }
        }} />}
    </fieldset>
  );
}
