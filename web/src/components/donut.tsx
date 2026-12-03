/** 도넛 차트 (SVG, 외부 라이브러리 없음). 가운데에 큰 숫자와 설명. */
export function Donut({
  percent,
  label,
  value,
  size = 168,
  thickness = 18,
  tone = "primary",
}: {
  percent: number; // 0~100
  label: string;
  value: string;
  size?: number;
  thickness?: number;
  tone?: "primary" | "teal";
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  const color = tone === "teal" ? "#2fa39a" : "var(--primary)";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${value}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={thickness} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${(c * p) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xs text-black/60 dark:text-white/60">{label}</span>
        <span className="text-3xl font-bold tabular-nums">{value}</span>
      </div>
    </div>
  );
}
