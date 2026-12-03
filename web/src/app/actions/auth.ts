"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nicknameError, normalizeNickname } from "@/lib/nickname";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_CONFIGURED = "Supabase 설정이 필요합니다. web/.env.local에 키를 넣어 주세요.";

/* ───────── 회원가입 ───────── */

export type SignupField = "email" | "nickname" | "password" | "passwordConfirm" | "terms";

export type SignupState = {
  errors?: Partial<Record<SignupField, string>>;
  message?: string;
  success?: boolean;
  values?: { email: string; nickname?: string };
} | undefined;

function validateSignup(email: string, password: string, passwordConfirm: string, terms: boolean) {
  const errors: Partial<Record<SignupField, string>> = {};

  if (!email) errors.email = "이메일을 입력해 주세요.";
  else if (!EMAIL_RE.test(email)) errors.email = "이메일 형식이 올바르지 않습니다.";

  if (password.length < 8) errors.password = "비밀번호는 8자 이상이어야 합니다.";
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
    errors.password = "비밀번호에 영문과 숫자를 모두 넣어 주세요.";

  if (passwordConfirm !== password) errors.passwordConfirm = "비밀번호가 일치하지 않습니다.";

  if (!terms) errors.terms = "약관에 동의해야 가입할 수 있습니다.";

  return errors;
}

/** 확인 메일 링크가 돌아올 주소. 배포 환경에서는 NEXT_PUBLIC_SITE_URL을 쓴다. */
async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const email = String(formData.get("email") ?? "").trim();
  const nickname = normalizeNickname(String(formData.get("nickname") ?? ""));
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const terms = formData.get("terms") === "on";

  const errors = validateSignup(email, password, passwordConfirm, terms);
  const nickError = nicknameError(nickname);
  if (nickError) errors.nickname = nickError;
  const values = { email, nickname };
  if (Object.keys(errors).length > 0) return { errors, values };
  if (!isSupabaseConfigured) return { message: NOT_CONFIGURED, values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await siteOrigin()}/auth/callback`,
      // 닉네임은 선택: 적었을 때만 사용자 정보에 넣는다
      ...(nickname ? { data: { nickname } } : {}),
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return { errors: { password: "더 강한 비밀번호를 써 주세요." }, values };
    }
    if (error.code === "over_email_send_rate_limit") {
      return { message: "메일 발송 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.", values };
    }
    return { message: "가입에 실패했습니다. 잠시 후 다시 시도해 주세요.", values };
  }

  // 이메일 인증을 끈 프로젝트면 바로 세션이 생긴다
  if (data.session) {
    revalidatePath("/", "layout");
    redirect("/");
  }

  // 이미 가입된 이메일이어도 Supabase는 같은 응답을 준다 (가입 여부 노출 방지)
  return {
    success: true,
    message: `${email}로 확인 메일을 보냈습니다. 메일의 링크를 누르면 가입이 완료됩니다.`,
  };
}

/* ───────── 닉네임 (마이페이지) ───────── */

export type NicknameState = { error?: string; message?: string; saved?: boolean; value?: string } | undefined;

/** 닉네임 저장. 비워서 저장하면 닉네임을 지우고 이메일 앞부분으로 돌아간다. */
export async function updateNickname(_prev: NicknameState, formData: FormData): Promise<NicknameState> {
  const nickname = normalizeNickname(String(formData.get("nickname") ?? ""));
  const error = nicknameError(nickname);
  if (error) return { error, value: nickname };
  if (!isSupabaseConfigured) return { error: NOT_CONFIGURED, value: nickname };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");

  const { error: updateError } = await supabase.auth.updateUser({ data: { nickname: nickname || null } });
  if (updateError) {
    console.error("updateNickname", updateError.code);
    return { error: "닉네임을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.", value: nickname };
  }
  // 닉네임은 로그인 토큰에 들어 있으므로 토큰을 새로 받아야 헤더 등에 바로 반영된다
  await supabase.auth.refreshSession();
  revalidatePath("/", "layout");
  return {
    saved: true,
    value: nickname,
    message: nickname ? "닉네임을 저장했습니다." : "닉네임을 지웠습니다. 이제 이메일 앞부분이 보여요.",
  };
}

/* ───────── 로그인 ───────── */

export type LoginField = "email" | "password";

export type LoginState = {
  errors?: Partial<Record<LoginField, string>>;
  message?: string;
  values?: { email: string };
} | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const errors: Partial<Record<LoginField, string>> = {};
  if (!email) errors.email = "이메일을 입력해 주세요.";
  else if (!EMAIL_RE.test(email)) errors.email = "이메일 형식이 올바르지 않습니다.";
  if (!password) errors.password = "비밀번호를 입력해 주세요.";
  if (Object.keys(errors).length > 0) return { errors, values: { email } };
  if (!isSupabaseConfigured) return { message: NOT_CONFIGURED, values: { email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.code === "email_not_confirmed") {
      return { message: "이메일 인증을 먼저 완료해 주세요. 가입할 때 받은 메일을 확인해 주세요.", values: { email } };
    }
    // 어느 칸이 틀렸는지 알려 주지 않는다 (가입된 이메일인지 추측 방지)
    return { message: "이메일 또는 비밀번호가 올바르지 않습니다.", values: { email } };
  }

  revalidatePath("/", "layout");
  redirect("/");
}

/* ───────── 비밀번호 변경 (마이페이지) ───────── */

export type PasswordField = "current" | "password" | "passwordConfirm";

export type PasswordState = {
  errors?: Partial<Record<PasswordField, string>>;
  message?: string;
  success?: boolean;
} | undefined;

export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");

  const errors: Partial<Record<PasswordField, string>> = {};
  if (!current) errors.current = "지금 비밀번호를 입력해 주세요.";
  if (password.length < 8) errors.password = "비밀번호는 8자 이상이어야 합니다.";
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
    errors.password = "비밀번호에 영문과 숫자를 모두 넣어 주세요.";
  else if (password === current) errors.password = "지금 비밀번호와 다른 비밀번호를 써 주세요.";
  if (passwordConfirm !== password) errors.passwordConfirm = "비밀번호가 일치하지 않습니다.";
  if (Object.keys(errors).length > 0) return { errors };
  if (!isSupabaseConfigured) return { message: NOT_CONFIGURED };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  if (!email) return { message: "로그인이 만료되었습니다. 다시 로그인해 주세요." };

  // 자리를 비운 사이 남이 바꾸지 못하게, 지금 비밀번호를 한 번 더 확인한다
  const { error: checkError } = await supabase.auth.signInWithPassword({ email, password: current });
  if (checkError) return { errors: { current: "지금 비밀번호가 올바르지 않습니다." } };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "weak_password") return { errors: { password: "더 강한 비밀번호를 써 주세요." } };
    if (error.code === "same_password") return { errors: { password: "지금 비밀번호와 다른 비밀번호를 써 주세요." } };
    console.error("changePassword", error.code);
    return { message: "비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  return { success: true, message: "비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 쓰세요." };
}

/* ───────── 로그아웃 ───────── */

export async function logout() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/");
}
