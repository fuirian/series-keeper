/** 프로필 동그라미: 사람 아이콘 (이름 첫 글자 대신). 프로필 사진 기능이 생기면 여기서 사진을 보여 준다. */
export function Avatar({ size = 40 }: { size?: number }) {
  const icon = Math.round(size * 0.55);
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
      style={{ width: size, height: size }}
    >
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
      </svg>
    </span>
  );
}
