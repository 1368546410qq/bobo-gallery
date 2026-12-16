"use client";

import { useEffect, useRef, useState } from "react";

type Message = { role: "assistant" | "user"; content: string };
const suggestions = ["第一次来，怎么逛？", "怎样把我的作品投到陈列室？"];

export default function BoboGuide({ configured, avatarUrl }: { configured: boolean; avatarUrl: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const avatar = avatarUrl && avatarUrl !== failedAvatar ? avatarUrl : null;
  useEffect(() => { if (dialog.current?.open) bottom.current?.scrollIntoView({ block: "nearest" }); }, [messages, busy, error]);

  async function send(value: string) {
    const content = value.trim();
    if (!content || !configured || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const history: Message[] = [...messages, { role: "user", content }];
    try {
      const result = await fetch("/api/bobo", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-9) }) });
      if (result.status === 403) {
        dialog.current?.close();
        setDisabled(true);
        return;
      }
      const data = await result.json();
      if (!result.ok) { setError(data.message); return; }
      setMessages([...history, { role: "assistant", content: data.reply }]);
      setInput("");
    } catch { setError("连接中断，发给波波的话还在输入框里。"); }
    finally { pending.current = false; setBusy(false); }
  }

  if (disabled) return null;
  return <>
    <button type="button" aria-haspopup="dialog" aria-label="和波波聊聊" title="和波波聊聊"
      className="bar-quiet inline-flex shrink-0 items-center justify-center gap-1.5 max-[540px]:size-10"
      onClick={() => dialog.current?.showModal()}>
      {avatar
        ? <img src={avatar} alt="" className="size-6 rounded-full object-cover" onError={() => setFailedAvatar(avatar)} />
        : <span className="text-base text-vermilion" aria-hidden="true">✦</span>}
      <span className="hidden min-[540px]:inline">和波波聊聊</span>
    </button>
    <dialog ref={dialog} className="bobo-guide" aria-labelledby="bobo-guide-title">
      <header className="flex items-center gap-3 border-b border-hair p-4">
        <span className="bobo-guide-avatar shrink-0 overflow-hidden" data-thinking={busy} aria-hidden="true">
          {avatar ? <img src={avatar} alt="" className="size-full object-cover" onError={() => setFailedAvatar(avatar)} /> : <><i /><i /></>}
        </span>
        <div className="mr-auto"><h2 id="bobo-guide-title" className="font-serif text-xl">波波</h2><p className="text-xs text-bone-dim">AI 数字馆员</p></div>
        <button type="button" aria-label="关闭波波对话" className="min-h-10 min-w-10 border border-hair" onClick={() => dialog.current?.close()}>×</button>
      </header>
      <div className="bobo-guide-scroll" role="log" aria-live="polite">
        <p className="text-bone-dim">你好，我是波波。想认识这间陈列室，还是找点好玩的？</p>
        {configured && messages.length === 0 && <div className="flex flex-wrap gap-2">{suggestions.map((suggestion) =>
          <button type="button" key={suggestion} disabled={busy} className="border border-hair px-2 py-1 text-xs" onClick={() => { setInput(suggestion); void send(suggestion); }}>{suggestion}</button>)}</div>}
        {messages.map(({ role, content }, index) => <div className="bobo-message" data-role={role} key={index}><span className="block text-xs text-bone-dim">{role === "assistant" ? "波波" : "你"}</span>{content}</div>)}
        {busy && <p className="text-bone-dim">波波正在想…</p>}
        {error && <p role="alert" className="text-vermilion">{error}</p>}
        {!configured && <p>波波还没开口。请等馆员完成对话配置。</p>}
        <div ref={bottom} />
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void send(input); }} className="flex gap-2 border-t border-hair p-4">
        <input aria-label="对波波说" className="min-w-0 flex-1 border border-hair bg-ink px-3 py-2" maxLength={1500} value={input} readOnly={busy} disabled={!configured} onChange={(event) => setInput(event.target.value)} placeholder="对波波说…" />
        <button type="submit" className="border border-vermilion px-3" disabled={!configured || busy || !input.trim()}>发送</button>
      </form>
    </dialog>
  </>;
}
