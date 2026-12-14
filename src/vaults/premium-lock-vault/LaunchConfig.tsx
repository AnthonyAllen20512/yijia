"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Flame, Layers, Lock, Pause, Play, ShieldCheck, Users } from "lucide-react";
import { parseUnits } from "viem";
import type { VaultLaunchConfigComponentProps, VaultLaunchConfigSummaryItem } from "@/src/sdk";
import { ZERO_ADDRESS, isValidAddress } from "@/src/sdk";
import { Alert, StatusBadge } from "@/src/ui";

const BPS_TOTAL = 10_000;
const FIXED_REFERRAL_GEN1_BPS = 1_000; // Fixed 10%
const FIXED_REFERRAL_GEN2_BPS = 500; // Fixed 5%
// Reserved uint160 value in PremiumConfig.normalize. Only used to reject form input.
const DEAD_INVITER = 0xDEADn;
const MAX_UINT256 = (1n << 256n) - 1n;

// Shared Silver String Vault palette & surfaces aligned 1:1 with Component.tsx
const vaultInk = {
  stake: "text-[#86d4ff]",
  floor: "text-[#ffd18b]",
  dividend: "text-[#70e7ba]",
  referral: "text-[#e3c9ff]",
  buyback: "text-[#b6c7ff]",
  label: "text-[#abb6ce]",
  unit: "text-[#b3bfd9]",
} as const;

const glassSection =
  "relative min-w-0 overflow-hidden rounded-xl border border-white/[0.18] bg-[linear-gradient(128deg,rgba(26,30,51,0.46),rgba(8,10,24,0.42)_58%,rgba(15,18,36,0.46))] shadow-[inset_0_1px_1px_#ffffff2e,0_10px_28px_#02030c44] backdrop-blur-xl backdrop-saturate-125";
const subPanel =
  "min-w-0 rounded-xl border border-white/[0.12] bg-[#070917]/62 backdrop-blur-md";
const fieldShell =
  "flex items-center gap-2 rounded-xl border border-white/[0.16] bg-[#070918]/78 px-3 py-2 transition focus-within:border-[#d6ceff]/75 focus-within:bg-[#0b0e22]/90 focus-within:shadow-[0_0_0_2px_rgba(214,206,255,0.16)]";
const fieldShellInvalid =
  "flex items-center gap-2 rounded-xl border border-rose-400/65 bg-[#1a0912]/82 px-3 py-2 transition focus-within:border-rose-400 focus-within:shadow-[0_0_0_2px_rgba(251,113,133,0.18)]";
const rawInput =
  "w-full min-w-0 bg-transparent text-sm font-semibold tabular-nums text-[#f8f9ff] outline-none placeholder:font-normal placeholder:text-[#74809c]";
const toggleOffBtn =
  "inline-flex h-7 items-center justify-center rounded-full border border-white/[0.18] bg-white/[0.06] px-3 text-xs font-medium text-[#cfd6ea] transition hover:border-[#d6ceff]/50 hover:bg-white/[0.12] hover:text-white";
const toggleOnBtn =
  "inline-flex h-7 items-center justify-center rounded-full border border-white/65 bg-[linear-gradient(#fcfdff,#dfe3ef_52%,#b5bcd3)] px-3 text-xs font-semibold text-[#141829] shadow-[inset_0_1px_1px_#ffffffee,0_3px_12px_#d4d7ff36] transition hover:brightness-105";
const railTrack =
  "h-2 w-full overflow-hidden rounded-full bg-white/15 shadow-[inset_0_0_0_1px_#ffffff1c]";

function formatMsg(
  messages: Record<string, string>,
  key: string,
  vars?: Record<string, string | number>,
): string {
  let out = messages[key] ?? key;
  if (!vars) return out;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

/** Parse percentage string (0..100, up to 2 decimals) into integer bps (0..10000). */
function parsePercentToBps(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const bps = Number(wholePart) * 100 + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 65_535) return null;
  return bps;
}

/** Parse non-negative integer string into safe integer within uint16 bounds. */
function parseUint16Int(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const val = Number(trimmed);
  if (!Number.isSafeInteger(val) || val < 0 || val > 65_535) return null;
  return val;
}

/** Parse non-negative human token amount (up to 18 decimals) into uint256 wei string. */
function parseTokenWei(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,18})?$/.test(trimmed)) return null;
  try {
    const wei = parseUnits(trimmed, 18);
    if (wei < 0n || wei > MAX_UINT256) return null;
    return wei.toString();
  } catch {
    return null;
  }
}

function formatBpsPercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

function SilverMark() {
  return (
    <svg viewBox="0 0 48 46" aria-hidden="true" className="h-full w-full">
      <path fill="#eeeaff" d="M2 9Q22 23 33 4L40 4C29 20 15 26 2 9Z" />
      <path fill="#bbaefa" d="M1 14Q16 34 35 12L45 1C39 16 17 42 1 14Z" />
      <path fill="#e1dcff" d="M4 23C17 35 29 24 37 15Q45 7 47 7C38 21 24 45 4 23Z" />
      <path fill="#ffffff" d="M8 31Q21 39 36 23L46 13C36 32 21 47 8 31Z" />
      <path fill="#ada2f4" d="M14 39Q27 41 39 27C32 40 22 46 14 39Z" />
    </svg>
  );
}

