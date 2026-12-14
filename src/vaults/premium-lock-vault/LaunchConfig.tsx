"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, Layers, Lock, ShieldCheck, Sliders, Users } from "lucide-react";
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

// Shared Institutional Pro Desk styling aligned with Component.tsx
const glassSection =
  "relative overflow-hidden rounded-xl border border-white/[0.12] bg-[#0a0e18]/92 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.42)]";
const fieldShell =
  "flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#050811]/95 px-3 py-2 transition focus-within:border-[#818cf8]/65 focus-within:shadow-[0_0_0_2px_rgba(129,140,248,0.16)]";
const fieldShellInvalid =
  "flex items-center gap-2 rounded-lg border border-rose-400/55 bg-[#12070d]/90 px-3 py-2 transition focus-within:border-rose-400 focus-within:shadow-[0_0_0_2px_rgba(251,113,133,0.18)]";
const rawInput =
  "w-full min-w-0 bg-transparent text-sm font-semibold tabular-nums text-white outline-none placeholder:font-normal placeholder:text-[#556078]";
const chipBtn =
  "inline-flex h-7 items-center justify-center rounded-md border border-white/[0.10] bg-white/[0.03] px-2.5 text-xs font-medium tabular-nums text-[#cbd5e1] transition hover:border-[#818cf8]/50 hover:bg-[#6366f1]/15 hover:text-white";
const chipBtnActive =
  "inline-flex h-7 items-center justify-center rounded-md border border-[#818cf8]/65 bg-[#6366f1]/24 px-2.5 text-xs font-semibold tabular-nums text-white shadow-[0_0_12px_rgba(99,102,241,0.28)]";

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

