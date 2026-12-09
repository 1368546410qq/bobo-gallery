"use client";

import { useActionState } from "react";
import { loginAction } from "../../../lib/admin-actions";

const inputClass =
  "mt-1 w-full rounded-sm border border-hair bg-ink-2 px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim";

export function LoginForm({ defaultUsername }: { defaultUsername: string }) {
  const [state, formAction, pending] = useActionState<
    { ok: boolean; message: string } | null,
    FormData
  >(loginAction, null);

  return (
    <form action={formAction} className="mt-8 space-y-4">
      <label className="block text-sm text-bone-dim">
        用户名
        <input
          name="username"
          defaultValue={defaultUsername}
          autoComplete="username"
          required
          className={inputClass}
        />
      </label>
      <label className="block text-sm text-bone-dim">
        密码
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </label>
      {state && !state.ok ? (
        <p className="text-sm text-vermilion" role="alert">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full border border-bone/30 bg-bone px-4 py-2 text-sm font-medium text-ink transition hover:bg-bone-dim disabled:opacity-50"
      >
        {pending ? "登录中…" : "登录"}
      </button>
      <p className="text-xs leading-relaxed text-bone-dim">
        默认账号 {defaultUsername}，可在 .env.local 的 ADMIN_USERNAME / ADMIN_PASSWORD 中修改；
        连续 5 次失败会被锁定 15 分钟。
      </p>
    </form>
  );
}
