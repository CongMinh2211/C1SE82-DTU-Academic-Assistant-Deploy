// Mục đích file: Hiệu ứng tuyết rơi nhẹ và viền tuyết/băng trang trí cho khung chat (giữ nguyên nền sáng).
import type { CSSProperties } from "react";

type FlakeSpec = {
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
  layer: "far" | "mid" | "near";
};

const PANEL_FLAKES: FlakeSpec[] = [
  // Lớp xa (far): 22 chấm tuyết rất nhỏ, rơi cực chậm, tạo chiều sâu mùa đông.
  { left: "1%", size: 1.5, duration: "26.5s", delay: "-3.2s", drift: "10px", opacity: 0.38, layer: "far" },
  { left: "6%", size: 1.8, duration: "29.0s", delay: "-18.4s", drift: "-12px", opacity: 0.44, layer: "far" },
  { left: "10%", size: 1.4, duration: "24.8s", delay: "-9.5s", drift: "9px", opacity: 0.35, layer: "far" },
  { left: "15%", size: 1.9, duration: "31.2s", delay: "-22.7s", drift: "-14px", opacity: 0.48, layer: "far" },
  { left: "19%", size: 1.6, duration: "27.4s", delay: "-5.8s", drift: "13px", opacity: 0.41, layer: "far" },
  { left: "24%", size: 1.7, duration: "25.6s", delay: "-14.1s", drift: "-9px", opacity: 0.45, layer: "far" },
  { left: "28%", size: 1.5, duration: "30.4s", delay: "-26.3s", drift: "15px", opacity: 0.36, layer: "far" },
  { left: "33%", size: 1.9, duration: "28.2s", delay: "-1.9s", drift: "-11px", opacity: 0.50, layer: "far" },
  { left: "37%", size: 1.4, duration: "24.2s", delay: "-11.8s", drift: "8px", opacity: 0.34, layer: "far" },
  { left: "42%", size: 1.8, duration: "31.8s", delay: "-20.5s", drift: "-15px", opacity: 0.47, layer: "far" },
  { left: "46%", size: 1.6, duration: "26.1s", delay: "-7.4s", drift: "11px", opacity: 0.42, layer: "far" },
  { left: "51%", size: 1.7, duration: "29.5s", delay: "-24.8s", drift: "-13px", opacity: 0.46, layer: "far" },
  { left: "55%", size: 1.5, duration: "25.0s", delay: "-15.6s", drift: "14px", opacity: 0.39, layer: "far" },
  { left: "60%", size: 1.9, duration: "30.8s", delay: "-4.1s", drift: "-10px", opacity: 0.52, layer: "far" },
  { left: "64%", size: 1.4, duration: "27.9s", delay: "-19.2s", drift: "12px", opacity: 0.37, layer: "far" },
  { left: "69%", size: 1.8, duration: "24.5s", delay: "-8.6s", drift: "-16px", opacity: 0.48, layer: "far" },
  { left: "73%", size: 1.6, duration: "32.0s", delay: "-27.1s", drift: "9px", opacity: 0.40, layer: "far" },
  { left: "78%", size: 1.7, duration: "26.8s", delay: "-12.9s", drift: "-12px", opacity: 0.44, layer: "far" },
  { left: "82%", size: 1.5, duration: "28.7s", delay: "-21.4s", drift: "16px", opacity: 0.38, layer: "far" },
  { left: "87%", size: 1.9, duration: "25.3s", delay: "-6.3s", drift: "-8px", opacity: 0.49, layer: "far" },
  { left: "91%", size: 1.6, duration: "30.1s", delay: "-17.0s", drift: "11px", opacity: 0.43, layer: "far" },
  { left: "96%", size: 1.7, duration: "27.1s", delay: "-23.5s", drift: "-14px", opacity: 0.45, layer: "far" },

  // Lớp giữa (mid): 22 chấm tuyết trắng thanh mảnh, rơi chậm đều.
  { left: "3%", size: 2.2, duration: "19.4s", delay: "-2.4s", drift: "18px", opacity: 0.68, layer: "mid" },
  { left: "8%", size: 2.5, duration: "21.8s", delay: "-13.6s", drift: "-20px", opacity: 0.76, layer: "mid" },
  { left: "12%", size: 2.1, duration: "17.6s", delay: "-7.9s", drift: "15px", opacity: 0.62, layer: "mid" },
  { left: "17%", size: 2.4, duration: "22.5s", delay: "-18.1s", drift: "-22px", opacity: 0.74, layer: "mid" },
  { left: "21%", size: 2.3, duration: "18.8s", delay: "-4.7s", drift: "17px", opacity: 0.70, layer: "mid" },
  { left: "26%", size: 2.6, duration: "20.9s", delay: "-15.2s", drift: "-16px", opacity: 0.80, layer: "mid" },
  { left: "31%", size: 2.1, duration: "17.2s", delay: "-10.4s", drift: "21px", opacity: 0.64, layer: "mid" },
  { left: "35%", size: 2.5, duration: "22.9s", delay: "-19.8s", drift: "-18px", opacity: 0.78, layer: "mid" },
  { left: "40%", size: 2.2, duration: "18.3s", delay: "-1.3s", drift: "14px", opacity: 0.66, layer: "mid" },
  { left: "44%", size: 2.4, duration: "21.1s", delay: "-12.0s", drift: "-23px", opacity: 0.75, layer: "mid" },
  { left: "49%", size: 2.6, duration: "19.7s", delay: "-6.8s", drift: "19px", opacity: 0.82, layer: "mid" },
  { left: "53%", size: 2.1, duration: "22.1s", delay: "-16.5s", drift: "-15px", opacity: 0.60, layer: "mid" },
  { left: "58%", size: 2.3, duration: "17.9s", delay: "-9.1s", drift: "24px", opacity: 0.72, layer: "mid" },
  { left: "62%", size: 2.5, duration: "20.4s", delay: "-3.6s", drift: "-19px", opacity: 0.77, layer: "mid" },
  { left: "67%", size: 2.2, duration: "18.5s", delay: "-14.7s", drift: "16px", opacity: 0.69, layer: "mid" },
  { left: "71%", size: 2.4, duration: "22.7s", delay: "-20.3s", drift: "-21px", opacity: 0.73, layer: "mid" },
  { left: "76%", size: 2.6, duration: "19.0s", delay: "-8.2s", drift: "20px", opacity: 0.81, layer: "mid" },
  { left: "80%", size: 2.1, duration: "21.4s", delay: "-17.6s", drift: "-14px", opacity: 0.63, layer: "mid" },
  { left: "85%", size: 2.3, duration: "17.4s", delay: "-5.1s", drift: "22px", opacity: 0.71, layer: "mid" },
  { left: "89%", size: 2.5, duration: "20.1s", delay: "-11.3s", drift: "-17px", opacity: 0.79, layer: "mid" },
  { left: "94%", size: 2.2, duration: "23.0s", delay: "-19.0s", drift: "15px", opacity: 0.67, layer: "mid" },
  { left: "99%", size: 2.4, duration: "18.1s", delay: "-7.0s", drift: "-24px", opacity: 0.74, layer: "mid" },

  // Lớp gần (near): 12 hạt tuyết trắng rõ hơn, chao nhẹ nổi bật chiều sâu.
  { left: "5%", size: 2.9, duration: "15.2s", delay: "-3.8s", drift: "22px", opacity: 0.90, layer: "near" },
  { left: "13%", size: 3.1, duration: "16.8s", delay: "-11.4s", drift: "-25px", opacity: 0.94, layer: "near" },
  { left: "22%", size: 2.8, duration: "14.1s", delay: "-6.9s", drift: "19px", opacity: 0.88, layer: "near" },
  { left: "30%", size: 3.3, duration: "17.4s", delay: "-14.2s", drift: "-28px", opacity: 0.96, layer: "near" },
  { left: "38%", size: 3.0, duration: "15.7s", delay: "-1.5s", drift: "24px", opacity: 0.92, layer: "near" },
  { left: "47%", size: 3.2, duration: "16.3s", delay: "-9.8s", drift: "-20px", opacity: 0.95, layer: "near" },
  { left: "56%", size: 2.8, duration: "13.8s", delay: "-12.6s", drift: "26px", opacity: 0.86, layer: "near" },
  { left: "65%", size: 3.1, duration: "17.1s", delay: "-4.4s", drift: "-23px", opacity: 0.93, layer: "near" },
  { left: "74%", size: 2.9, duration: "14.6s", delay: "-10.7s", drift: "21px", opacity: 0.89, layer: "near" },
  { left: "83%", size: 3.3, duration: "16.5s", delay: "-7.5s", drift: "-27px", opacity: 0.98, layer: "near" },
  { left: "90%", size: 3.0, duration: "13.5s", delay: "-2.1s", drift: "18px", opacity: 0.91, layer: "near" },
  { left: "97%", size: 3.2, duration: "15.9s", delay: "-13.3s", drift: "-22px", opacity: 0.95, layer: "near" },
];

