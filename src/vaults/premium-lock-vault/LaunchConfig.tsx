"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, Layers, Lock, Pause, Play, Users } from "lucide-react";
import { parseUnits } from "viem";
import type { VaultLaunchConfigComponentProps, VaultLaunchConfigSummaryItem } from "@/src/sdk";
import { ZERO_ADDRESS, isValidAddress } from "@/src/sdk";
import { StatusBadge } from "@/src/ui";

const BPS_TOTAL = 10_000;
const MAX_REFERRAL_TOTAL_BPS = 5_000; // 50% max combined Gen-1 + Gen-2 referral reward
const DEFAULT_REFERRAL_GEN1_PCT = "10";
const DEFAULT_REFERRAL_GEN2_PCT = "5";
const MIN_STAKE_TOKENS = 1_000n;
const MAX_MIN_STAKE_TOKENS = 30_000_000n; // 3% of standard 1B Flap token supply
const MIN_STAKE_WEI = MIN_STAKE_TOKENS * 10n ** 18n;
const MAX_MIN_STAKE_WEI = MAX_MIN_STAKE_TOKENS * 10n ** 18n;
// Reserved uint160 value in PremiumConfig.normalize. Only used to reject form input.
const DEAD_INVITER = 0xDEADn;
const MAX_UINT256 = (1n << 256n) - 1n;

// Shared Silver String Vault palette & high-contrast readable surfaces
const vaultInk = {
  stake: "text-[#86d4ff]",
  floor: "text-[#ffd18b]",
  dividend: "text-[#70e7ba]",
  referral: "text-[#e3c9ff]",
  buyback: "text-[#b6c7ff]",
  label: "text-[#c7d3eb]",
  unit: "text-[#cbd6ec]",
} as const;

const glassSection =
  "relative min-w-0 overflow-hidden rounded-xl border border-white/[0.22] bg-[linear-gradient(135deg,rgba(18,22,40,0.88),rgba(8,10,22,0.88)_60%,rgba(14,17,34,0.88))] shadow-[inset_0_1px_1px_rgba(255,255,255,0.16),0_12px_32px_rgba(2,3,12,0.62)] backdrop-blur-xl";
const subPanel =
  "min-w-0 rounded-xl border border-white/[0.16] bg-[#060814]/92";
const fieldShell =
  "flex items-center gap-2 rounded-xl border border-white/[0.26] bg-[#04060f] px-3 py-2 transition focus-within:border-[#e6e0ff] focus-within:bg-[#080b1b] focus-within:shadow-[0_0_0_2px_rgba(227,201,255,0.22)]";
const fieldShellInvalid =
  "flex items-center gap-2 rounded-xl border border-rose-400/80 bg-[#1a0912] px-3 py-2 transition focus-within:border-rose-300 focus-within:shadow-[0_0_0_2px_rgba(251,113,133,0.24)]";
const rawInput =
  "w-full min-w-0 bg-transparent text-[15px] font-semibold tabular-nums text-white outline-none placeholder:font-normal placeholder:text-[#8390ae]";
const toggleOffBtn =
  "inline-flex h-8 items-center justify-center rounded-full border border-white/[0.24] bg-white/[0.08] px-3.5 text-xs font-semibold text-[#e2e8f8] transition hover:border-[#e3c9ff]/60 hover:bg-white/[0.15] hover:text-white";
const toggleOnBtn =
  "inline-flex h-8 items-center justify-center rounded-full border border-white/80 bg-[linear-gradient(#ffffff,#e4e8f4_52%,#c1c8dd)] px-3.5 text-xs font-semibold text-[#111526] shadow-[inset_0_1px_1px_#ffffff,0_3px_12px_rgba(212,215,255,0.34)] transition hover:brightness-105";
const railTrack =
  "relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.16] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]";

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