function TopLaserBeam({
  color,
  glowColor,
  delayMs = 0,
  durationMs = 24000,
  radius = 12,
}: {
  color: string;
  glowColor: string;
  delayMs?: number;
  durationMs?: number;
  radius?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGRectElement>(null);
  const coreRef = useRef<SVGRectElement>(null);
  const headRef = useRef<SVGRectElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const inset = 1;
  const rectW = Math.max(0, size.w - inset * 2);
  const rectH = Math.max(0, size.h - inset * 2);
  const rx = Math.max(0, Math.min(radius - inset, Math.floor(Math.min(rectW, rectH) / 2)));
  const perim =
    rectW > 2 && rectH > 2
      ? 2 * (rectW - 2 * rx + (rectH - 2 * rx)) + 2 * Math.PI * rx
      : 0;
  const trailLen = Math.max(48, Math.min(220, perim * 0.2));
  const coreLen = Math.max(24, Math.min(110, perim * 0.1));
  const headLen = Math.max(8, Math.min(26, perim * 0.025));

  useEffect(() => {
    if (perim <= 20) return;
    const opts: KeyframeAnimationOptions = {
      duration: durationMs,
      delay: delayMs,
      iterations: Infinity,
      easing: "linear",
    };
    const coreLeadShift = trailLen - coreLen;
    const headLeadShift = trailLen - headLen;
    const trailAnim = trailRef.current?.animate(
      [{ strokeDashoffset: "0px" }, { strokeDashoffset: `${-perim}px` }],
      opts,
    );
    const coreAnim = coreRef.current?.animate(
      [
        { strokeDashoffset: `${-coreLeadShift}px` },
        { strokeDashoffset: `${-(coreLeadShift + perim)}px` },
      ],
      opts,
    );
    const headAnim = headRef.current?.animate(
      [
        { strokeDashoffset: `${-headLeadShift}px` },
        { strokeDashoffset: `${-(headLeadShift + perim)}px` },
      ],
      opts,
    );
    return () => {
      trailAnim?.cancel();
      coreAnim?.cancel();
      headAnim?.cancel();
    };
  }, [coreLen, delayMs, durationMs, headLen, perim, trailLen]);

  return (
    <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
      {perim > 20 ? (
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          fill="none"
          className="block h-full w-full"
        >
          <rect
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.22}
            strokeWidth={1}
          />
          <rect
            ref={trailRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.48}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeDasharray={`${trailLen.toFixed(1)} ${Math.max(1, perim - trailLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 6px ${glowColor})` }}
          />
          <rect
            ref={coreRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.92}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray={`${coreLen.toFixed(1)} ${Math.max(1, perim - coreLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 4px ${color})` }}
          />
          <rect
            ref={headRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke="#ffffff"
            strokeOpacity={0.92}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeDasharray={`${headLen.toFixed(1)} ${Math.max(1, perim - headLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 5px ${color})` }}
          />
        </svg>
      ) : null}
    </div>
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
  const size = 176;
  const strokeWidth = 18;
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
    <div className="relative mx-auto flex h-[176px] w-[176px] shrink-0 items-center justify-center">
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
          stroke="rgba(255,255,255,0.07)"
          strokeWidth={strokeWidth}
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
        <span className="text-[11px] font-medium text-[#94a3b8]">{centerLabel}</span>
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

  const formatBpsToInput = (bps: number): string => {
    const pct = bps / 100;
    return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, "");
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
      color: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.48)",
      accentText: "text-[#7dd3fc]",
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
      color: "#818cf8",
      glow: "rgba(129, 140, 248, 0.48)",
      accentText: "text-[#a5b4fc]",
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
      color: "#34d399",
      glow: "rgba(52, 211, 153, 0.45)",
      accentText: "text-[#6ee7b7]",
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
      color: "#e879f9",
      glow: "rgba(232, 121, 249, 0.45)",
      accentText: "text-[#f0abfc]",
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
      className="w-full space-y-4 text-[#e2e8f0]"
      data-flap-launch-config="true"
    >
      {/* Hero Header (Clean, no shortcut presets) */}
      <section className={glassSection}>
        <TopLaserBeam
          color="#818cf8"
          glowColor="rgba(129, 140, 248, 0.5)"
          delayMs={0}
        />
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#818cf8]/40 bg-[#6366f1]/15 text-[#a5b4fc]">
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                  {t("launchConfig.title")}
                </h2>
              </div>
              <p className="max-w-2xl text-xs leading-5 text-[#94a3b8] sm:text-sm">
                {t("launchConfig.description")}
              </p>
            </div>
            <StatusBadge tone={evaluation.isValid ? "success" : "warning"}>
              {t(evaluation.isValid ? "launchConfig.states.ready" : "launchConfig.states.invalid")}
            </StatusBadge>
          </div>
        </div>
      </section>

      {/* Section 1: 4-Pool Revenue Split (Live Donut/Pie Chart + Interactive Progress Sliders) */}
      <section className={glassSection}>
        <TopLaserBeam
          color="#38bdf8"
          glowColor="rgba(56, 189, 248, 0.48)"
          delayMs={700}
        />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">
                {t("launchConfig.sections.allocation.title")}
              </h3>
            </div>
            <span
              className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                evaluation.totalBps === BPS_TOTAL
                  ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                  : "border-rose-400/45 bg-rose-500/12 text-rose-300"
              }`}
            >
              {t("launchConfig.sections.allocation.totalLabel", {
                total: formatBpsPercent(evaluation.totalBps),
              })}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-[200px_minmax(0,1fr)] md:items-center">
            {/* Left: Live Donut / Pie Chart */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#060912]/75 px-4 py-5">
              <AllocationDonutChart
                segments={donutSegments}
                totalBps={evaluation.totalBps}
                centerLabel={t("launchConfig.sections.allocation.chartCenter")}
              />
            </div>

            {/* Right: 4 Pool Progress Bars + Sliders + Direct Numeric Inputs (Capped at 100% total) */}
            <div className="space-y-2.5">
              {poolRows.map((pool) => {
                const sliderPct = Math.min(100, Math.max(0, Math.round(pool.bps / 100)));
                const barPct = Math.min(100, Math.max(0, pool.bps / 100));
                return (
                  <div
                    key={pool.key}
                    className="rounded-xl border border-white/[0.08] bg-[#060912]/75 px-3.5 py-2.5"
                  >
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
                        <span className="truncate text-xs font-semibold text-[#e2e8f0]">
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

                    {/* Visual Progress Bar + Interactive Range Slider (Hard-capped so total never exceeds 100%) */}
                    <div className="relative mt-2 flex h-4 items-center">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07] ring-1 ring-inset ring-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-[width] duration-150"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: pool.color,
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

      {/* Section 2: Core Lock-up, Premium & Minimum Stake (Clean Direct Inputs, No Quick Chips) */}
      <section className={glassSection}>
        <TopLaserBeam
          color="#a78bfa"
          glowColor="rgba(167, 139, 250, 0.45)"
          delayMs={1400}
        />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#a78bfa]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">
              {t("launchConfig.sections.core.title")}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* lockDays */}
            <div className="space-y-1.5">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#cbd5e1]">
                    {t("launchConfig.fields.lockDays.label")}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-[#a5b4fc]">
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
                  <span className="shrink-0 text-xs text-[#94a3b8]">
                    {t("launchConfig.units.days")}
                  </span>
                </div>
              </label>
              <p className="text-[11px] leading-4 text-[#7c8aa5]">
                {t("launchConfig.fields.lockDays.hint")}
              </p>
            </div>

            {/* premiumExtraBps */}
            <div className="space-y-1.5">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#cbd5e1]">
                    {t("launchConfig.fields.premiumExtraBps.label")}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-[#7dd3fc]">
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
                  <span className="shrink-0 text-xs font-semibold text-[#7dd3fc]">%</span>
                </div>
              </label>
              <p className="text-[11px] leading-4 text-[#7c8aa5]">
                {t("launchConfig.fields.premiumExtraBps.hint")}
              </p>
            </div>

            {/* minStakePrincipal */}
            <div className="space-y-1.5">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#cbd5e1]">
                    {t("launchConfig.fields.minStakePrincipal.label")}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[11px] text-[#94a3b8]">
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
                  <span className="shrink-0 text-xs font-medium text-[#94a3b8]">{tokenLabel}</span>
                </div>
              </label>
              <p className="text-[11px] leading-4 text-[#7c8aa5]">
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
          <TopLaserBeam
            color="#34d399"
            glowColor="rgba(52, 211, 153, 0.42)"
            delayMs={2100}
          />
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[#34d399]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white">
                  {t("launchConfig.sections.buyback.title")}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleToggleBuyback}
                className={evaluation.buybackEnabled ? chipBtnActive : chipBtn}
              >
                {t(
                  evaluation.buybackEnabled
                    ? "launchConfig.states.moduleOn"
                    : "launchConfig.states.moduleOff",
                )}
              </button>
            </div>

            {!evaluation.buybackEnabled ? (
              <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs leading-5 text-[#8b98b1]">
                {t("launchConfig.sections.buyback.disabledHint")}
              </p>
            ) : null}

            <div
              className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
                evaluation.buybackEnabled ? "" : "opacity-60"
              }`}
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#cbd5e1]">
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
                  <span className="shrink-0 text-xs text-[#94a3b8]">
                    {t("launchConfig.units.seconds")}
                  </span>
                </div>
                <span className="block text-[11px] leading-4 text-[#7c8aa5]">
                  {t("launchConfig.fields.buyIntervalSeconds.hint")}
                </span>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#cbd5e1]">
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
                  <span className="shrink-0 text-xs font-semibold text-[#6ee7b7]">%</span>
                </div>
                <span className="block text-[11px] leading-4 text-[#7c8aa5]">
                  {t("launchConfig.fields.purchaseReserveBps.hint")}
                </span>
              </label>
            </div>
          </div>
        </section>

        {/* Two-Tier Referral Module (Fixed 10% / 5% Rates; Only Root Inviter Configurable) */}
        <section className={glassSection}>
          <TopLaserBeam
            color="#e879f9"
            glowColor="rgba(232, 121, 249, 0.42)"
            delayMs={2800}
          />
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#e879f9]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white">
                  {t("launchConfig.sections.referral.title")}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleToggleReferral}
                className={evaluation.referralEnabled ? chipBtnActive : chipBtn}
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
                  <span className="block text-xs font-medium text-[#cbd5e1]">{t(label)}</span>
                  <select
                    className={fieldShell + " w-full cursor-pointer text-sm font-semibold text-[#f0abfc]"}
                    name={field}
                    data-launch-config-unit="human"
                    value={evaluation.referralEnabled ? bps / 100 : 0}
                    onChange={(event) => {
                      if ((event.target.value !== "0") !== evaluation.referralEnabled) handleToggleReferral();
                    }}
                  >
                    <option value={bps / 100}>{formatBpsPercent(bps)}</option>
                    <option value="0">{t("launchConfig.sections.referral.offChoice")}</option>
                  </select>
                </label>
              ))}
            </div>
            <p className="text-xs leading-5 text-[#aab8cf]">{t("launchConfig.sections.referral.linkedHint")}</p>

            {!evaluation.referralEnabled ? (
              <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs leading-5 text-[#8b98b1]">
                {t("launchConfig.sections.referral.disabledHint")}
              </p>
            ) : null}

            <div className={evaluation.referralEnabled ? "" : "opacity-60"}>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#cbd5e1]">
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
              <ShieldCheck className="h-4 w-4 text-[#818cf8]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">
                {t("launchConfig.sections.policy.title")}
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-0.5 text-[#cbd5e1]">
                {t("launchConfig.sections.policy.vaultMin")}
              </span>
              <span className="rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-0.5 text-[#cbd5e1]">
                {t("launchConfig.sections.policy.noNativeDividend")}
              </span>
              <span className="rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-0.5 text-[#cbd5e1]">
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
                  <div
                    key={item.label}
                    className="rounded-lg border border-white/[0.08] bg-[#060912]/80 px-3 py-2"
                  >
                    <div className="text-[11px] text-[#8b98b1]">{item.label}</div>
                    <div className="mt-0.5 truncate text-xs font-semibold tabular-nums text-white">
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
  );
}
