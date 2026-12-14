import type { Address } from "@/src/sdk";
import { MAINNET_UI_TEST_TOKEN_ADDRESS } from "./previewCoinDetail";

export interface PreviewRuntimeDefaults {
  chainId: number;
  factoryAddress: Address;
  tokenAddress: Address;
  vaultAddress?: Address;
}

const previewRuntimeDefaults: Record<string, PreviewRuntimeDefaults> = {
  "community-buyback-example": {
    chainId: 56,
    factoryAddress: "0xC3e4EE8f3c616D16297fAfcB9daab122D31eFA9E",
    tokenAddress: MAINNET_UI_TEST_TOKEN_ADDRESS,
    vaultAddress: "0x5093579176Ce1E6061fE5F808DBf972782B61c7d",
  },
  "flapixel-example": {
    chainId: 56,
    factoryAddress: "0x88a33780e1b3150Af85fBef52f344A43EBeC5A51",
    tokenAddress: "0x6BcC641D1eF33c4d7A2C9536a3E0356F77Ff7777",
    vaultAddress: "0x5592153295bc1b7fede99dfdad295aa3651811e4",
  },
  "premium-lock-vault": {
    chainId: 97,
    factoryAddress: "0x56Ad4EC19e82322841Eb882659B384d18500B912",
    tokenAddress: "0x18C7DD93A90f3B729E4D5a95Cb5F6D4FE6e07777",
    vaultAddress: "0x0f12588AC2Df4b40FbE4A1A24F9246D8B5Ad4E97",
  },
};

export function getPreviewRuntimeDefaults(folderName: string) {
  return previewRuntimeDefaults[folderName];
}