/** Parse human token amount (up to 18 decimals) into uint256 wei bigint. */
function parseTokenWeiBigInt(raw: string): bigint | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,18})?$/.test(trimmed)) return null;
  try {
    const wei = parseUnits(trimmed, 18);
    if (wei < 0n || wei > MAX_UINT256) return null;
    return wei;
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

// Restrained obsidian silk-wave & orbital backdrop matching the Vault main canvas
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

    const { sin, cos, pow, PI, abs, max, min } = Math;
    let W = 0;
    let H = 0;
    let visible = true;
    let disposed = false;
    let frame = 0;
    let last: number | undefined;

    const motes = Array.from({ length: 34 }, (_, idx) => {
      const s1 = abs(sin(idx * 127.1 + 311.7) * 43758.5453) % 1;
      const s2 = abs(sin(idx * 269.5 + 183.3) * 43758.5453) % 1;
      const s3 = abs(sin(idx * 419.2 + 97.1) * 43758.5453) % 1;
      const tone = idx % 5 === 0 ? "255,214,145" : idx % 3 === 0 ? "134,212,255" : "212,202,255";
      return {
        x: s1,
        y: s2,
        r: 0.65 + s3 * 1.5,
        vx: (s3 - 0.5) * 0.006,
        vy: -0.003 - s1 * 0.005,
        phase: s2 * PI * 2,
        speed: 0.7 + s3 * 1.2,
        tone,
      };
    });

    const aura = (x: number, y: number, rx: number, ry: number, rgb: string, alpha: number) => {
      ctx.save();
      ctx.translate(W * x, H * y);
      ctx.scale(rx * W, ry * H);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(0.55, `rgba(${rgb},${alpha * 0.34})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };

    const drawWaveSheet = (
      time: number,
      opts: {
        lines: number;
        steps: number;
        baseY: number;
        spreadY: number;
        tilt: number;
        amp: number;
        freq: number;
        speed: number;
        phaseOffset: number;
        palette: [string, string, string];
        opacity: number;
      },
    ) => {
      const { lines, steps, baseY, spreadY, tilt, amp, freq, speed, phaseOffset, palette, opacity } = opts;
      const t = time * speed + phaseOffset;
      const lineBaseW = max(0.7, H / 1220);

      for (let j = 0; j < lines; j++) {
        const v = j / (lines - 1);
        const depth = 0.62 + 0.56 * v;
        const edgeFade = sin(v * PI) ** 0.55;
        const crestPulse = 0.5 + 0.5 * sin(v * 5.0 - t * 1.1);
        const shimmer = pow(0.5 + 0.5 * cos(v * 9.0 + t * 1.5), 6);
        const alpha = opacity * edgeFade * (0.28 + 0.5 * v + 0.38 * shimmer) * (0.72 + 0.28 * crestPulse);

        const grad = ink.createLinearGradient(0, 0, W, 0);
        grad.addColorStop(0, `rgba(${palette[0]},${(alpha * 0.14).toFixed(4)})`);
        grad.addColorStop(0.24, `rgba(${palette[0]},${(alpha * 0.82).toFixed(4)})`);
        grad.addColorStop(0.56, `rgba(${palette[1]},${min(1, alpha * 1.08).toFixed(4)})`);
        grad.addColorStop(0.84, `rgba(${palette[2]},${(alpha * 0.88).toFixed(4)})`);
        grad.addColorStop(1, `rgba(${palette[2]},${(alpha * 0.12).toFixed(4)})`);

        ink.strokeStyle = grad;
        ink.lineWidth = lineBaseW * (0.55 + 0.78 * v + shimmer * 0.45);
        ink.beginPath();

        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const xNorm = -0.06 + 1.12 * u;
          const w1 = sin(u * freq * PI + t * 0.82 + v * 2.45) * amp;
          const w2 = cos(u * (freq * 1.6) * PI - t * 0.58 + v * 3.6) * (amp * 0.42);
          const w3 = sin(u * 2.0 * PI + t * 0.32 - v * 1.6) * (amp * 0.48);
          const arch = -sin(u * PI) * (0.04 + 0.025 * v);
          const yNorm =
            baseY +
            (v - 0.5) * spreadY * depth +
            (u - 0.5) * tilt +
            (w1 + w2 + w3) * (0.52 + 0.62 * v) +
            arch;
          const px = xNorm * W;
          const py = yNorm * H;
          if (i === 0) ink.moveTo(px, py);
          else ink.lineTo(px, py);
        }
        ink.stroke();
      }
    };

    const drawOrbitalArc = (
      time: number,
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rot: number,
      rgb: string,
      pulseRgb: string,
      speed: number,
      phase: number,
    ) => {
      ink.save();
      ink.translate(W * cx, H * cy);
      ink.rotate(rot);
      const R = Math.min(W, H);
      const ax = rx * R;
      const ay = ry * R;

      ink.strokeStyle = `rgba(${rgb},0.09)`;
      ink.lineWidth = max(0.75, H / 1250);
      ink.beginPath();
      ink.ellipse(0, 0, ax, ay, 0, 0, PI * 2);
      ink.stroke();

      const head = (time * speed + phase) % (PI * 2);
      const tailLen = 0.88;
      const segs = 24;
      for (let s = 0; s < segs; s++) {
        const f0 = s / segs;
        const f1 = (s + 1) / segs;
        const a0 = head - tailLen * (1 - f0);
        const a1 = head - tailLen * (1 - f1);
        const power = pow(f1, 2.4);
        ink.strokeStyle = `rgba(${pulseRgb},${(0.48 * power).toFixed(4)})`;
        ink.lineWidth = max(0.9, H / 960) * (0.4 + 1.3 * power);
        ink.beginPath();
        ink.moveTo(cos(a0) * ax, sin(a0) * ay);
        ink.lineTo(cos(a1) * ax, sin(a1) * ay);
        ink.stroke();
      }
      ink.restore();
    };

    const draw = (time: number) => {
      const driftX = sin(time * 0.2) * 0.035;
      const driftY = cos(time * 0.16) * 0.025;

      ctx.globalCompositeOperation = "source-over";
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#04060f");
      bg.addColorStop(0.5, "#070a17");
      bg.addColorStop(1, "#050712");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      aura(0.14 + driftX, 0.14 + driftY, 0.54, 0.46, "34,68,142", 0.28);
      aura(0.84 - driftX, 0.22 - driftY, 0.48, 0.44, "46,98,146", 0.2);
      aura(0.76 + driftY, 0.86 - driftX, 0.52, 0.44, "138,94,42", 0.18);
      aura(0.18 - driftY, 0.86 + driftX, 0.46, 0.42, "68,46,128", 0.2);

      ink.clearRect(0, 0, W, H);
      ink.globalCompositeOperation = "lighter";

      drawWaveSheet(time, {
        lines: 20,
        steps: 80,
        baseY: 0.22,
        spreadY: 0.28,
        tilt: -0.12,
        amp: 0.044,
        freq: 2.3,
        speed: 0.36,
        phaseOffset: 0.6,
        palette: ["82,138,255", "134,212,255", "196,170,255"],
        opacity: 0.2,
      });

      drawWaveSheet(time, {
        lines: 26,
        steps: 88,
        baseY: 0.8,
        spreadY: 0.3,
        tilt: 0.14,
        amp: 0.054,
        freq: 2.0,
        speed: 0.32,
        phaseOffset: 2.8,
        palette: ["112,231,186", "168,218,255", "255,209,139"],
        opacity: 0.26,
      });

      drawOrbitalArc(time, 0.82, 0.24, 0.5, 0.22, -0.3, "150,196,255", "180,232,255", 0.2, 0.4);
      drawOrbitalArc(time, 0.2, 0.8, 0.54, 0.24, 0.26, "255,214,150", "255,226,174", -0.16, 2.7);

      for (const m of motes) {
        const mx = ((m.x + time * m.vx) % 1 + 1) % 1;
        const my = ((m.y + time * m.vy) % 1 + 1) % 1;
        const tw = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(time * m.speed + m.phase), 2);
        const rad = m.r * max(0.8, H / 980);
        const px = mx * W;
        const py = my * H;
        const g = ink.createRadialGradient(px, py, 0, px, py, rad * 3);
        g.addColorStop(0, `rgba(${m.tone},${(0.6 * tw).toFixed(3)})`);
        g.addColorStop(0.4, `rgba(${m.tone},${(0.2 * tw).toFixed(3)})`);
        g.addColorStop(1, `rgba(${m.tone},0)`);
        ink.fillStyle = g;
        ink.beginPath();
        ink.arc(px, py, rad * 3, 0, PI * 2);
        ink.fill();
      }

      ctx.globalCompositeOperation = "lighter";
      glow.clearRect(0, 0, bloom.width, bloom.height);
      glow.drawImage(veil, 0, 0, bloom.width, bloom.height);
      glow.filter = `blur(${max(1.1, H * 0.005)}px)`;
      glow.globalCompositeOperation = "copy";
      glow.drawImage(bloom, 0, 0);
      glow.globalCompositeOperation = "source-over";
      glow.filter = "none";

      ctx.globalAlpha = 0.44;
      ctx.drawImage(bloom, 0, 0, W, H);
      ctx.globalAlpha = 0.76;
      ctx.drawImage(veil, 0, 0);
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (disposed || !playing || !visible || !W || !H) return;
      if (last === undefined || now - last >= 33) {
        if (last !== undefined) elapsed.current += min(0.1, (now - last) / 1000);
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
      const dpr = min(
        typeof devicePixelRatio === "number" ? devicePixelRatio || 1 : 1,
        2,
        Math.sqrt(3.6e6 / max(1, width * height)),
      );
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (W === w && H === h) return;
      W = w;
      H = h;
      if (W && H) {
        canvas.width = veil.width = W;
        canvas.height = veil.height = H;
        bloom.width = Math.ceil(W / 4);
        bloom.height = Math.ceil(H / 4);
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
  const strokeWidth = 15;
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
          stroke="rgba(255,255,255,0.14)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius - strokeWidth / 2 - 5}
          fill="none"
          stroke="rgba(255,255,255,0.10)"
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
              transition: "stroke-dasharray 220ms ease, stroke-dashoffset 220ms ease",
            }}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xs font-medium text-[#c7d3eb]">{centerLabel}</span>
        <span
          className={`mt-0.5 text-2xl font-bold leading-none tracking-tight tabular-nums ${
            isExact100 ? "text-white" : "text-rose-300"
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

  const [floorPct, setFloorPct] = useState("55");
  const [dividendPct, setDividendPct] = useState("25");
  const [buybackPct, setBuybackPct] = useState("15");
  const [referralPct, setReferralPct] = useState("5");

  const [lockDays, setLockDays] = useState("100");
  const [premiumPct, setPremiumPct] = useState("20");
  const [minStake, setMinStake] = useState("1000");

  const [buyInterval, setBuyInterval] = useState("60");
  const [purchaseReservePct, setPurchaseReservePct] = useState("10");

  const [referralGen1Pct, setReferralGen1Pct] = useState(DEFAULT_REFERRAL_GEN1_PCT);
  const [referralGen2Pct, setReferralGen2Pct] = useState(DEFAULT_REFERRAL_GEN2_PCT);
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
    if (buybackBps === null || buybackBps < 100 || buybackBps > BPS_TOTAL) {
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

    const minStakeWeiBig = parseTokenWeiBigInt(minStake);
    if (
      minStakeWeiBig === null ||
      minStakeWeiBig < MIN_STAKE_WEI ||
      minStakeWeiBig > MAX_MIN_STAKE_WEI
    ) {
      fieldInvalid.minStakePrincipal = true;
      errors.push(t("launchConfig.errors.minStake"));
    }
    const minStakeWei = minStakeWeiBig !== null ? minStakeWeiBig.toString() : null;

    const buybackEnabled = true;
    let resolvedBuyInterval = 0;
    let resolvedPurchaseReserveBps = 0;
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

    const referralEnabled = (referralBps ?? 0) > 0;
    const parsedGen1Bps = parsePercentToBps(referralGen1Pct);
    const parsedGen2Bps = parsePercentToBps(referralGen2Pct);
    let resolvedGen1Bps = 0;
    let resolvedGen2Bps = 0;
    const referralRateSumBps = referralEnabled ? (parsedGen1Bps ?? 0) + (parsedGen2Bps ?? 0) : 0;
    let resolvedRootInviter: string = ZERO_ADDRESS;
    if (referralEnabled) {
      const gen1Bad = parsedGen1Bps === null || parsedGen1Bps < 0 || parsedGen1Bps > MAX_REFERRAL_TOTAL_BPS;
      const gen2Bad = parsedGen2Bps === null || parsedGen2Bps < 0 || parsedGen2Bps > MAX_REFERRAL_TOTAL_BPS;
      if (gen1Bad || gen2Bad) {
        if (gen1Bad) fieldInvalid.referralGen1Bps = true;
        if (gen2Bad) fieldInvalid.referralGen2Bps = true;
        errors.push(t("launchConfig.errors.referralRates"));
      } else if (parsedGen1Bps + parsedGen2Bps <= 0 || parsedGen1Bps + parsedGen2Bps > MAX_REFERRAL_TOTAL_BPS) {
        fieldInvalid.referralGen1Bps = true;
        fieldInvalid.referralGen2Bps = true;
        errors.push(t("launchConfig.errors.referralSum"));
      } else {
        resolvedGen1Bps = parsedGen1Bps;
        resolvedGen2Bps = parsedGen2Bps;
      }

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
        referralRateSumBps,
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
        value: `${minStake.trim()} ${tokenLabel}`,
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
      referralRateSumBps,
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
    referralGen1Pct,
    referralGen2Pct,
    referralPct,
    rootInviter,
    t,
    tokenLabel,
  ]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!evaluation.isValid) {
      onChangeRef.current({
        status: "invalid",
        errors: evaluation.errors,
      });
      return;
    }
    onChangeRef.current({
      status: "valid",
      values: evaluation.values,
      summary: evaluation.summary,
    });
  }, [evaluation]);

  const formatBpsToInput = (bps: number): string => {
    const pct = bps / 100;
    return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, "");
  };

  const handleToggleReferral = () => {
    if (evaluation.referralEnabled) {
      const nextFloor = Math.min(BPS_TOTAL, evaluation.floorBps + evaluation.referralBps);
      setFloorPct(formatBpsToInput(nextFloor));
      setReferralPct("0");
      setReferralGen1Pct("0");
      setReferralGen2Pct("0");
      setRootInviter("");
    } else {
      const free = Math.max(0, BPS_TOTAL - evaluation.totalBps);
      let need = Math.max(0, 500 - free);
      const takeFloor = Math.min(evaluation.floorBps, need);
      need -= takeFloor;
      const takeDividend = Math.min(evaluation.dividendBps, need);
      need -= takeDividend;
      // AnchorConfig enforces buybackFundBps >= 100 (1% minimum).
      const buybackSpare = Math.max(0, evaluation.buybackBps - 100);
      const takeBuyback = Math.min(buybackSpare, need);
      need -= takeBuyback;
      const allocated = Math.min(500, free) + takeFloor + takeDividend + takeBuyback;
      setFloorPct(formatBpsToInput(evaluation.floorBps - takeFloor));
      setDividendPct(formatBpsToInput(evaluation.dividendBps - takeDividend));
      setBuybackPct(formatBpsToInput(evaluation.buybackBps - takeBuyback));
      setReferralPct(formatBpsToInput(allocated > 0 ? allocated : 500));
      if ((parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
        setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
        setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
      }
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

  const clampReferralRateInput = (raw: string, setter: (v: string) => void) => {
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
    setter(parsed > MAX_REFERRAL_TOTAL_BPS ? formatBpsToInput(MAX_REFERRAL_TOTAL_BPS) : raw);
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
      glow: "rgba(255, 209, 139, 0.45)",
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
      glow: "rgba(112, 231, 186, 0.42)",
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
      onSliderChange: (v: string) => {
        const parsed = Math.max(100, parsePercentToBps(v) ?? 100);
        const maxBps = Math.max(100, BPS_TOTAL - (evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps));
        setBuybackPct(formatBpsToInput(Math.min(parsed, maxBps)));
      },
      minSlider: 1,
      bps: evaluation.buybackBps,
      invalid: Boolean(evaluation.fieldInvalid.buybackFundBps || evaluation.fieldInvalid.totalBps),
      color: "#b6c7ff",
      glow: "rgba(182, 199, 255, 0.45)",
      accentText: vaultInk.buyback,
      placeholder: "15",
    },
    {
      key: "referralFundBps",
      label: t("launchConfig.fields.referralFundBps.label"),
      value: referralPct,
      otherBps: evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, (next) => {
          setReferralPct(next);
          if ((parsePercentToBps(next) ?? 0) > 0 && (parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
            setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
            setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
          }
        }),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, (next) => {
          setReferralPct(next);
          const nextBps = parsePercentToBps(next) ?? 0;
          if (nextBps === 0) {
            setRootInviter("");
            setReferralGen1Pct("0");
            setReferralGen2Pct("0");
          } else if ((parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
            setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
            setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
          }
        }),
      bps: evaluation.referralBps,
      invalid: Boolean(evaluation.fieldInvalid.referralFundBps || evaluation.fieldInvalid.totalBps),
      color: "#e3c9ff",
      glow: "rgba(227, 201, 255, 0.45)",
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

  const referralCapOk =
    !evaluation.referralEnabled ||
    (evaluation.referralRateSumBps > 0 &&
      !evaluation.fieldInvalid.referralGen1Bps &&
      !evaluation.fieldInvalid.referralGen2Bps);

  return (
    <div
      className="relative isolate w-full overflow-hidden rounded-2xl border border-white/[0.2] bg-[#06050c] p-3.5 text-[#f4f6ff] shadow-[0_20px_56px_rgba(2,3,12,0.65)] sm:p-5"
      data-flap-launch-config="true"
    >
      <SilverLaunchCanvas playing={playing} />

      <div className="relative z-10 space-y-4">
        {/* Hero Header aligned with Silver String Vault */}
        <section className={glassSection}>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.24] bg-white/[0.08] p-1.5 shadow-[inset_0_1px_1px_#ffffff36]">
                  <SilverMark />
                </span>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                    {t("launchConfig.title")}
                  </h2>
                  <p className="max-w-2xl text-xs leading-5 text-[#cdd7ee] sm:text-sm">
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.22] bg-white/[0.08] text-[#e6ecff] transition hover:border-white/50 hover:bg-white/[0.16] hover:text-white"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: 4-Pool Revenue Split (Live Silver Donut + Tactile Draggable Rail Sliders) */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <Layers className={`h-4 w-4 shrink-0 ${vaultInk.floor}`} aria-hidden="true" />
                  <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.allocation.title")}
                  </h3>
                </div>
                <p className="text-xs text-[#c7d3eb]">
                  {t("launchConfig.sections.allocation.hint")}
                </p>
              </div>
              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${
                  evaluation.totalBps === BPS_TOTAL
                    ? "border-[#70e7ba]/50 bg-[#70e7ba]/16 text-[#8cf2cb]"
                    : "border-rose-400/60 bg-rose-500/20 text-rose-200"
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

              {/* Right: 4 Pool Progress Bars with Visible Draggable Knobs + Numeric Inputs */}
              <div className="space-y-2.5">
                {poolRows.map((pool) => {
                  const sliderPct = Math.min(100, Math.max(0, Math.round(pool.bps / 100)));
                  const barPct = Math.min(100, Math.max(0, pool.bps / 100));
                  return (
                    <div key={pool.key} className={`${subPanel} px-3.5 py-3`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-white/60"
                            style={{
                              backgroundColor: pool.color,
                              boxShadow: `0 0 10px ${pool.glow}`,
                            }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[13px] font-semibold text-white">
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
                                setReferralGen1Pct("0");
                                setReferralGen2Pct("0");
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

                      {/* Interactive Slider Rail with High-Visibility Draggable Thumb Knob */}
                      <div className="group/slider relative mt-3 flex h-6 items-center px-2">
                        <div className={railTrack}>
                          {/* Subtle 25/50/75% guide ticks */}
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-white/15" />
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/15" />
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-white/15" />
                          <div
                            className="h-full rounded-full transition-[width] duration-100"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: pool.color,
                              backgroundImage:
                                "linear-gradient(93deg, rgba(11,16,44,0.22), transparent 68%, rgba(255,255,255,0.42))",
                              boxShadow: barPct > 0 ? `0 0 12px ${pool.glow}` : "none",
                            }}
                          />
                        </div>

                        {/* Visible Draggable Thumb Handle */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#0b0e1f] transition-transform duration-100 group-hover/slider:scale-115 group-focus-within/slider:scale-120"
                          style={{
                            left: `calc(8px + (100% - 16px) * ${barPct / 100})`,
                            boxShadow: `0 0 0 3px rgba(255,255,255,0.14), 0 0 12px ${pool.glow}`,
                          }}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: pool.color }}
                          />
                        </span>

                        <input
                          type="range"
                          min={"minSlider" in pool ? pool.minSlider : 0}
                          max={100}
                          step={1}
                          value={sliderPct}
                          aria-label={`${pool.label} slider`}
                          onChange={(e) => pool.onSliderChange(e.target.value)}
                          className="absolute inset-0 h-full w-full cursor-grab opacity-0 active:cursor-grabbing"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Core Lock-up, Premium & Minimum Stake/Invite Threshold (>= 1,000) */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Lock className={`h-4 w-4 ${vaultInk.stake}`} aria-hidden="true" />
              <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                {t("launchConfig.sections.core.title")}
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* lockDays */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.lockDays.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums ${vaultInk.stake}`}>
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
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {t("launchConfig.units.days")}
                    </span>
                  </div>
                </label>
                <p className="text-xs leading-5 text-[#c7d3eb]">
                  {t("launchConfig.fields.lockDays.hint")}
                </p>
              </div>

              {/* premiumExtraBps */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.premiumExtraBps.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums ${vaultInk.floor}`}>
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
                <p className="text-xs leading-5 text-[#c7d3eb]">
                  {t("launchConfig.fields.premiumExtraBps.hint")}
                </p>
              </div>

              {/* minStakePrincipal (>= 1,000) */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.minStakePrincipal.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-medium tabular-nums ${vaultInk.unit}`}>
                      1,000 – 30M {tokenLabel}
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
                      placeholder="1000"
                      aria-invalid={Boolean(evaluation.fieldInvalid.minStakePrincipal)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {tokenLabel}
                    </span>
                  </div>
                </label>
                <p className="text-xs leading-5 text-[#c7d3eb]">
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
                  <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.buyback.title")}
                  </h3>
                </div>
                <span className="inline-flex h-7 shrink-0 whitespace-nowrap items-center rounded-full border border-[#b6c7ff]/45 bg-[#b6c7ff]/14 px-3 text-xs font-semibold text-[#dbe5ff]">
                  {t("launchConfig.states.moduleRequired")}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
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
                      disabled={!evaluation.buybackEnabled}
                      value={buyInterval}
                      onChange={(e) => setBuyInterval(e.target.value)}
                      placeholder="60"
                      aria-invalid={Boolean(evaluation.fieldInvalid.buyIntervalSeconds)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {t("launchConfig.units.seconds")}
                    </span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.buyIntervalSeconds.hint")}
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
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
                      disabled={!evaluation.buybackEnabled}
                      value={purchaseReservePct}
                      onChange={(e) => setPurchaseReservePct(e.target.value)}
                      placeholder="10"
                      aria-invalid={Boolean(evaluation.fieldInvalid.purchaseReserveBps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.buyback}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.purchaseReserveBps.hint")}
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* Two-Tier Referral Module (Editable Gen-1 & Gen-2 rates, each independently 0% - 50%) */}
          <section className={glassSection}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Users className={`h-4 w-4 shrink-0 ${vaultInk.referral}`} aria-hidden="true" />
                  <h3 className="truncate text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.referral.title")}
                  </h3>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {evaluation.referralEnabled ? (
                    <span
                      className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums sm:px-2.5 sm:text-xs ${
                        referralCapOk
                          ? "border-[#e3c9ff]/40 bg-[#e3c9ff]/14 text-[#e9d5ff]"
                          : "border-rose-400/60 bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      {t("launchConfig.sections.referral.capLabel", {
                        sum: formatBpsPercent(evaluation.referralRateSumBps),
                      })}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleToggleReferral}
                    className={`${evaluation.referralEnabled ? toggleOnBtn : toggleOffBtn} shrink-0 whitespace-nowrap`}
                  >
                    {t(evaluation.referralEnabled ? "launchConfig.states.moduleOn" : "launchConfig.states.moduleOff")}
                  </button>
                </div>
              </div>

              {!evaluation.referralEnabled ? (
                <p className="rounded-xl border border-white/[0.14] bg-[#060814]/88 px-3.5 py-2.5 text-xs leading-5 text-[#d4ddf2]">
                  {t("launchConfig.sections.referral.disabledHint")}
                </p>
              ) : null}

              <div
                className={`grid grid-cols-1 gap-3.5 sm:grid-cols-2 ${
                  evaluation.referralEnabled ? "" : "opacity-80"
                }`}
              >
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.referralGen1Bps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.referralGen1Bps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="referralGen1Bps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      disabled={!evaluation.referralEnabled}
                      value={referralGen1Pct}
                      onChange={(e) => clampReferralRateInput(e.target.value, setReferralGen1Pct)}
                      placeholder={DEFAULT_REFERRAL_GEN1_PCT}
                      aria-invalid={Boolean(evaluation.fieldInvalid.referralGen1Bps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.referral}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.referralGen1Bps.hint")}
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.referralGen2Bps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.referralGen2Bps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="referralGen2Bps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      disabled={!evaluation.referralEnabled}
                      value={referralGen2Pct}
                      onChange={(e) => clampReferralRateInput(e.target.value, setReferralGen2Pct)}
                      placeholder={DEFAULT_REFERRAL_GEN2_PCT}
                      aria-invalid={Boolean(evaluation.fieldInvalid.referralGen2Bps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.referral}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.referralGen2Bps.hint")}
                  </span>
                </label>
              </div>

              <div className={evaluation.referralEnabled ? "" : "opacity-80"}>
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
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
                      disabled={!evaluation.referralEnabled}
                      value={rootInviter}
                      onChange={(e) => setRootInviter(e.target.value)}
                      placeholder={t("launchConfig.fields.rootInviter.placeholder")}
                      aria-invalid={Boolean(evaluation.fieldInvalid.rootInviter)}
                      className={`${rawInput} font-mono text-[13px] disabled:cursor-not-allowed`}
                    />
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.rootInviter.hint")}
                  </span>
                </label>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
