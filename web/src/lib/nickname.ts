/**
 * 닉네임 (선택). Supabase Auth의 사용자 정보(user_metadata.nickname)에 저장한다.
 * 로그인 토큰 안에 함께 들어 있어, 화면이 DB를 따로 읽지 않고도 바로 보여 줄 수 있다.
 */

export const NICKNAME_MAX = 20;

/** 앞뒤 공백을 지우고 가운데 연속 공백은 하나로 */
export function normalizeNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** 문제가 있으면 안내 문구, 괜찮으면 null. 빈 값은 '닉네임 없음'으로 허용한다. */
export function nicknameError(nickname: string): string | null {
  if (!nickname) return null;
  if (nickname.length > NICKNAME_MAX) return `닉네임은 ${NICKNAME_MAX}자 이하로 써 주세요.`;
  // 줄바꿈·제어 문자 등 화면을 깨뜨리는 글자 금지
  if (/[\p{C}]/u.test(nickname)) return "닉네임에 쓸 수 없는 글자가 있습니다.";
  return null;
}

/** 화면에 부를 이름: 닉네임 → 없으면 이메일 앞부분 → 그것도 없으면 '크리에이터' */
export function displayName(nickname: string | null | undefined, email: string | null | undefined): string {
  if (nickname) return nickname;
  return email ? email.split("@")[0] : "크리에이터";
}
