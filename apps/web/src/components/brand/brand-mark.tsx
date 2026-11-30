import { useId } from "react";

export const BRAND_NAME = "SentinelPay";

export function BrandMark({ size = 34 }: { size?: number }) {
  const gradientId = `sentinel-${useId().replace(/:/g, "")}`;

  return (
    <span
      className="sp-brand-mark"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        width={size}
        height={size}
        fill="none"
        focusable="false"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="4" y1="2" x2="28" y2="30">
            <stop stopColor="#1E1E1D" />
            <stop offset="1" stopColor="#0C0C0B" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill={`url(#${gradientId})`} />
        <rect
          x="0.6"
          y="0.6"
          width="30.8"
          height="30.8"
          rx="7.4"
          stroke="#D4AF6A"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
        <path
          d="M21.1 12.1c-.7-1.6-2.4-2.5-4.6-2.5-2.7 0-4.7 1.4-4.7 3.5 0 4.8 10 2.9 10 6.6 0 2.2-2.1 3.7-5 3.7-2.6 0-4.5-1.1-5.2-2.9"
          stroke="#E8C87A"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="23.6" cy="9.4" r="1.2" fill="#D4AF6A" />
      </svg>
    </span>
  );
}

export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`sp-brand-name ${className}`.trim()}>
      Sentinel<span className="sp-brand-accent">Pay</span>
    </span>
  );
}