// Matching Silver String ribbon backdrop (softened slightly for crisp form readability)
function SilverLaunchCanvas({ playing }: { playing: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const veilRef = useRef<HTMLCanvasElement>(null);
  const bloomRef = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const veil = veilRef.current;
    const bloom = bloomRef.current;
    if (!canvas || !veil || !bloom) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    const ink = veil.getContext("2d");
    const glow = bloom.getContext("2d");
    if (!ctx || !ink || !glow) return;

    const { sin, cos, pow, PI, hypot } = Math;
    const N = 140;
    let W = 0;
    let H = 0;
    let ratio = 1;
    let visible = true;
    let disposed = false;
    let frame = 0;
    let last: number | undefined;

    const aura = (x: number, y: number, w: number, h: number, rgb: string, alpha: number) => {
      ctx.save();
      ctx.translate(W * x, H * y);
      ctx.scale(w * W, h * H);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };

    const ribbon = (time: number, layer: number, count: number, strength: number) => {
      const t = time * 0.45 + layer * 2.7;
      const top = layer === 1;
      const spine = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const k = 1 - u;
        const x = top ? -0.26 + 1.48 * u : -0.2 + 1.54 * u - 0.1 * sin(PI * u);
        const a = sin(t * 1.12 - u * 5.8);
        const b = cos(t * 0.78 - u * 3.8);
        const y = top
          ? -0.06 + 1.8 * k * k * u - 0.68 * k * u * u - 0.38 * u * u * u + 0.05 * a + 0.025 * b
          : 1.15 * k * k * k + 0.34 * 3 * k * k * u + 1.95 * 3 * k * u * u - 1.38 * u * u * u + 0.075 * a + 0.05 * b + (layer === 2 ? 0.14 : 0);
        const width = top ? 0.21 + 0.09 * cos(4 * u - t * 0.55) : 0.27 + 0.09 * sin(6.2 * u + t * 0.45);
        const spin = top ? u * 8.2 + 0.1 + 0.5 * a : 9.6 * u - 1.05 + 0.38 * a + 0.2 * b;
        spine.push({ x, y, width, spin, u, nx: 0, ny: 0 });
      }
      for (let i = 0; i <= N; i++) {
        const prev = spine[Math.max(0, i - 1)];
        const next = spine[Math.min(N, i + 1)];
        const dx = (next.x - prev.x) * ratio;
        const dy = next.y - prev.y;
        const l = hypot(dx, dy) || 1;
        spine[i].nx = -dy / l;
        spine[i].ny = dx / l;
      }
      for (let j = 0; j < count; j++) {
        const f = j / (count - 1);
        const v = f * 2 - 1;
        const rand = (sin(j * 118.17) * 4293.3) % 1;
        const glint = pow(0.5 + 0.5 * cos(v * 5.2 + t * 2.2), 16);
        const power = strength * (0.82 + 0.14 * rand + 0.2 * glint) * (0.5 + 0.5 * sin(f * PI) ** 0.4);
        const g = ink.createLinearGradient(0, 0, W, 0);
        for (let m = 0; m <= 12; m++) {
          const p = m / 12;
          const band = cos(10.1 * p - t * 1.6 + v * 1.8 + sin(v * 3.0 + 2 * p) + layer);
          const sh = pow(0.5 + 0.5 * band, 8);
          const flash = pow(0.5 + 0.5 * cos(16 * p - t * 2.1 + 2 * v + sin(v * 3 + t * 0.5)), 16);
          const base = 0.14 + 0.16 * (0.5 + 0.5 * cos(6 * p - 3 * v + t)) + 0.45 * sh + 0.14 * flash;
          const hi = Math.min(1, sh + 0.72 * flash + glint * 0.18);
          const r = Math.round(150 + 105 * hi);
          const green = Math.round(138 + 117 * hi);
          g.addColorStop(p, `rgba(${r},${green},255,${Math.min(1, base * power)})`);
        }
        ink.strokeStyle = g;
        ink.lineWidth = (0.84 + 0.12 * rand + (j % 17 === 2 ? 0.34 : 0)) * Math.max(0.84, H / 1120);
        ink.beginPath();
        for (let i = 0; i <= N; i++) {
          const c = spine[i];
          const u = c.u;
          const theta = c.spin + v * 0.76 + 0.11 * sin(2.5 * v + 6 * u - t);
          const lateral = c.width * (v * cos(theta) + 0.1 * sin(v * 4 + 7 * u - t) + 0.024 * v * sin(7 * v - t));
          const depth = c.width * v * sin(theta);
          const persp = 1 / (1 - 0.35 * depth);
          const x = (c.x - 0.5 + (c.nx * lateral) / ratio) * persp + 0.5;
          const y = (c.y - 0.5 + c.ny * lateral) * persp + 0.5;
          ink.lineTo(W * x, H * y);
        }
        ink.stroke();
      }
    };

    const draw = (time: number) => {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#06050c";
      ctx.fillRect(0, 0, W, H);
      aura(0.08, 0.14, 0.62, 0.52, "66,47,105", 0.38);
      aura(0.78, 0.88, 0.58, 0.62, "51,34,87", 0.42);
      aura(0.95, 0.18, 0.46, 0.85, "60,51,106", 0.22);
      ink.clearRect(0, 0, W, H);
      ink.globalCompositeOperation = "lighter";
      ribbon(time, 1, 64, 0.44);
      ribbon(time, 2, 42, 0.2);
      ribbon(time, 0, 106, 0.72);
      ctx.globalCompositeOperation = "lighter";
      glow.clearRect(0, 0, bloom.width, bloom.height);
      glow.drawImage(veil, 0, 0, bloom.width, bloom.height);
      ctx.globalAlpha = 0.28;
      ctx.drawImage(bloom, 0, 0, W, H);
      glow.filter = `blur(${Math.max(0.7, H * 0.0036)}px)`;
      glow.globalCompositeOperation = "copy";
      glow.drawImage(bloom, 0, 0);
      glow.globalCompositeOperation = "source-over";
      glow.filter = "none";
      ctx.globalAlpha = 0.58;
      ctx.drawImage(bloom, 0, 0, W, H);
      ctx.globalAlpha = 0.88;
      ctx.filter = "none";
      ctx.drawImage(veil, 0, 0);
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (disposed || !playing || !visible || !W || !H) return;
      if (last === undefined || now - last >= 33) {
        if (last !== undefined) elapsed.current += Math.min(0.1, (now - last) / 1000);
        last = now;
        draw(elapsed.current);
      }
      frame = requestAnimationFrame(tick);
    };

    const sync = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = undefined;
      if (!disposed && playing && visible && W && H) frame = requestAnimationFrame(tick);
    };

    const fit = () => {
      if (disposed) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(
        typeof devicePixelRatio === "number" ? devicePixelRatio || 1 : 1,
        2,
        Math.sqrt(3.6e6 / Math.max(1, width * height)),
      );
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (W === w && H === h) return;
      W = w;
      H = h;
      if (W && H) {
        canvas.width = veil.width = W;
        canvas.height = veil.height = H;
        ratio = Math.max(0.74, W / H);
        bloom.width = Math.ceil(W / 5);
        bloom.height = Math.ceil(H / 5);
        draw(elapsed.current);
      }
      sync();
    };

    const sizing = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(fit);
    const visibility = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver((entries) => {
      const current = entries[entries.length - 1];
      if (!current || current.isIntersecting === visible) return;
      visible = current.isIntersecting;
      sync();
    });
    fit();
    sizing?.observe(canvas);
    visibility?.observe(canvas);
    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      sizing?.disconnect();
      visibility?.disconnect();
    };
  }, [playing]);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
      <canvas ref={veilRef} aria-hidden="true" className="pointer-events-none hidden" />
      <canvas ref={bloomRef} aria-hidden="true" className="pointer-events-none hidden" />
    </>
  );
}