const COMPOSER_FLAKES: FlakeSpec[] = [
  { left: "3%", size: 1.6, duration: "13.8s", delay: "-2.4s", drift: "8px", opacity: 0.52, layer: "far" },
  { left: "9%", size: 2.2, duration: "10.6s", delay: "-6.1s", drift: "-10px", opacity: 0.76, layer: "mid" },
  { left: "15%", size: 2.7, duration: "9.2s", delay: "-1.3s", drift: "12px", opacity: 0.90, layer: "near" },
  { left: "22%", size: 1.8, duration: "14.4s", delay: "-9.5s", drift: "-7px", opacity: 0.56, layer: "far" },
  { left: "28%", size: 2.4, duration: "11.2s", delay: "-4.8s", drift: "11px", opacity: 0.80, layer: "mid" },
  { left: "35%", size: 1.5, duration: "13.1s", delay: "-11.2s", drift: "-9px", opacity: 0.48, layer: "far" },
  { left: "41%", size: 2.8, duration: "8.7s", delay: "-3.6s", drift: "14px", opacity: 0.92, layer: "near" },
  { left: "48%", size: 2.1, duration: "11.9s", delay: "-7.9s", drift: "-8px", opacity: 0.72, layer: "mid" },
  { left: "54%", size: 1.7, duration: "14.1s", delay: "-5.3s", drift: "6px", opacity: 0.54, layer: "far" },
  { left: "61%", size: 2.5, duration: "10.1s", delay: "-8.4s", drift: "-13px", opacity: 0.84, layer: "mid" },
  { left: "67%", size: 2.8, duration: "8.5s", delay: "-2.0s", drift: "10px", opacity: 0.91, layer: "near" },
  { left: "74%", size: 1.6, duration: "13.4s", delay: "-10.6s", drift: "-6px", opacity: 0.50, layer: "far" },
  { left: "80%", size: 2.3, duration: "11.5s", delay: "-4.1s", drift: "12px", opacity: 0.78, layer: "mid" },
  { left: "86%", size: 2.6, duration: "9.5s", delay: "-6.9s", drift: "-11px", opacity: 0.88, layer: "near" },
  { left: "92%", size: 1.9, duration: "12.8s", delay: "-1.7s", drift: "7px", opacity: 0.60, layer: "far" },
  { left: "97%", size: 2.2, duration: "10.8s", delay: "-8.9s", drift: "-9px", opacity: 0.74, layer: "mid" },
];

