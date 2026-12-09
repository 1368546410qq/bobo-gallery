import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "../../../lib/auth";
import { env } from "../../../lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "管理员登录" };

export default async function AdminLoginPage() {
  if (await getSession()) redirect("/admin");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-16">
      <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
        Bobo Gallery · Admin
      </p>
      <h1 className="mt-3 font-serif-cn text-3xl text-bone">管理员登录</h1>
      <p className="mt-2 text-sm leading-relaxed text-bone-dim">
        登录后可以审核投稿、整理条目并查看审计日志。
      </p>
      <LoginForm defaultUsername={env.ADMIN_USERNAME} />
    </main>
  );
}
