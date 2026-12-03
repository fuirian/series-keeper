"use client";

import { useActionState } from "react";
import { updateNickname } from "@/app/actions/auth";
import { FieldError, inputClass } from "@/components/form";
import { NICKNAME_MAX } from "@/lib/nickname";

/** 마이페이지: 닉네임 보기·바꾸기 (선택, 비우면 이메일 앞부분이 보인다) */
export function NicknameForm({ current, fallback }: { current: string | null; fallback: string }) {
  const [state, action, pending] = useActionState(updateNickname, undefined);
  const value = state?.value ?? current ?? "";

  return (
    <form action={action} className="flex flex-col gap-1.5" noValidate>
      <div className="flex max-w-md gap-2">
        <input
          // 저장 후 서버 값으로 다시 그린다
          key={value}
          id="nickname"
          name="nickname"
          defaultValue={value}
          maxLength={NICKNAME_MAX}
          placeholder={`비워 두면 '${fallback}'로 보여요`}
          aria-label="닉네임"
          aria-invalid={!!state?.error}
          aria-describedby="nickname-error"
          className={inputClass}
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-md bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "저장 중…" : "저장"}
        </button>
      </div>
      <FieldError id="nickname-error" message={state?.error} />
      {state?.message && <p className="text-xs text-teal-700 dark:text-teal-300">{state.message}</p>}
    </form>
  );
}
