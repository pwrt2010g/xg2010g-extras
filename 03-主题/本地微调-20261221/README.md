<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 三主题菜单微调（2026-12-21，仅 pwrt2010g / maofan）

只改主题前端菜单渲染，不动全局 `menu.d`、不动 `rpcd`、不改任何 uci 配置；qwrt(design) 保持不变。

| 文件（相对 `/`） | 改动 | 改后 md5 | 原 md5 |
|---|---|---|---|
| `www/luci-static/resources/menu-naoki66.js` | `render(tree)` 过滤顶层 `dashboard` 与子项 `dashboard`（隐藏「控制面板」；保留 `admin/status/overview`） | `3e4bce7f7b02c78c3e8237f79dff3ade` | `bdfbd50ed0ead0395c2d1d4c8c32cbda` |
| `www/luci-static/naoki66/carbon.js` | 注释掉 simple 模式「常用/系统」与 pro 模式「全部设置」两处 `cb-nav-sect` 分节小字 | `fcf6754b92321ce0836d0bb5016bca18` | `4c6a56d20538963b28cac60d9fd1355f` |
| `www/luci-static/resources/menu-maofan.js` | `renderMainMenu` / `renderTabMenu` 过滤 `dashboard`（隐藏顶栏「控制面板」；保留「Maofan 概览」） | `9c3639c9c5dd811b5508ae8f0df1f77f` | `bd8c1223b7f30784a41d8c7e80c9011e` |
| `www/luci-static/naoki66/js-version` | 缓存 token `8a8755ad274de2db` → `20261221menufix`（bust carbon.js / menu-naoki66.js 缓存） | `c1222dd4fb139b89dd007a5b947c8411` | 17 B `8a8755ad274de2db` |

- diff 原文见本目录 `*.diff`；备份在路由器 `/root/theme-bak-20261221/`。
- **已并入 v22 重打 rootfs（`20261221-ff201ff1`，rootfs md5 `ddd7d491…` / itb md5 `33b7a39b…`）并保留设置刷入现机**，不再是 overlay 临时态。
- 若后续 apk 升级/重装对应主题包（`luci-theme-naoki66`、maofan）可能覆盖这 4 个文件，升后复查上表 md5。
- 回滚：把 `/root/theme-bak-20261221/*.orig` 拷回原路径（js-version 还原为 `8a8755ad274de2db`）。