function flakeStyle(flake: FlakeSpec): CSSProperties {
  return {
    left: flake.left,
    width: `${flake.size}px`,
    height: `${flake.size}px`,
    animationDuration: flake.duration,
    animationDelay: flake.delay,
    ["--snow-drift" as string]: flake.drift,
    ["--snow-opacity" as string]: flake.opacity,
  };
}

export function ChatSnowfall({ variant = "chat" }: { variant?: "chat" | "hero" } = {}) {
  return (
    <div
      className={variant === "hero" ? "chat-snowfall hero-snowfall" : "chat-snowfall"}
      aria-hidden="true"
    >
      {PANEL_FLAKES.map((flake, index) => (
        <span
          key={index}
          className={`snow-flake snow-${flake.layer}`}
          style={flakeStyle(flake)}
        />
      ))}
    </div>
  );
}

export function ComposerSnowCap() {
  return (
    <>
      <div className="composer-snow-sky" aria-hidden="true">
        {COMPOSER_FLAKES.map((flake, index) => (
          <span
            key={index}
            className={`snow-flake snow-${flake.layer} composer-flake`}
            style={flakeStyle(flake)}
          />
        ))}
      </div>
      <svg
        className="composer-snow-cap"
        aria-hidden="true"
        viewBox="0 0 1000 28"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="dtu-composer-snow-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--snow-cap-top, #ffffff)" />
            <stop offset="58%" stopColor="var(--snow-cap-mid, #e9f3ff)" />
            <stop offset="100%" stopColor="var(--snow-cap-bottom, #d4e7ff)" />
          </linearGradient>
        </defs>
        <path
          d="M 0,28 L 0,22 C 16,13 38,8 62,12 C 88,16 108,7 136,10 C 168,14 190,6 224,11 C 254,15 278,9 308,11 C 340,13 366,5 398,10 C 428,14 452,8 486,10 C 518,12 544,5 578,10 C 608,14 634,8 666,11 C 698,14 724,6 756,10 C 788,14 812,8 844,11 C 874,14 902,7 934,11 C 962,15 984,12 1000,22 L 1000,28 Z"
          fill="url(#dtu-composer-snow-grad)"
          stroke="var(--snow-cap-stroke, #9bc4f7)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  );
}

export function ComposerFrostCorners() {
  return (
    <div className="composer-frost-overlay" aria-hidden="true">
      <svg className="composer-frost-tr" viewBox="0 0 150 64" fill="none">
        <defs>
          <radialGradient id="dtu-frost-glow-tr" cx="100%" cy="0%" r="100%">
            <stop offset="0%" stopColor="var(--snow-frost-tint, rgba(163, 206, 255, 0.36))" />
            <stop offset="68%" stopColor="var(--snow-frost-tint-soft, rgba(186, 219, 255, 0.14))" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="150" height="64" fill="url(#dtu-frost-glow-tr)" />
        <g stroke="var(--snow-frost-stroke, rgba(114, 168, 238, 0.5))" strokeWidth="1" strokeLinecap="round">
          <path d="M148 4 L112 36 M136 4 L126 16 M148 18 L130 30 M122 14 L108 18 M126 24 L116 38 M142 32 L120 50 M134 38 L138 52 M118 28 L96 36" />
          <path d="M104 6 L96 20 M146 42 L134 56 M112 20 L114 9 M98 28 L86 24" opacity="0.7" />
        </g>
        <g fill="var(--snow-frost-dot, rgba(132, 186, 248, 0.65))">
          <circle cx="140" cy="10" r="1.4" />
          <circle cx="128" cy="20" r="1.1" />
          <circle cx="116" cy="12" r="1" />
          <circle cx="102" cy="24" r="1.2" />
          <circle cx="136" cy="44" r="1.3" />
          <circle cx="122" cy="42" r="1" />
          <circle cx="90" cy="16" r="0.9" />
          <circle cx="144" cy="28" r="1.2" />
        </g>
      </svg>
      <svg className="composer-frost-bl" viewBox="0 0 110 44" fill="none">
        <defs>
          <radialGradient id="dtu-frost-glow-bl" cx="0%" cy="100%" r="100%">
            <stop offset="0%" stopColor="var(--snow-frost-tint, rgba(163, 206, 255, 0.3))" />
            <stop offset="70%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="110" height="44" fill="url(#dtu-frost-glow-bl)" />
        <g stroke="var(--snow-frost-stroke, rgba(114, 168, 238, 0.45))" strokeWidth="1" strokeLinecap="round">
          <path d="M2 42 L34 14 M14 42 L26 28 M2 26 L18 16 M24 32 L40 34 M12 18 L24 8" />
        </g>
        <g fill="var(--snow-frost-dot, rgba(132, 186, 248, 0.6))">
          <circle cx="10" cy="34" r="1.3" />
          <circle cx="22" cy="24" r="1" />
          <circle cx="32" cy="36" r="1.1" />
          <circle cx="16" cy="14" r="0.9" />
        </g>
      </svg>
    </div>
  );
}
