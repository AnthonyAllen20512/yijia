"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  isVaultLaunchConfigResultForSchema,
  type VaultLaunchConfigResult,
  type VaultLaunchSchema,
} from "@/src/sdk";
import { Alert, Button } from "@/src/ui";
import LaunchConfig from "@/src/vaults/premium-lock-vault/LaunchConfig";
import i18n from "@/src/vaults/premium-lock-vault/i18n.json";
import manifest from "@/src/vaults/premium-lock-vault/manifest.json";

const PREMIUM_CURVE_FACTORY_SCHEMA: VaultLaunchSchema = {
  isArray: false,
  description:
    "溢价锁仓金库：可配置四池比例、锁仓天数、溢价率、最低门槛、两级邀请与创世0号邀请人",
  fields: [
    { name: "floorFundBps", fieldType: "uint16", description: "溢价池比例（四池合计100%）", decimals: 2 },
    { name: "dividendFundBps", fieldType: "uint16", description: "质押分红池比例（四池合计100%）", decimals: 2 },
    { name: "buybackFundBps", fieldType: "uint16", description: "定时回购销毁池比例（0关闭，开启99%黑洞+1%裂变）", decimals: 2 },
    { name: "referralFundBps", fieldType: "uint16", description: "邀请奖励池比例（0关闭，默认5%直接回购代币进池）", decimals: 2 },
    { name: "lockDays", fieldType: "uint16", description: "锁仓天数（3-365天，默认100天）", decimals: 0 },
    { name: "premiumExtraBps", fieldType: "uint16", description: "溢价加价比例（0-100%，20%即120%盘面价）", decimals: 2 },
    { name: "buyIntervalSeconds", fieldType: "uint16", description: "定时回购间隔秒数（10-3600秒，默认60；关闭回购填0）", decimals: 0 },
    { name: "purchaseReserveBps", fieldType: "uint16", description: "单次使用回购池资金比例（1-100%，默认10%；关闭回购填0）", decimals: 2 },
    { name: "referralGen1Bps", fieldType: "uint16", description: "一代直推奖励比例（默认10%；关闭邀请填0）", decimals: 2 },
    { name: "referralGen2Bps", fieldType: "uint16", description: "二代间推奖励比例（默认5%；关闭邀请填0）", decimals: 2 },
    { name: "minStakePrincipal", fieldType: "uint256", description: "单笔最低质押门槛（默认50000e18即5W枚；0不限制）", decimals: 18 },
    { name: "rootInviter", fieldType: "address", description: "创世0号邀请人地址（开启邀请时必填且不可为0x0；关闭邀请填0x0）", decimals: 0 },
  ],
};

const INVALID: VaultLaunchConfigResult = { status: "invalid" };

export default function PremiumLaunchConfigLocalPreviewPage() {
  const [locale, setLocale] = useState<"zh" | "en">("zh");
  const [rawResult, setRawResult] = useState<VaultLaunchConfigResult>(INVALID);

  const messages = useMemo(
    () => (locale === "zh" ? i18n.zh : i18n.en) as Record<string, string>,
    [locale],
  );

  const factoryAddress = (manifest.match.bindings[0]?.factoryAddress ??
    "0xe8101B68429Db65e4E47484d3AC7Fa3c68E88aAB") as `0x${string}`;

  const onChange = useCallback((next: VaultLaunchConfigResult) => {
    setRawResult(next);
  }, []);

  const schemaValid = isVaultLaunchConfigResultForSchema(rawResult, PREMIUM_CURVE_FACTORY_SCHEMA);
  const result = schemaValid ? rawResult : INVALID;

  return (
    <main className="min-h-screen bg-[#05070e] text-white">
      <header className="sticky top-0 z-20 border-b border-white/[0.10] bg-[#070a13]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold tracking-wider text-[#D0FF00]">FLAP</span>
            <span className="text-xs text-[#94a3b8]">
              PremiumCurveFactory v2.4 · Launch Config Preview
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/premium-lock-vault"
              className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition hover:border-white/25 hover:text-white"
            >
              {locale === "zh" ? "查看 Vault 主界面" : "Open Vault UI"}
            </Link>
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === "zh" ? "en" : "zh"))}
              className="rounded-lg border border-[#818cf8]/40 bg-[#6366f1]/15 px-3 py-1.5 text-xs font-semibold text-[#c7d2fe] transition hover:bg-[#6366f1]/25"
            >
              {locale === "zh" ? "EN" : "中文"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1040px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            {locale === "zh"
              ? "Factory 发币配置面预览（PremiumCurveFactory 12 字段 Schema）"
              : "Factory Launch Config Preview (PremiumCurveFactory 12-Field Schema)"}
          </h1>
          <p className="text-xs leading-5 text-[#94a3b8] sm:text-sm">
            {locale === "zh"
              ? "当前使用本地合约 vaultDataSchema() 的完整 12 字段定义进行实时预览；PremiumCurveFactory 部署上链并在 manifest.json 填入真实地址后，/premium-lock-vault?surface=launch-config 将直接读取链上 Schema。"
              : "Using the exact 12-field vaultDataSchema() from PremiumCurveFactory.sol for local preview. Once deployed and bound in manifest.json, /premium-lock-vault?surface=launch-config reads the live on-chain schema directly."}
          </p>
        </div>

        <div
          data-vault-e2e-scope="vault-preview"
          data-launch-config-preview="true"
          data-launch-config-schema={JSON.stringify(PREMIUM_CURVE_FACTORY_SCHEMA)}
          data-launch-config-chain-id={97}
          data-launch-config-factory-address={factoryAddress}
          className="rounded-2xl border border-white/[0.10] bg-[#070b14]/85 p-3 shadow-[0_20px_60px_rgba(0,0,0,0.55)] sm:p-5"
        >
          <LaunchConfig
            context={{
              chainId: 97,
              factoryAddress,
              locale,
              tokenSymbol: "TEST",
              tokenName: "Premium Lock Token",
              schema: PREMIUM_CURVE_FACTORY_SCHEMA,
            }}
            messages={messages}
            onChange={onChange}
          />

          {!schemaValid ? (
            <div className="mt-4">
              <Alert tone="danger">
                Returned payload does not match PremiumCurveFactory 12-field vaultDataSchema().
              </Alert>
            </div>
          ) : null}

          <div className="mt-5 space-y-3 border-t border-white/[0.10] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94a3b8]">
              <span>
                {locale === "zh"
                  ? "Flap 宿主实时接收的底层链上参数（base units，准备 ABI 编码为 vaultData）"
                  : "Live structured base-unit payload received by Flap host (ready for ABI encoding)"}
              </span>
              <span
                className={
                  result.status === "valid"
                    ? "font-semibold text-emerald-400"
                    : "font-semibold text-amber-400"
                }
              >
                status: {result.status}
              </span>
            </div>

            {result.status === "valid" ? (
              <div className="rounded-xl border border-[#818cf8]/25 bg-[#050811] p-3">
                <pre
                  data-launch-config-values
                  className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-[#c7d2fe]"
                >
                  {JSON.stringify(result.values, null, 2)}
                </pre>
              </div>
            ) : null}

            <Button
              className="w-full"
              disabled={result.status !== "valid"}
              data-launch-config-confirm="true"
            >
              {locale === "zh"
                ? "确认配置并继续发币（Flap 宿主按钮预览 · 不会发送交易）"
                : "Confirm Configuration (Flap Host Preview Button · No Transaction Sent)"}
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
