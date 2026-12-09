// Mục đích file: Hiệu ứng tuyết rơi nhẹ và viền tuyết/băng trang trí cho khung chat (giữ nguyên nền sáng).
import type { CSSProperties } from "react";

type FlakeSpec = {
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
  crystal?: boolean;
};

const PANEL_FLAKES: FlakeSpec[] = [
  { left: "4%", size: 4, duration: "9.5s", delay: "-1.2s", drift: "16px", opacity: 0.72 },
  { left: "9%", size: 6, duration: "12.4s", delay: "-5.6s", drift: "-18px", opacity: 0.55, crystal: true },
  { left: "14%", size: 3, duration: "8.2s", delay: "-3.1s", drift: "12px", opacity: 0.65 },
  { left: "19%", size: 5, duration: "11.1s", delay: "-7.4s", drift: "-14px", opacity: 0.78 },
  { left: "24%", size: 4, duration: "10.3s", delay: "-2.0s", drift: "18px", opacity: 0.62 },
  { left: "29%", size: 7, duration: "13.6s", delay: "-9.1s", drift: "-20px", opacity: 0.48, crystal: true },
  { left: "34%", size: 3.5, duration: "7.8s", delay: "-4.3s", drift: "10px", opacity: 0.68 },
  { left: "39%", size: 5, duration: "11.8s", delay: "-6.5s", drift: "22px", opacity: 0.75 },
  { left: "45%", size: 4, duration: "9.1s", delay: "-0.8s", drift: "-15px", opacity: 0.64 },
  { left: "50%", size: 6, duration: "13.2s", delay: "-10.2s", drift: "14px", opacity: 0.52, crystal: true },
  { left: "55%", size: 3, duration: "7.4s", delay: "-2.9s", drift: "-12px", opacity: 0.7 },
  { left: "60%", size: 5, duration: "10.7s", delay: "-8.3s", drift: "19px", opacity: 0.76 },
  { left: "65%", size: 4, duration: "9.8s", delay: "-4.7s", drift: "-16px", opacity: 0.6 },
  { left: "70%", size: 6.5, duration: "12.9s", delay: "-11.1s", drift: "15px", opacity: 0.5, crystal: true },
  { left: "75%", size: 3.5, duration: "8.6s", delay: "-1.9s", drift: "-11px", opacity: 0.68 },
  { left: "80%", size: 5, duration: "11.4s", delay: "-6.0s", drift: "17px", opacity: 0.74 },
  { left: "84%", size: 4, duration: "9.3s", delay: "-3.8s", drift: "-19px", opacity: 0.66 },
  { left: "88%", size: 6, duration: "13.8s", delay: "-8.9s", drift: "13px", opacity: 0.54, crystal: true },
  { left: "92%", size: 3.5, duration: "8.0s", delay: "-5.1s", drift: "-14px", opacity: 0.72 },
  { left: "96%", size: 4.5, duration: "10.5s", delay: "-7.2s", drift: "11px", opacity: 0.64 },
  { left: "12%", size: 4.5, duration: "10.9s", delay: "-9.7s", drift: "14px", opacity: 0.6 },
  { left: "62%", size: 4, duration: "8.9s", delay: "-0.4s", drift: "-15px", opacity: 0.68 },
];

const COMPOSER_FLAKES: FlakeSpec[] = [
  { left: "7%", size: 3.5, duration: "4.6s", delay: "-1.1s", drift: "10px", opacity: 0.75 },
  { left: "18%", size: 5, duration: "5.8s", delay: "-3.2s", drift: "-12px", opacity: 0.65, crystal: true },
  { left: "31%", size: 3, duration: "4.2s", delay: "-0.6s", drift: "8px", opacity: 0.7 },
  { left: "44%", size: 4, duration: "5.3s", delay: "-2.5s", drift: "-9px", opacity: 0.72 },
  { left: "58%", size: 3.5, duration: "4.9s", delay: "-4.0s", drift: "11px", opacity: 0.68 },
  { left: "71%", size: 5, duration: "6.1s", delay: "-1.8s", drift: "-10px", opacity: 0.62, crystal: true },
  { left: "83%", size: 3, duration: "4.4s", delay: "-3.6s", drift: "9px", opacity: 0.74 },
  { left: "93%", size: 4, duration: "5.5s", delay: "-2.1s", drift: "-8px", opacity: 0.7 },
];

function flakeStyle(flake: FlakeSpec): CSSProperties {
  return {
    left: flake.left,
    width: flake.crystal ? undefined : `${flake.size}px`,
    height: flake.crystal ? undefined : `${flake.size}px`,
    fontSize: flake.crystal ? `${flake.size + 4}px` : undefined,
    opacity: flake.opacity,
    animationDuration: flake.duration,
    animationDelay: flake.delay,
    ["--snow-drift" as string]: flake.drift,
  };
}

export function ChatSnowfall() {
  return (
    <div className="chat-snowfall" aria-hidden="true">
      {PANEL_FLAKES.map((flake, index) => (
        <span
          key={index}
          className={flake.crystal ? "snow-flake-crystal" : "snow-flake"}
          style={flakeStyle(flake)}
        >
          {flake.crystal ? "❄" : null}
        </span>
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
            className={flake.crystal ? "snow-flake-crystal composer-flake" : "snow-flake composer-flake"}
            style={flakeStyle(flake)}
          >
            {flake.crystal ? "❄" : null}
          </span>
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
