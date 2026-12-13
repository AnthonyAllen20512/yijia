# 溢价锁仓金库 · Flap Vault UI 预览版

基于官方 Flap Vault UI 模板构建的「溢价锁仓金库（Premium Lock-up Vault）」完整交互预览版，支持 BSC Testnet (`97`) 与 BSC Mainnet (`56`) 真实 `PremiumReader` 链上只读聚合、单次点击串联「授权 → 主交易」、以及 Factory 发币配置界面。

## 预览入口

- **金库主界面（默认首页自动跳转）**：`/premium-lock-vault`
  - 实时测试网（`PUSD99` / `chainId=97`）：`/premium-lock-vault?chainId=97&factoryAddress=0xe8101B68429Db65e4E47484d3AC7Fa3c68E88aAB&vaultAddress=0xe1D1087F789eeD4767234f8f0547695aE7F04F56&tokenAddress=0x594e119F9358600Af3FCF91fEA0Cf8a473DD7777&lang=zh`
- **Factory 发币配置页（Flap 官方 Surface）**：`/premium-lock-vault?surface=launch-config&lang=zh`
- **Factory 发币配置独立预览页**：`/premium-launch-preview`

## 链上绑定地址

| 网络 | Factory | PremiumReader |
| :--- | :--- | :--- |
| BSC Testnet (`97`) | `0xe8101B68429Db65e4E47484d3AC7Fa3c68E88aAB` | `0x1A2Dc125FB57913c5e7A0B4c4682311F319a2360` |
| BSC Mainnet (`56`) | `0x03b8c424f94390265f0d3f6e18b76ab3576b075f` | `0x00f469c5fee0504457fbf85fc7b4433edcfa8bb7` |

## 本地启动与部署

```bash
yarn install
yarn dev
```

可直接导入 Vercel 一键部署（仓库已配置 `vercel.json`，构建命令为 `next build`）。
