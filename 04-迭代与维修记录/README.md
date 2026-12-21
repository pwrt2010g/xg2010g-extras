<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 04-迭代与维修记录

v12 – v22 的版本说明与实测/复测记录（只读文档，未改动内容；v22 含首版与同版本串「重打版」记录）。

## Release说明/

| 文件 | 对应版本 |
|---|---|
| `Release说明-20261217v12.md` | v12（20261217） |
| `Release说明-20261218v13.md` | v13（20261218） |
| `Release说明-20261218-ff201fe1.md` | 20261218-ff201fe1（v13 → v14 过渡版） |
| `Release说明-20261218-ff201fe2.md` | 20261218-ff201fe2（v14） |
| `Release说明-20261218pwrt2010gv1.md` | pwrt2010g 主题版（20261218） |
| `Release说明-20261220-ff201fe4.md` | 20261220-ff201fe4（v16） |
| `Release说明-20261220-ff201fe5.md` | 20261220-ff201fe5（v17） |
| `Release说明-20261220-ff201fe6.md` | 20261220-ff201fe6（v18） |
| `Release说明-20261220-ff201fe7.md` | 20261220-ff201fe7（v19） |
| `Release说明-20261221-ff201fe8.md` | 20261221-ff201fe8（v20） |
| `Release说明-20261221-ff201fe9.md` | 20261221-ff201fe9（v21，当前基线） |
| `Release说明-20261221-ff201ff1.md` | 20261221-ff201ff1（v22 重打版：rpcd 2 处 ubus 泄漏热修 + 主题菜单微调 4 文件进 rootfs） |

## 复测记录/

按版本归档的构建/验签记录、自检输出、PPE 天花板实测与专项报告：

| 目录 | 内容 |
|---|---|
| `07-复测记录-20261218-ff201fe3/` | `check-fe3-PASS59.txt`、`lan2压测汇总.txt`、`stress-fe3-mac.log`、`stress-fe3-state.log` |
| `07-复测记录-20261220-ff201fe4/` | `构建与验签记录.txt` |
| `07-复测记录-20261220-ff201fe5/` | `构建与验签记录.txt`、`check-fe5-PASS94.txt` |
| `07-复测记录-20261220-ff201fe6/` | `构建与验签记录.txt`、`check-v18-result-live.txt`、`PPE天花板实测.txt` |
| `07-复测记录-20261220-ff201fe7/` | `构建与验签记录.txt`、`check-v19-result-live.txt`、`PPE天花板实测.txt` |
| `07-复测记录-20261221-ff201fe8/` | `构建与验签记录.txt`、`check-v20-result-live.txt`、`PPE天花板实测.txt` |
| `07-复测记录-20261221-ff201fe9/` | `构建与验签记录.txt`、`check-v21-result-live.txt`、`PPE天花板实测.txt`、`997桥接TTL实测报告.txt` |
| `07-复测记录-20261221-ff201ff1/` | 首版 + 重打版：`构建与验签记录.txt`（含重打段）、`PPE天花板实测-首版.txt`、`PPE天花板实测.txt`（重打版）、`check-v22-result-live.txt`、`check-v22-rebuild-result-live.txt` |

说明：以上为历代固件测试时的原始记录文本，内含测试时的公网地址/实测数值，仅供核对与回溯；不代表当前网络环境。

- 「PPE 天花板」实测报告的方法与结论汇总另见 `06-PPE天花板/`（本目录 `PPE天花板实测.txt` 为各版原文）。

## 验证脚本/

各版现机自检脚本（`check-*-on-router.sh`，755；只读检查，不改机）：

| 文件 | 对应版本 / 判定点 |
|---|---|
| `check-20261220-ff201fe4-on-router.sh` | v16（fe4）自检 |
| `check-20261220-ff201fe5-on-router.sh` | v17（fe5）自检（含 iStore/design） |
| `check-20261220-ff201fe6-on-router.sh` | v18（fe6）自检 PASS=94 |
| `check-20261220-ff201fe7-on-router.sh` | v19（fe7）自检 PASS=129/138 |
| `check-20261221-ff201fe8-on-router.sh` | v20（fe8）自检 PASS=138 |
| `check-20261221-ff201fe9-on-router.sh` | v21（fe9）自检 PASS=152（含 986-03 寄存器 6 项、主题 qwrt 8 项） |
| `check-20261221-ff201ff1-on-router.sh` | v22（ff1）自检 PASS=159（v21 152 项 + 7 项 rpcd 热修/泄漏回归）；首版与重打版刷后均 159/0 |

用法：`sh check-20261221-ff201ff1-on-router.sh`（现机 v22）；输出 `RESULT: PASS=… FAIL=…`，对应结果见 `复测记录/*/check-v*-result-live.txt`。
