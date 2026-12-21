<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 过渡版固件 · v13 / pwrt2010gv1（2026-12-18）

> 位于 `08-历史固件-v1-v12/` 与固件仓库 Releases（`20261218-ff201fe1` 起）之间的两个过渡版。**本地归档原文件，bytes 未改**。
> 校验：本目录 `md5sum -c MD5SUMS.txt`、`shasum -a 256 -c SHA256SUMS.txt`。

| 版本 | 构建时间（GMT+8） | 关键改动 | 归档文件 | 大小（B） | md5 | sha256 |
|---|---|---|---|---:|---|---|
| **v13**（20261218v13） | 12-18 01:32 最终版 | 内核沿用 v12 `#4`；rootfs 在 v12 基础上只更新 `luci.naoki66_overview` rpcd 与 `naoki66_overview/status.js`（3881 条路径/权限与 v12 一致） | `QWRT.XG2010G20161216-v13.itb` | 47,985,792 | `ff170fe6a55e2f004ad878274c965799` | `3d453bdf5a8b5eac973862b2190759300d160ca5a1f0e96fe419fb92a2544818` |
| **pwrt2010gv1**（20261218pwrt2010gv1） | 12-18 02:44 | 基于 v13 最终版，仅把 4 个版本标识文件由 `20261216v1` 改为 `20261218pwrt2010gv1`（FIT desc / meta 同步）；内核沿用 `#4` | `QWRT.XG2010G20261218pwrt2010gv1.itb` | 47,985,808 | `e08c3d28881d7343fd88a333ae9025c0` | `0e311123a484a86da89526fbaea3ef85a445e352344869bc76e9b108f36c50c8` |

## 说明

- **零二进制（2026-12-21 治理）**：2 个 itb 已移出 git，放在 Release `assets-20261221`（同名资产）；本目录保留改名后的 `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt` 与说明，下载 itb 放回后用它们校验。
- 这两个版本只改 rootfs，**没有新增内核补丁**；`01-补丁/` 无 v13 目录属正常（v12 的 `9999-49`/diff 见 `01-补丁/06-v12新增-bit22修复/`，v14 的 diff 见 `07-v14新增-2vlan-macvlan/`）。
- 两者的 Release 说明在 `04-迭代与维修记录/Release说明/`：`Release说明-20261218v13.md`、`Release说明-20261218pwrt2010gv1.md`。
- 重建后的 `20261218-ff201fe1`（md5 `888cbe9e…`，基于 v13 最终版）以及 `ff201fe2` 起的正式版 itb 均在固件仓库 Releases：<https://github.com/pwrt2010g/xg2010g/releases>，不在此重复收录。
- v13 在 12-18 当天经历多次重打；此处为最终版（itb md5 `ff170fe6…`），与 `Release说明-20261218-ff201fe1.md` 中引用的 v13 最终版一致。

资产名说明：Release 上的 itb 资产名用 `QWRT.XG2010G…`（GitHub 将中文「原版」规范为 `.`），与本目录清单一致；下载后直接 `md5sum -c ASSETS-MD5SUMS.txt`。
