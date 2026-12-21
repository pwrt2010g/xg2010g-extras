<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 历史固件归档 · v1–v12（2026-12-16 ～ 2026-12-17）

> XG2010G QWRT 定制固件最早 12 版的本地归档。文件来自 `~/firmware/1203-macvlan/`，**bytes 未改动**，文件名保留当年归档原名。
> 校验：`md5sum -c MD5SUMS.txt`、`shasum -a 256 -c SHA256SUMS.txt`（本目录下执行）。

## 版本沿革与现存文件

| 版本 | 时间（GMT+8） | 关键改动 | 归档文件 | 大小（B） | md5 | 状态 |
|---|---|---|---|---|---|---:|---|
| v1 系 | 12-16 下午 | 首版 QWRT 定制：QWRT 品牌 / Design 主题 / 空白配置；名为 `20261216v1`；当天 fixed / fixed2 / fixed3 多次重打 | `QWRT.XG2010G20261216.itb` | 48,784,485 | `1aba4916…` | ✅ 早期有效修复版（现存件）；v1 终版 fixed3 `022de349…`（48,874,597B）被后续同名覆盖，未留档 |
| v2 | — | **未单独发布**；版本串 `20261216v2` 被 v6 的 meta 沿用 | — | — | — | — |
| v3 | — | **未单独发布**；`20261216v3-octest` 是 v7a 超频测试版的串 | — | — | — | — |
| v4 | 12-16 21:07 | 新增 `qacore-fix`（修 overlay 白化导致的自启丢失）、默认超频 1200 | — | 47,862,885 | `b0421ef8…` | ⚠️ 原文件未留档 |
| v5 | 12-16 21:23 | 合入自带 SoC/CPU 页面（`airoha_npu/status.js`），两处超频默认 1400→1200 | `QWRT.XG2010G20161216-v5.itb` | 47,871,077 | `75c38a3c…` | ✅ |
| v6 | 12-16 22:47 | 合入上游 12-15 PPE 新补丁 + 新内核 `#3`；lan2 恢复正常 | `QWRT.XG2010G20161216-v6.itb` | 47,912,062 | `13847b0a…` | ✅（meta 版本串为 `20261216v2`） |
| v7a | 12-16 23:50～00:05 | 超频测试版：DTB 删 `airoha,force-direct-pll`，回 ATF SMC（修 direct-PLL 随机重启） | — | 47,907,980 | `deafe019…` | ⚠️ 仅测试版，未出正式 v7；原文件未留档 |
| v8 | 12-17 00:30 前后 | 页面扩 1600 八档（OC 9 档下拉） | `QWRT.XG2010G20161216-v8-BAD-missing-emptydirs.itb` | 47,903,870 | `b591ff6b…` | ❌ **坏版：mksquashfs 漏 33 个空目录，刷入变砖，仅作留档，勿刷** |
| v9 | 12-17 凌晨 | 修复空目录重打；经 U-Boot 刷入救回 | `QWRT.XG2010G20161216-v9.itb` | 47,907,966 | `9ecdbc7f…` | ✅ |
| v10 | 12-17 01:56 | ponled 新增模式三（`traffic_nosig`）/模式四（`traffic_green`） | `QWRT.XG2010G20161216-v10.itb` | 47,907,968 | `ae9d5fda…` | ✅ |
| v11 | 12-17 15:56 | rootfs 加入 phyreset 四件套、`board.d/01_leds`、qacore-fix/ocboot/rpcd 更新、主题键改 pwrt2010g | `QWRT.XG2010G20161216-v11.itb` | 47,985,792 | `17204a19…` | ✅ |
| v12 | 12-17 20:00 | 内核补丁持久化 **bit22**（开机即 `PSE_FC_CFG=0x00A102EB`，内核 `#4`）；rootfs 沿用 v11 | `QWRT.XG2010G20161216-v12.itb` | 47,985,792 | `b10b21ee…` | ✅ 首个带 Release 说明的版本 |

## 缺失与注意

- **无 v2、v3、v7 独立版本**；**v4、v7a 文件已丢失**（当年放 `/tmp/kwork`，已清理）；v1 终版（fixed3）未留档，现存 v1 系为 48,784,485B 有效版。
- **v8 是已知坏版**（文件名已标 `v8-BAD-missing-emptydirs`）：mksquashfs 漏了 33 个空目录，刷入后无法开机；**不要刷它**。
- v9–v11 系统内 `/etc/openwrt_version` 仍显示 `20261216v1`（只有 FIT/meta 版本串不同），判断版本以 itb md5/文件名或 meta 为准。
- 完整实测记录见 `../04-迭代与维修记录/` 与 `../01-补丁/06-v12新增-bit22修复/`（v12 内核 diff + `9999-49` patch）；v1–v11 当时未写独立 Release 说明。
- **零二进制（2026-12-21 治理）**：8 个 itb 已移出 git，放在 Release `assets-20261221`（同名资产，SHA-256 见根 `ASSETS-SHA256SUMS.txt`）；本目录保留 `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt`（原清单改名）与沿革说明。把下载的 itb 放回本目录后：`md5sum -c ASSETS-MD5SUMS.txt` / `sha256sum -c ASSETS-SHA256SUMS.txt`。
- 本目录只收 v1–v12；v13 与 `pwrt2010gv1` 两个过渡版见 `../09-过渡版固件-v13-pwrt2010gv1/`；`20261218-ff201fe1` 起的正式版 itb 走固件仓库 Releases（`pwrt2010g/xg2010g`）。

资产名说明：Release 上的 itb 资产名用 `QWRT.XG2010G…`（GitHub 将中文「原版」规范为 `.`），与本目录清单一致；下载后直接 `md5sum -c ASSETS-MD5SUMS.txt`。
