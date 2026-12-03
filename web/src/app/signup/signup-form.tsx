"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "@/app/actions/auth";
import { FieldError, FormMessage, inputClass, submitClass } from "@/components/form";
import { NICKNAME_MAX } from "@/lib/nickname";

const termsLinkClass = "font-medium text-primary-strong underline underline-offset-4";

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, undefined);
  const errors = state?.errors ?? {};

  if (state?.success) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage message={state.message} />
        <Link href="/login" className={`${submitClass} text-center`}>
          로그인하러 가기
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">
          이메일
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          defaultValue={state?.values?.email}
          aria-invalid={!!errors.email}
          aria-describedby="email-error"
          className={inputClass}
        />
        <FieldError id="email-error" message={errors.email} />
      </div>

      <div>
        <label htmlFor="nickname" className="mb-1 block text-sm font-medium">
          닉네임 <span className="font-normal text-black/50 dark:text-white/50">(선택)</span>
        </label>
        <input
          id="nickname"
          name="nickname"
          autoComplete="nickname"
          maxLength={NICKNAME_MAX}
          placeholder="예: 하린스튜디오"
          defaultValue={state?.values?.nickname}
          aria-invalid={!!errors.nickname}
          aria-describedby="nickname-error nickname-hint"
          className={inputClass}
        />
        {errors.nickname ? (
          <FieldError id="nickname-error" message={errors.nickname} />
        ) : (
          <p id="nickname-hint" className="mt-1 text-xs text-black/50 dark:text-white/50">
            화면에 이메일 대신 보여요. 나중에 마이페이지에서 바꿀 수 있어요.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">
          비밀번호
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          aria-describedby="password-error password-hint"
          className={inputClass}
        />
        {errors.password ? (
          <FieldError id="password-error" message={errors.password} />
        ) : (
          <p id="password-hint" className="mt-1 text-xs text-black/50 dark:text-white/50">
            영문과 숫자를 포함해 8자 이상
          </p>
        )}
      </div>

      <div>
        <label htmlFor="passwordConfirm" className="mb-1 block text-sm font-medium">
          비밀번호 확인
        </label>
        <input
          id="passwordConfirm"
          name="passwordConfirm"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.passwordConfirm}
          aria-describedby="passwordConfirm-error"
          className={inputClass}
        />
        <FieldError id="passwordConfirm-error" message={errors.passwordConfirm} />
      </div>

      <div>
        <label className="flex items-start gap-2 text-sm">
          <input
            name="terms"
            type="checkbox"
            aria-invalid={!!errors.terms}
            aria-describedby="terms-error"
            className="mt-0.5"
          />
          <span>
            {/* 새 탭으로 열어 입력하던 가입 정보가 지워지지 않게 한다 */}
            <Link href="/terms" target="_blank" rel="noopener noreferrer" className={termsLinkClass}>
              이용약관
            </Link>
            과{" "}
            <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={termsLinkClass}>
              개인정보 처리방침
            </Link>
            에 동의합니다. 업로드하는 영상은 본인이 권리를 가진 영상이어야 하며, 만 14세 이상만 가입할 수 있습니다.
          </span>
        </label>
        <FieldError id="terms-error" message={errors.terms} />
      </div>

      <FormMessage message={state?.message} />

      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? "확인 중…" : "회원가입"}
      </button>

      <p className="text-center text-sm text-black/60 dark:text-white/60">
        이미 계정이 있나요?{" "}
        <Link href="/login" className="font-medium text-primary-strong underline underline-offset-4">
          로그인
        </Link>
      </p>
    </form>
  );
}
