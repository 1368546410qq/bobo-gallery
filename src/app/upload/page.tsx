import type { Metadata } from "next";
import Link from "next/link";
import { env } from "../../lib/env";
import { getVisitor } from "../../lib/visitor";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "投稿" };

export default async function UploadPage() {
  const visitor = await getVisitor();
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14">
      <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
        Contribution
      </p>
      <h1 className="mt-3 font-serif-cn text-3xl text-bone">投一张进来</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-bone-dim">
        不用登录，拖进来就行。图片、GIF、视频都可以，单个最大 {env.MAX_UPLOAD_MB}MB。
        每张图可以顺手起个名字，留空就用文件名。
        所有投稿先进待审队列，管理员通过后才会出现在公开墙上。
      </p>

      <UploadForm maxMb={env.MAX_UPLOAD_MB} maxFiles={10} visitorName={visitor?.name ?? null} />

      <footer className="mt-10 flex items-center justify-between border-t border-hair pt-4 text-xs text-bone-dim">
        <span>只保存图片本身与上传者昵称；IP 地址只以单向哈希形式留档，用于配额与风控。</span>
        <Link href="/" className="hover:text-bone">
          回到陈列室
        </Link>
      </footer>
    </main>
  );
}
