"use client";

import { useState } from "react";

type EntryState = "queued" | "uploading" | "done" | "failed";

/** Matches the server-side clamp in the upload route, so nothing is silently truncated. */
const TITLE_MAX = 80;

type Entry = {
  id: string;
  file: File;
  name: string;
  /** Optional work title; empty leaves the item untitled and the file name stands in for it. */
  title: string;
  size: number;
  progress: number;
  state: EntryState;
  message: string;
};

type UploadOutcome = { ok: boolean; message: string };

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseOutcome(xhr: XMLHttpRequest): UploadOutcome {
  let payload: unknown = null;
  try {
    payload = JSON.parse(xhr.responseText);
  } catch {
    payload = null;
  }
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const serverError = record && typeof record.error === "string" ? record.error : "";
  const succeeded =
    xhr.status >= 200 && xhr.status < 300 && record !== null && record.ok === true;
  if (succeeded) {
    const deduped = record !== null && record.deduped === true;
    return {
      ok: true,
      message: deduped ? "这张以前投过，已在待审队列里" : "已提交，等待管理员审核",
    };
  }
  return { ok: false, message: serverError || `上传失败（HTTP ${xhr.status}）` };
}

function uploadOne(entry: Entry, nickname: string, onProgress: (percent: number) => void): Promise<UploadOutcome> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/api/upload");
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.setRequestHeader("x-file-name", encodeURIComponent(entry.name));
    if (nickname) xhr.setRequestHeader("x-uploader-name", encodeURIComponent(nickname));
    // The server decodes this with decodeURIComponent, so CJK titles survive the header trip.
    if (entry.title.trim()) xhr.setRequestHeader("x-item-title", encodeURIComponent(entry.title.trim()));
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    });
    xhr.addEventListener("load", () => resolve(parseOutcome(xhr)));
    xhr.addEventListener("error", () => resolve({ ok: false, message: "网络断了，请再试一次" }));
    xhr.addEventListener("abort", () => resolve({ ok: false, message: "上传被取消" }));
    xhr.send(entry.file);
  });
}

export function UploadForm({ maxMb, maxFiles, visitorName }: { maxMb: number; maxFiles: number; visitorName: string | null }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const maxBytes = maxMb * 1024 * 1024;

  function toEntry(file: File): Entry {
    const tooBig = file.size > maxBytes;
    return {
      id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
      file,
      name: file.name,
      title: "",
      size: file.size,
      progress: 0,
      state: tooBig ? "failed" : "queued",
      message: tooBig ? `超过 ${maxMb}MB 上限` : "",
    };
  }

  function addFiles(incoming: FileList | null) {
    if (!incoming) return;
    const list = Array.from(incoming);
    if (list.length === 0) return;
    const room = Math.max(0, maxFiles - entries.length);
    const accepted = list.slice(0, room);
    setNotice(
      list.length > accepted.length
        ? `一次最多 ${maxFiles} 个文件，多出来的 ${list.length - accepted.length} 个已忽略`
        : "",
    );
    if (accepted.length === 0) return;
    setEntries((prev) => [...prev, ...accepted.map(toEntry)]);
  }

  function patchEntry(id: string, patch: Partial<Entry>) {
    setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  }

  async function startUpload() {
    if (busy) return;
    const queue = entries.filter((entry) => entry.state === "queued");
    if (queue.length === 0) return;
    setBusy(true);
    setNotice("");
    for (const entry of queue) {
      patchEntry(entry.id, { state: "uploading", progress: 0, message: "上传中…" });
      const outcome = await uploadOne(entry, nickname.trim(), (percent) =>
        patchEntry(entry.id, { progress: percent }),
      );
      patchEntry(
        entry.id,
        outcome.ok
          ? { state: "done", progress: 100, message: outcome.message }
          : { state: "failed", message: outcome.message },
      );
    }
    setBusy(false);
  }

  const queuedCount = entries.filter((entry) => entry.state === "queued").length;

  return (
    <div className="mt-8 space-y-5">
      {visitorName ? <p className="border border-hair px-3 py-2 text-sm text-bone-dim">
        投稿署名 <strong className="ml-2 text-bone">{visitorName}</strong>
      </p> : <label className="block text-sm text-bone-dim">
        昵称（选填）
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={40}
          placeholder="想让墙上显示的名字"
          className="mt-1 w-full border border-hair bg-ink-2 px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim"
        />
      </label>}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-2 border border-dashed px-6 py-12 text-center transition ${
          dragging ? "border-bone bg-ink-2" : "border-hair"
        }`}
      >
        <p className="text-sm text-bone">把图片 / GIF / 视频拖到这里</p>
        <p className="text-xs text-bone-dim">
          一次最多 {maxFiles} 个，单个不超过 {maxMb}MB
        </p>
        <input
          id="upload-input"
          type="file"
          multiple
          accept="image/*,video/*"
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
          className="sr-only"
        />
        <label
          htmlFor="upload-input"
          className="mt-2 cursor-pointer border border-bone/30 px-4 py-2 text-sm text-bone transition hover:bg-ink-2"
        >
          选择文件
        </label>
      </div>

      {notice ? <p className="text-xs text-vermilion">{notice}</p> : null}

      {entries.length > 0 ? (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="border border-hair px-3 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-sm text-bone" title={entry.name}>
                  {entry.name}
                </p>
                <span className="shrink-0 font-mono-label text-[11px] text-bone-dim">
                  {formatSize(entry.size)}
                </span>
              </div>
              <div className="mt-2 h-1 w-full bg-hair">
                <div
                  className={`h-1 transition-all ${
                    entry.state === "failed" ? "bg-vermilion" : "bg-bone"
                  }`}
                  style={{ width: `${entry.state === "queued" ? 0 : entry.progress}%` }}
                />
              </div>
              <p
                className={`mt-2 text-xs ${
                  entry.state === "failed"
                    ? "text-vermilion"
                    : entry.state === "done"
                      ? "text-bone"
                      : "text-bone-dim"
                }`}
              >
                {entry.state === "queued"
                  ? "排队中"
                  : entry.state === "uploading"
                    ? `${entry.progress}% · ${entry.message}`
                    : entry.message}
              </p>
              <label className="mt-2 flex items-center gap-2 text-[11px] text-bone-dim">
                作品名（选填）
                <input
                  value={entry.title}
                  onChange={(event) => patchEntry(entry.id, { title: event.target.value })}
                  maxLength={TITLE_MAX}
                  disabled={entry.state !== "queued"}
                  placeholder="留空就用文件名"
                  className="min-w-0 flex-1 border border-hair bg-ink-2 px-2 py-1 text-xs text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim disabled:opacity-40"
                />
              </label>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void startUpload()}
          disabled={busy || queuedCount === 0}
          className="border border-bone/30 bg-bone px-5 py-2 text-sm font-medium text-ink transition hover:bg-bone-dim disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "上传中…" : queuedCount > 0 ? `上传 ${queuedCount} 个文件` : "开始上传"}
        </button>
        {entries.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setEntries([]);
              setNotice("");
            }}
            disabled={busy}
            className="border border-hair px-4 py-2 text-sm text-bone-dim transition hover:text-bone disabled:opacity-40"
          >
            清空列表
          </button>
        ) : null}
      </div>
    </div>
  );
}