interface PoolSegment {
  key: string;
  label: string;
  bps: number;
  color: string;
  glow: string;
}

function AllocationDonutChart({
  segments,
  totalBps,
  centerLabel,
}: {
  segments: readonly PoolSegment[];
  totalBps: number;
  centerLabel: string;
}) {
  const size = 172;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const denom = Math.max(totalBps, BPS_TOTAL);
  const isExact100 = totalBps === BPS_TOTAL;

  let accumulated = 0;
  const arcs = segments
    .filter((seg) => seg.bps > 0)
    .map((seg) => {
      const ratio = seg.bps / denom;
      const length = ratio * circumference;
      const offset = -accumulated * circumference;
      accumulated += ratio;
      return { ...seg, length, offset };
    });

  return (
    <div className="relative mx-auto flex h-[172px] w-[172px] shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 overflow-visible"
        role="img"
        aria-label={`${centerLabel} ${formatBpsPercent(totalBps)}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.11)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius - strokeWidth / 2 - 5}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={1}
        />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${Math.max(0, arc.length - 1.5)} ${circumference}`}
            strokeDashoffset={arc.offset}
            style={{
              filter: `drop-shadow(0 0 6px ${arc.glow})`,
              transition: "stroke-dasharray 260ms ease, stroke-dashoffset 260ms ease",
            }}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-medium text-[#abb6ce]">{centerLabel}</span>
        <span
          className={`mt-0.5 text-2xl font-bold leading-none tracking-tight tabular-nums ${
            isExact100 ? "text-[#f9f8ff]" : "text-rose-300"
          }`}
        >
          {formatBpsPercent(totalBps)}
        </span>
      </div>
    </div>
  );
}

export default function PremiumLockVaultLaunchConfig({
  context,
  messages,
  onChange,
}: VaultLaunchConfigComponentProps) {
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => formatMsg(messages, key, vars),
    [messages],
  );

  const [playing, setPlaying] = useState(true);

  const [floorPct, setFloorPct] = useState("65");
  const [dividendPct, setDividendPct] = useState("30");
  const [buybackPct, setBuybackPct] = useState("0");
  const [referralPct, setReferralPct] = useState("5");

  const [lockDays, setLockDays] = useState("100");
  const [premiumPct, setPremiumPct] = useState("20");
  const [minStake, setMinStake] = useState("50000");

  const [buyInterval, setBuyInterval] = useState("60");
  const [purchaseReservePct, setPurchaseReservePct] = useState("10");

  const [rootInviter, setRootInviter] = useState("");

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  const tokenLabel = context.tokenSymbol || t("launchConfig.labels.tokens");

  const evaluation = useMemo(() => {
    const errors: string[] = [];
    const fieldInvalid: Record<string, boolean> = {};

    const floorBps = parsePercentToBps(floorPct);
    const dividendBps = parsePercentToBps(dividendPct);
    const buybackBps = parsePercentToBps(buybackPct);
    const referralBps = parsePercentToBps(referralPct);

    if (floorBps === null || floorBps < 0 || floorBps > BPS_TOTAL) {
      fieldInvalid.floorFundBps = true;
      errors.push(t("launchConfig.errors.floorPositive"));
    }
    if (dividendBps === null || dividendBps < 0 || dividendBps > BPS_TOTAL) {
      fieldInvalid.dividendFundBps = true;
      errors.push(t("launchConfig.errors.dividendPositive"));
    }
    if (buybackBps === null || buybackBps < 0 || buybackBps > BPS_TOTAL) {
      fieldInvalid.buybackFundBps = true;
      errors.push(t("launchConfig.errors.buybackRange"));
    }
    if (referralBps === null || referralBps < 0 || referralBps > BPS_TOTAL) {
      fieldInvalid.referralFundBps = true;
      errors.push(t("launchConfig.errors.referralRange"));
    }

    const totalBps =
      (floorBps ?? 0) + (dividendBps ?? 0) + (buybackBps ?? 0) + (referralBps ?? 0);
    const allPoolsParsed =
      floorBps !== null && dividendBps !== null && buybackBps !== null && referralBps !== null;

    if (allPoolsParsed && totalBps !== BPS_TOTAL) {
      fieldInvalid.totalBps = true;
      errors.push(
        t("launchConfig.errors.allocationSum", { current: formatBpsPercent(totalBps) }),
      );
    }

    const lockDaysInt = parseUint16Int(lockDays);
    if (lockDaysInt === null || lockDaysInt < 3 || lockDaysInt > 365) {
      fieldInvalid.lockDays = true;
      errors.push(t("launchConfig.errors.lockDays"));
    }

    const premiumExtraBps = parsePercentToBps(premiumPct);
    if (premiumExtraBps === null || premiumExtraBps < 0 || premiumExtraBps > BPS_TOTAL) {
      fieldInvalid.premiumExtraBps = true;
      errors.push(t("launchConfig.errors.premiumExtra"));
    }

    const minStakeWei = parseTokenWei(minStake);
    if (minStakeWei === null) {
      fieldInvalid.minStakePrincipal = true;
      errors.push(t("launchConfig.errors.minStake"));
    }

    const buybackEnabled = (buybackBps ?? 0) > 0;
    let resolvedBuyInterval = 0;
    let resolvedPurchaseReserveBps = 0;
    if (buybackEnabled) {
      const parsedInterval = parseUint16Int(buyInterval);
      if (parsedInterval === null || parsedInterval < 10 || parsedInterval > 3600) {
        fieldInvalid.buyIntervalSeconds = true;
        errors.push(t("launchConfig.errors.buyInterval"));
      } else {
        resolvedBuyInterval = parsedInterval;
      }

      const parsedReserve = parsePercentToBps(purchaseReservePct);
      if (parsedReserve === null || parsedReserve < 100 || parsedReserve > BPS_TOTAL) {
        fieldInvalid.purchaseReserveBps = true;
        errors.push(t("launchConfig.errors.purchaseReserve"));
      } else {
        resolvedPurchaseReserveBps = parsedReserve;
      }
    }

    const referralEnabled = (referralBps ?? 0) > 0;
    const resolvedGen1Bps = referralEnabled ? FIXED_REFERRAL_GEN1_BPS : 0;
    const resolvedGen2Bps = referralEnabled ? FIXED_REFERRAL_GEN2_BPS : 0;
    let resolvedRootInviter: string = ZERO_ADDRESS;
    if (referralEnabled) {
      const trimmedRoot = rootInviter.trim();
      const inviterId = isValidAddress(trimmedRoot) ? BigInt(trimmedRoot) : null;
      if (inviterId === null || inviterId === 0n || inviterId === DEAD_INVITER) {
        fieldInvalid.rootInviter = true;
        errors.push(t("launchConfig.errors.rootInviter"));
      } else {
        resolvedRootInviter = trimmedRoot;
      }
    }

    const isValid =
      errors.length === 0 &&
      floorBps !== null &&
      dividendBps !== null &&
      buybackBps !== null &&
      referralBps !== null &&
      lockDaysInt !== null &&
      premiumExtraBps !== null &&
      minStakeWei !== null;

    if (!isValid) {
      return {
        isValid: false as const,
        errors,
        fieldInvalid,
        totalBps,
        buybackEnabled,
        referralEnabled,
        floorBps: floorBps ?? 0,
        dividendBps: dividendBps ?? 0,
        buybackBps: buybackBps ?? 0,
        referralBps: referralBps ?? 0,
        lockDaysInt: lockDaysInt ?? 0,
        premiumExtraBps: premiumExtraBps ?? 0,
        values: null,
        summary: [] as VaultLaunchConfigSummaryItem[],
      };
    }

    const values = {
      floorFundBps: String(floorBps),
      dividendFundBps: String(dividendBps),
      buybackFundBps: String(buybackBps),
      referralFundBps: String(referralBps),
      lockDays: String(lockDaysInt),
      premiumExtraBps: String(premiumExtraBps),
      buyIntervalSeconds: String(resolvedBuyInterval),
      purchaseReserveBps: String(resolvedPurchaseReserveBps),
      referralGen1Bps: String(resolvedGen1Bps),
      referralGen2Bps: String(resolvedGen2Bps),
      minStakePrincipal: minStakeWei,
      rootInviter: resolvedRootInviter,
    };

    const summary: VaultLaunchConfigSummaryItem[] = [
      {
        label: t("launchConfig.summary.allocation"),
        value: `${formatBpsPercent(floorBps)} / ${formatBpsPercent(dividendBps)} / ${formatBpsPercent(buybackBps)} / ${formatBpsPercent(referralBps)}`,
      },
      {
        label: t("launchConfig.summary.lockAndPremium"),
        value: t("launchConfig.summary.lockAndPremiumVal", {
          days: lockDaysInt,
          pct: formatBpsPercent(BPS_TOTAL + premiumExtraBps),
        }),
      },
      {
        label: t("launchConfig.summary.minStake"),
        value:
          minStakeWei === "0"
            ? t("launchConfig.summary.unlimited")
            : `${minStake.trim()} ${tokenLabel}`,
      },
      {
        label: t("launchConfig.summary.buyback"),
        value: buybackEnabled
          ? t("launchConfig.summary.buybackOn", {
              sec: resolvedBuyInterval,
              pct: formatBpsPercent(resolvedPurchaseReserveBps),
            })
          : t("launchConfig.summary.disabled"),
      },
      {
        label: t("launchConfig.summary.referral"),
        value: referralEnabled
          ? t("launchConfig.summary.referralOn", {
              g1: formatBpsPercent(resolvedGen1Bps),
              g2: formatBpsPercent(resolvedGen2Bps),
            })
          : t("launchConfig.summary.disabled"),
      },
    ];

    if (referralEnabled && resolvedRootInviter !== ZERO_ADDRESS) {
      summary.push({
        label: t("launchConfig.summary.rootInviter"),
        value: `${resolvedRootInviter.slice(0, 6)}...${resolvedRootInviter.slice(-4)}`,
      });
    }

    return {
      isValid: true as const,
      errors: [] as string[],
      fieldInvalid,
      totalBps,
      buybackEnabled,
      referralEnabled,
      floorBps,
      dividendBps,
      buybackBps,
      referralBps,
      lockDaysInt,
      premiumExtraBps,
      values,
      summary,
    };
  }, [
    buyInterval,
    buybackPct,
    dividendPct,
    floorPct,
    lockDays,
    minStake,
    premiumPct,
    purchaseReservePct,
    referralPct,
    rootInviter,
    t,
    tokenLabel,
  ]);

  useEffect(() => {
    if (!evaluation.isValid) {
      onChange({
        status: "invalid",
        errors: evaluation.errors,
      });
      return;
    }
    onChange({
      status: "valid",
      values: evaluation.values,
      summary: evaluation.summary,
    });
  }, [evaluation, onChange]);

  const formatBpsToInput = (bps: number): string => {
    const pct = bps / 100;
    return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, "");
  };

  const handleToggleBuyback = () => {
    if (evaluation.buybackEnabled) {
      const nextFloor = Math.min(BPS_TOTAL, evaluation.floorBps + evaluation.buybackBps);
      setFloorPct(formatBpsToInput(nextFloor));
      setBuybackPct("0");
      setBuyInterval("0");
      setPurchaseReservePct("0");
    } else {
      let need = 1500;
      const takeFloor = Math.min(evaluation.floorBps, need);
      need -= takeFloor;
      const takeDividend = Math.min(evaluation.dividendBps, need);
      need -= takeDividend;
      const takeRef = Math.min(evaluation.referralBps, need);
      need -= takeRef;
      const allocated = takeFloor + takeDividend + takeRef;
      setFloorPct(formatBpsToInput(evaluation.floorBps - takeFloor));
      setDividendPct(formatBpsToInput(evaluation.dividendBps - takeDividend));
      setReferralPct(formatBpsToInput(evaluation.referralBps - takeRef));
      if (takeRef > 0 && takeRef === evaluation.referralBps) setRootInviter("");
      setBuybackPct(formatBpsToInput(allocated > 0 ? allocated : 1500));
      setBuyInterval("60");
      setPurchaseReservePct("10");
    }
  };

  const handleToggleReferral = () => {
    if (evaluation.referralEnabled) {
      const nextFloor = Math.min(BPS_TOTAL, evaluation.floorBps + evaluation.referralBps);
      setFloorPct(formatBpsToInput(nextFloor));
      setReferralPct("0");
      setRootInviter("");
    } else {
      let need = 500;
      const takeFloor = Math.min(evaluation.floorBps, need);
      need -= takeFloor;
      const takeDividend = Math.min(evaluation.dividendBps, need);
      need -= takeDividend;
      const takeBuyback = Math.min(evaluation.buybackBps, need);
      need -= takeBuyback;
      const allocated = takeFloor + takeDividend + takeBuyback;
      setFloorPct(formatBpsToInput(evaluation.floorBps - takeFloor));
      setDividendPct(formatBpsToInput(evaluation.dividendBps - takeDividend));
      setBuybackPct(formatBpsToInput(evaluation.buybackBps - takeBuyback));
      setReferralPct(formatBpsToInput(allocated > 0 ? allocated : 500));
    }
  };

  const clampPoolInput = (raw: string, otherBps: number, setter: (v: string) => void) => {
    const trimmed = raw.trim();
    if (trimmed === "" || /^\d+\.$/.test(trimmed)) {
      setter(raw);
      return;
    }
    const parsed = parsePercentToBps(trimmed);
    if (parsed === null) {
      setter(raw);
      return;
    }
    const maxBps = Math.max(0, BPS_TOTAL - otherBps);
    setter(parsed > maxBps ? formatBpsToInput(maxBps) : raw);
  };

  const clampPoolSlider = (rawPct: string, otherBps: number, setter: (v: string) => void) => {
    const parsed = parsePercentToBps(rawPct) ?? 0;
    const maxBps = Math.max(0, BPS_TOTAL - otherBps);
    setter(formatBpsToInput(Math.min(parsed, maxBps)));
  };

  const dailyReleaseText =
    evaluation.lockDaysInt >= 3
      ? `${(100 / evaluation.lockDaysInt).toFixed(2)}%`
      : "--";
  const totalPremiumText = formatBpsPercent(BPS_TOTAL + evaluation.premiumExtraBps);

  // Semantic colors aligned 1:1 with Component.tsx vaultInk
  const poolRows = [
    {
      key: "floorFundBps",
      label: t("launchConfig.fields.floorFundBps.label"),
      value: floorPct,
      otherBps: evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps, setFloorPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps, setFloorPct),
      bps: evaluation.floorBps,
      invalid: Boolean(evaluation.fieldInvalid.floorFundBps || evaluation.fieldInvalid.totalBps),
      color: "#ffd18b",
      glow: "rgba(255, 209, 139, 0.38)",
      accentText: vaultInk.floor,
      placeholder: "65",
    },
    {
      key: "dividendFundBps",
      label: t("launchConfig.fields.dividendFundBps.label"),
      value: dividendPct,
      otherBps: evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps, setDividendPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps, setDividendPct),
      bps: evaluation.dividendBps,
      invalid: Boolean(evaluation.fieldInvalid.dividendFundBps || evaluation.fieldInvalid.totalBps),
      color: "#70e7ba",
      glow: "rgba(112, 231, 186, 0.36)",
      accentText: vaultInk.dividend,
      placeholder: "30",
    },
    {
      key: "buybackFundBps",
      label: t("launchConfig.fields.buybackFundBps.label"),
      value: buybackPct,
      otherBps: evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps, setBuybackPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps, setBuybackPct),
      bps: evaluation.buybackBps,
      invalid: Boolean(evaluation.fieldInvalid.buybackFundBps || evaluation.fieldInvalid.totalBps),
      color: "#b6c7ff",
      glow: "rgba(182, 199, 255, 0.38)",
      accentText: vaultInk.buyback,
      placeholder: "0",
    },
    {
      key: "referralFundBps",
      label: t("launchConfig.fields.referralFundBps.label"),
      value: referralPct,
      otherBps: evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, setReferralPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, (next) => {
          setReferralPct(next);
          if (parsePercentToBps(next) === 0) setRootInviter("");
        }),
      bps: evaluation.referralBps,
      invalid: Boolean(evaluation.fieldInvalid.referralFundBps || evaluation.fieldInvalid.totalBps),
      color: "#e3c9ff",
      glow: "rgba(227, 201, 255, 0.38)",
      accentText: vaultInk.referral,
      placeholder: "5",
    },
  ] as const;

  const donutSegments: PoolSegment[] = poolRows.map((row) => ({
    key: row.key,
    label: row.label,
    bps: row.bps,
    color: row.color,
    glow: row.glow,
  }));

  return (
    <div
      className="relative isolate w-full overflow-hidden rounded-2xl border border-white/[0.16] bg-[#06050c] p-3.5 text-[#eef0fb] shadow-[0_20px_56px_rgba(2,3,12,0.58)] sm:p-5"
      data-flap-launch-config="true"
    >
      <SilverLaunchCanvas playing={playing} />

      <div className="relative z-10 space-y-4">
        {/* Hero Header aligned with Silver String Vault */}
        <section className={glassSection}>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.18] bg-white/[0.06] p-1.5 shadow-[inset_0_1px_1px_#ffffff2b]">
                  <SilverMark />
                </span>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-base font-semibold tracking-tight text-[#f9f8ff] [text-shadow:0_1px_10px_#08091a] sm:text-lg">
                    {t("launchConfig.title")}
                  </h2>
                  <p className="max-w-2xl text-xs leading-5 text-[#abb6ce] sm:text-sm">
                    {t("launchConfig.description")}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <StatusBadge tone={evaluation.isValid ? "success" : "warning"}>
                  {t(evaluation.isValid ? "launchConfig.states.ready" : "launchConfig.states.invalid")}
                </StatusBadge>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? "Pause backdrop motion" : "Play backdrop motion"}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.16] bg-white/[0.06] text-[#d6dcfa] transition hover:border-white/40 hover:bg-white/[0.12] hover:text-white"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: 4-Pool Revenue Split (Live Silver Donut + Rail Sliders) */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className={`h-4 w-4 ${vaultInk.floor}`} aria-hidden="true" />
                <h3 className="text-[15px] font-semibold tracking-wide text-[#f7f5ff]">
                  {t("launchConfig.sections.allocation.title")}
                </h3>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold tabular-nums ${
                  evaluation.totalBps === BPS_TOTAL
                    ? "border-[#70e7ba]/40 bg-[#70e7ba]/12 text-[#70e7ba]"
                    : "border-rose-400/50 bg-rose-500/14 text-rose-200"
                }`}
              >
                {t("launchConfig.sections.allocation.totalLabel", {
                  total: formatBpsPercent(evaluation.totalBps),
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-[204px_minmax(0,1fr)] md:items-center">
              {/* Left: Live Donut / Pie Chart */}
              <div className={`${subPanel} flex flex-col items-center justify-center px-4 py-5`}>
                <AllocationDonutChart
                  segments={donutSegments}
                  totalBps={evaluation.totalBps}
                  centerLabel={t("launchConfig.sections.allocation.chartCenter")}
                />
              </div>

              {/* Right: 4 Pool Progress Bars + Sliders + Direct Numeric Inputs */}
              <div className="space-y-2.5">
                {poolRows.map((pool) => {
                  const sliderPct = Math.min(100, Math.max(0, Math.round(pool.bps / 100)));
                  const barPct = Math.min(100, Math.max(0, pool.bps / 100));
                  return (
                    <div key={pool.key} className={`${subPanel} px-3.5 py-2.5`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: pool.color,
                              boxShadow: `0 0 8px ${pool.glow}`,
                            }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-xs font-semibold text-[#f1f3ff]">
                            {pool.label}
                          </span>
                        </div>

                        <div
                          className={`w-24 shrink-0 ${
                            pool.invalid ? fieldShellInvalid : fieldShell
                          } !py-1.5`}
                        >
                          <input
                            name={pool.key}
                            data-launch-config-unit="human"
                            inputMode="decimal"
                            value={pool.value}
                            onChange={(e) => pool.onInputChange(e.target.value)}
                            onBlur={(e) => {
                              // Wait for the complete percentage, including fractional values like 0.5.
                              if (pool.key === "referralFundBps" && parsePercentToBps(e.target.value) === 0) {
                                setRootInviter("");
                              }
                            }}
                            placeholder={pool.placeholder}
                            aria-label={pool.label}
                            aria-invalid={pool.invalid}
                            className={`${rawInput} text-right`}
                          />
                          <span className={`shrink-0 text-xs font-semibold ${pool.accentText}`}>
                            %
                          </span>
                        </div>
                      </div>

                      {/* Visual Silver Rail Progress Bar + Interactive Range Slider */}
                      <div className="relative mt-2 flex h-4 items-center">
                        <div className={railTrack}>
                          <div
                            className="h-full rounded-full transition-[width] duration-150"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: pool.color,
                              backgroundImage:
                                "linear-gradient(93deg, rgba(11,16,44,0.28), transparent 72%, rgba(255,255,255,0.34))",
                              boxShadow: barPct > 0 ? `0 0 10px ${pool.glow}` : "none",
                            }}
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={sliderPct}
                          aria-label={`${pool.label} slider`}
                          onChange={(e) => pool.onSliderChange(e.target.value)}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Core Lock-up, Premium & Minimum Stake */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Lock className={`h-4 w-4 ${vaultInk.stake}`} aria-hidden="true" />
              <h3 className="text-[15px] font-semibold tracking-wide text-[#f7f5ff]">
                {t("launchConfig.sections.core.title")}
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* lockDays */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#dde2f5]">
                      {t("launchConfig.fields.lockDays.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums ${vaultInk.stake}`}>
                      {t("launchConfig.fields.lockDays.dailyRate", { rate: dailyReleaseText })}
                    </span>
                  </div>
                  <div className={evaluation.fieldInvalid.lockDays ? fieldShellInvalid : fieldShell}>
                    <input
                      name="lockDays"
                      inputMode="numeric"
                      value={lockDays}
                      onChange={(e) => setLockDays(e.target.value)}
                      placeholder="100"
                      aria-invalid={Boolean(evaluation.fieldInvalid.lockDays)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-medium ${vaultInk.unit}`}>
                      {t("launchConfig.units.days")}
                    </span>
                  </div>
                </label>
                <p className="text-[11px] leading-4 text-[#abb6ce]">
                  {t("launchConfig.fields.lockDays.hint")}
                </p>
              </div>

              {/* premiumExtraBps */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#dde2f5]">
                      {t("launchConfig.fields.premiumExtraBps.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums ${vaultInk.floor}`}>
                      {t("launchConfig.fields.premiumExtraBps.effective", { pct: totalPremiumText })}
                    </span>
                  </div>
                  <div
                    className={
                      evaluation.fieldInvalid.premiumExtraBps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="premiumExtraBps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      value={premiumPct}
                      onChange={(e) => setPremiumPct(e.target.value)}
                      placeholder="20"
                      aria-invalid={Boolean(evaluation.fieldInvalid.premiumExtraBps)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.floor}`}>%</span>
                  </div>
                </label>
                <p className="text-[11px] leading-4 text-[#abb6ce]">
                  {t("launchConfig.fields.premiumExtraBps.hint")}
                </p>
              </div>

              {/* minStakePrincipal */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#dde2f5]">
                      {t("launchConfig.fields.minStakePrincipal.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-[11px] ${vaultInk.unit}`}>
                      {minStake.trim() === "0"
                        ? t("launchConfig.summary.unlimited")
                        : tokenLabel}
                    </span>
                  </div>
                  <div
                    className={
                      evaluation.fieldInvalid.minStakePrincipal ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="minStakePrincipal"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      value={minStake}
                      onChange={(e) => setMinStake(e.target.value)}
                      placeholder="50000"
                      aria-invalid={Boolean(evaluation.fieldInvalid.minStakePrincipal)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-medium ${vaultInk.unit}`}>
                      {tokenLabel}
                    </span>
                  </div>
                </label>
                <p className="text-[11px] leading-4 text-[#abb6ce]">
                  {t("launchConfig.fields.minStakePrincipal.hint")}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3 & 4: Optional Modules Side-by-Side */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Timed Buyback & Burn Module */}
          <section className={glassSection}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className={`h-4 w-4 ${vaultInk.buyback}`} aria-hidden="true" />
                  <h3 className="text-[15px] font-semibold tracking-wide text-[#f7f5ff]">
                    {t("launchConfig.sections.buyback.title")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleToggleBuyback}
                  className={evaluation.buybackEnabled ? toggleOnBtn : toggleOffBtn}
                >
                  {t(
                    evaluation.buybackEnabled
                      ? "launchConfig.states.moduleOn"
                      : "launchConfig.states.moduleOff",
                  )}
                </button>
              </div>

              {!evaluation.buybackEnabled ? (
                <p className="rounded-xl border border-white/[0.1] bg-[#070917]/55 px-3 py-2 text-xs leading-5 text-[#abb6ce]">
                  {t("launchConfig.sections.buyback.disabledHint")}
                </p>
              ) : null}

              <div
                className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
                  evaluation.buybackEnabled ? "" : "opacity-55"
                }`}
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#dde2f5]">
                    {t("launchConfig.fields.buyIntervalSeconds.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.buyIntervalSeconds ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="buyIntervalSeconds"
                      inputMode="numeric"
                      value={buyInterval}
                      onChange={(e) => setBuyInterval(e.target.value)}
                      placeholder="60"
                      aria-invalid={Boolean(evaluation.fieldInvalid.buyIntervalSeconds)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-medium ${vaultInk.unit}`}>
                      {t("launchConfig.units.seconds")}
                    </span>
                  </div>
                  <span className="block text-[11px] leading-4 text-[#abb6ce]">
                    {t("launchConfig.fields.buyIntervalSeconds.hint")}
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#dde2f5]">
                    {t("launchConfig.fields.purchaseReserveBps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.purchaseReserveBps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="purchaseReserveBps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      value={purchaseReservePct}
                      onChange={(e) => setPurchaseReservePct(e.target.value)}
                      placeholder="10"
                      aria-invalid={Boolean(evaluation.fieldInvalid.purchaseReserveBps)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.buyback}`}>%</span>
                  </div>
                  <span className="block text-[11px] leading-4 text-[#abb6ce]">
                    {t("launchConfig.fields.purchaseReserveBps.hint")}
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* Two-Tier Referral Module (Fixed 10% / 5% Rates; Only Root Inviter Configurable) */}
          <section className={glassSection}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className={`h-4 w-4 ${vaultInk.referral}`} aria-hidden="true" />
                  <h3 className="text-[15px] font-semibold tracking-wide text-[#f7f5ff]">
                    {t("launchConfig.sections.referral.title")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleToggleReferral}
                  className={evaluation.referralEnabled ? toggleOnBtn : toggleOffBtn}
                >
                  {t(evaluation.referralEnabled ? "launchConfig.states.moduleOn" : "launchConfig.states.moduleOff")}
                </button>
              </div>

              {/* Both rates follow the same pool switch. Neither can be changed independently. */}
              <div className="grid grid-cols-2 gap-3">
                {([
                  ["referralGen1Bps", FIXED_REFERRAL_GEN1_BPS, "launchConfig.fields.referralGen1Bps.label"],
                  ["referralGen2Bps", FIXED_REFERRAL_GEN2_BPS, "launchConfig.fields.referralGen2Bps.label"],
                ] as const).map(([field, bps, label]) => (
                  <label key={field} className="min-w-0 space-y-1.5">
                    <span className="block text-xs font-medium text-[#dde2f5]">{t(label)}</span>
                    <div className={`${fieldShell} relative !p-0`}>
                      <select
                        className={`w-full cursor-pointer appearance-none rounded-xl bg-transparent py-2 pl-3 pr-8 text-sm font-semibold outline-none ${vaultInk.referral}`}
                        name={field}
                        data-launch-config-unit="human"
                        value={evaluation.referralEnabled ? bps / 100 : 0}
                        onChange={(event) => {
                          if ((event.target.value !== "0") !== evaluation.referralEnabled) handleToggleReferral();
                        }}
                      >
                        <option className="bg-[#0d1022] text-[#f6f7ff]" value={bps / 100}>
                          {formatBpsPercent(bps)}
                        </option>
                        <option className="bg-[#0d1022] text-[#f6f7ff]" value="0">
                          {t("launchConfig.sections.referral.offChoice")}
                        </option>
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#abb6ce]"
                        aria-hidden="true"
                      />
                    </div>
                  </label>
                ))}
              </div>
              <p className="text-xs leading-5 text-[#abb6ce]">
                {t("launchConfig.sections.referral.linkedHint")}
              </p>

              {!evaluation.referralEnabled ? (
                <p className="rounded-xl border border-white/[0.1] bg-[#070917]/55 px-3 py-2 text-xs leading-5 text-[#abb6ce]">
                  {t("launchConfig.sections.referral.disabledHint")}
                </p>
              ) : null}

              <div className={evaluation.referralEnabled ? "" : "opacity-55"}>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#dde2f5]">
                    {t("launchConfig.fields.rootInviter.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.rootInviter ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="rootInviter"
                      required={evaluation.referralEnabled}
                      value={rootInviter}
                      onChange={(e) => setRootInviter(e.target.value)}
                      placeholder={t("launchConfig.fields.rootInviter.placeholder")}
                      aria-invalid={Boolean(evaluation.fieldInvalid.rootInviter)}
                      className={`${rawInput} font-mono text-xs`}
                    />
                  </div>
                </label>
              </div>
            </div>
          </section>
        </div>

        {/* Factory Token Policy + Validation Status */}
        <section className={glassSection}>
          <div className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className={`h-4 w-4 ${vaultInk.buyback}`} aria-hidden="true" />
                <h3 className="text-[15px] font-semibold tracking-wide text-[#f7f5ff]">
                  {t("launchConfig.sections.policy.title")}
                </h3>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border border-white/[0.14] bg-white/[0.06] px-2.5 py-0.5 text-[#dce2f7]">
                  {t("launchConfig.sections.policy.vaultMin")}
                </span>
                <span className="rounded-full border border-white/[0.14] bg-white/[0.06] px-2.5 py-0.5 text-[#dce2f7]">
                  {t("launchConfig.sections.policy.noNativeDividend")}
                </span>
                <span className="rounded-full border border-white/[0.14] bg-white/[0.06] px-2.5 py-0.5 text-[#dce2f7]">
                  {t("launchConfig.sections.policy.taxVersion")}
                </span>
              </div>
            </div>

            {!evaluation.isValid ? (
              <Alert tone="warning">
                <ul className="list-disc space-y-1 pl-4 text-xs leading-5">
                  {evaluation.errors.map((err, idx) => (
                    <li key={`${idx}-${err}`}>{err}</li>
                  ))}
                </ul>
              </Alert>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {evaluation.summary.map((item) => (
                    <div key={item.label} className={`${subPanel} px-3 py-2`}>
                      <div className="text-[11px] text-[#abb6ce]">{item.label}</div>
                      <div className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[#f9f8ff]">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
                <Alert tone="info">{t("launchConfig.notices.hostEncoding")}</Alert>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
