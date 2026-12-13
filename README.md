# 溢价锁仓金库 · Flap Vault UI 预览版

基于官方 Flap Vault UI 模板构建的「溢价锁仓金库（Premium Lock-up Vault）」完整交互预览版，支持 BSC Testnet (`97`) 与 BSC Mainnet (`56`) 真实 `PremiumReader` 链上只读聚合、单次点击串联「授权 → 主交易」、以及 Factory 发币配置界面。

## 预览入口

- **金库主界面（默认首页自动跳转）**：`/premium-lock-vault`
  - 实时测试网（`PUSD99` / `chainId=97`）：`/premium-lock-vault?chainId=97&factoryAddress=0xD6c959074e3C56175Ce2c80BE56cC27521186d1F&vaultAddress=0x720a3b271968a7CCFC796c556F75A2Baf252baBB&tokenAddress=0x29C098e3A41f7e72cd155DCC4c161a36dd3C7777&marketPhase=dex-listed&riskLevel=1`
- **Factory 发币配置页（Flap 官方 Surface）**：`/premium-lock-vault?surface=launch-config&lang=zh`
- **Factory 发币配置独立预览页**：`/premium-launch-preview`

## 链上绑定地址

| 网络 | Factory | PremiumReader |
| :--- | :--- | :--- |
| BSC Testnet (`97`) | `0xD6c959074e3C56175Ce2c80BE56cC27521186d1F` | `0x2CF1DCB536f0487D224A944Ee829aFE6b37FEb6F` |
| BSC Mainnet (`56`) | `0x03b8c424f94390265f0d3f6e18b76ab3576b075f` | `0x00f469c5fee0504457fbf85fc7b4433edcfa8bb7` |

## 本地启动与部署

```bash
yarn install
yarn dev
```

可直接导入 Vercel 一键部署（仓库已配置 `vercel.json`，构建命令为 `next build`）。
