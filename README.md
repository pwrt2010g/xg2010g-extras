<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# XG2010G（Airoha AN7581）QWRT 补丁 / 自建页面 / 主题 / 历史固件 / 扩展包合集

> 固件本体（itb / 在线升级）见：[pwrt2010g/xg2010g](https://github.com/pwrt2010g/xg2010g)（Releases）
> 本仓库是固件之外的配套资源，采集自现机运行版 **v23 `20261223-ff201ff2`**（Linux 6.18.60，Airoha AN7581 / Gemtek XG2010G）；v23 = v22 `20261221-ff201ff1` 全部内容 + `/usr/bin/pse-buffer-guard.sh` 升级为 v2.3 健康感知守卫（仅此 1 个运行文件改动 + 版本串 5 文件），内核/模块/其余 rootfs 与 v22 逐字节相同。
> **二进制附件不在 git 中**：10 个历史/过渡版 itb、39 张 PNG、6 个 `.lmo`、5 个 `.ko`、字体/图标/`en7581_npu_rv32.bin` 全部在 Release [`assets-20261221`](https://github.com/pwrt2010g/xg2010g-extras/releases/tag/assets-20261221)；清单见 [`ASSETS-SHA256SUMS.txt`](ASSETS-SHA256SUMS.txt) 与 [`BINARIES.md`](BINARIES.md)。

## 目录

| 目录 | 内容 | 文件数 |
|---|---|---:|
| `01-补丁/` | QWRT 1203 官方补丁 218 件 + 2026-12-15 上游更新 10 件 + 802.1ad 2 件 + macvlan 3 件（含上游原件）+ 1029 原始十件 + v12 `9999-49`（bit22）+ v14（双层 VLAN / macvlan / PPPoE diff、EN8811H LED）+ v15（禁流统计改道）+ v18–v20 新增 20 件 + **v21 新增 997-A（独立 `.patch`：`997-A-nf_flow_table-bridge-ttl.patch`）、986-03（独立 `.patch`）、主题 diff + **v23 PSE 守卫 v2.3 补丁 `PSE守卫-v2.3健康感知.patch`**。含 `00-README-补丁说明.md` 与 `MD5SUMS.txt` | 291 |
| `02-自建页面/` | 自建 LuCI 页面四件套（前端 + menu.d + acl.d + rpcd 后端）：CPU 超频自启（ocboot）、SoC Status（中文「芯片状态」）与 NPU 八核心（cores）、LED 灯效（ledfx）、PON 指示灯（ponled）、PHY 复位（phyreset）、状态页 PON/mwan3 扩展；附自建守护/初始化：`airoha-overclock`+`airoha-oc-guard.sh`+`qacore-fix`、`ledfxd.lua`、`ponledd.lua`、`ppe-bind-rate`、`pse-buffer-guard`+`.sh`。自建中文 `.lmo` 在附件归档内。**不含 etc/config 个人设置** | 33 |
| `03-主题/` | 三套主题的 overlay 文件：`qwrt/`（design 绿主题，自建，11 文件）、`pwrt2010g/`（naoki66 / Carbon，第三方，111 文件）、`maofan/`（第三方，含采集器服务，38 文件）+ `本地微调-20261221/`（pwrt2010g / maofan 菜单微调 diff 与说明）；字体/图标/图片等二进制在附件归档内，解压即还原。**不含 etc/config 个人设置** | 167 |
| `04-迭代与维修记录/` | 各版本 Release 说明（v12 – v23）、07-复测记录（构建/验签记录、自检输出、PPE 天花板实测含 v22 首版/重打版与 v23、桥接 TTL 实测等）与现机自检脚本（`验证脚本/`，含 v23 ff2 的 164 项） | 51 |
| `05-说明书与修改记录/` | `变更记录_2026-10-28.md`、`修复对账报告-2026-10-30.md`、`PPE全套说明书`（v16–v22，7 份）、`组件说明书与改动历史`（v16–v22，7 份）、`怎么用-快速上手.txt`（v22）、`PSE守卫v2.3修复记录-20261223-ff201ff2.md`（v23） | 19 |
| `06-PPE天花板/` | 「PPE 天花板」独立目录：`01-能力天花板总表.md`（逐项：天花板/怎么提升的/怎么验证/实测依据，v14→v22）+ `02-v21新补丁与提升点.md` + `03-实测方法步骤.md` + `README.md`（结果汇总）+ `实测报告/` v18–v23 七份原文（v22 首版 + 重打版 + v23） | 11 |
| `07-关键运行件/` | 现役编译产物说明：`fw4.uc`（文本）+ `MD5-关键运行件.txt`（哈希/大小/配套内核）+ `README.md`；5 个 `.ko` 与 `en7581_npu_rv32.bin` 在附件归档内（`tar xzf extras-binary-assets-20261221.tar.gz -C .` 还原到本目录）；另含 `pse-buffer-guard-v2.3.sh`（v23 守卫） | 4 |
| `08-历史固件-v1-v12/` | v1–v12 早期 itb 的**校验清单与沿革说明**（8 个 itb 本体在附件归档内：v1 系、v5、v6、v8-BAD、v9、v10、v11、v12）+ `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt` + `README.md`（版本沿革、v8 坏版警示、v4/v7a 缺失说明） | 3 |
| `09-过渡版固件-v13-pwrt2010gv1/` | v13 最终版（`ff170fe6…`）与 pwrt2010gv1（`e08c3d28…`）两个过渡版 itb 的校验清单与说明（itb 本体在附件归档内）+ `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt` | 3 |
| `10-扩展包/` | 从 v21 itb 的 rootfs 提取：`iStore/`、`naoki66-OTA/`、`maofan/`、`IPTV/`；**均不含 etc/config**；二进制（图标/字体/`.lmo` 等）在附件归档内 | 128 |
| `11-截图/` | PPE 全套 `04-截图/` 3 张对照/页面截图（PNG 在附件归档内）+ `README.md` | 1 |

（根 `MD5SUMS.txt` 与 `01-补丁/MD5SUMS.txt` 逐文件覆盖本仓全部文本文件；`tests/run_tests.sh` 逐条校验。）

## 治理与许可

- **零二进制**：git 里只有文本（补丁/源码/文档/清单）。`scripts/check_cleanroom.sh` gate 1 禁止二进制扩展名再入库；所有二进制在 Release `assets-20261221`。仓体积 ~5 MB，clone 秒级。
- **许可**：代码/脚本/自写补丁 `GPL-2.0-or-later`，文档 `CC-BY-SA-4.0`；第三方主题与包保留原许可。见 [`LICENSE`](LICENSE)、[`THIRD-PARTY.md`](THIRD-PARTY.md)、[`SPDX-COVERAGE.md`](SPDX-COVERAGE.md)。
- **五门禁**（`scripts/check_cleanroom.sh`）：① 零二进制 ② 自建文件 SPDX 头（`02-自建页面/root/`、`03-主题/qwrt/root/` 为现机逐字节镜像、与第三方目录一起按政策豁免，见 SPDX-COVERAGE.md）③ 隐私正则（真实 WAN IPv4/IPv6 前缀、硬件 MAC、LOID 尾号）④ 校验清单 `md5sum -c` ⑤ 语法/编译（`bash -n`、`node --check`（ESM 按 module）、`json.tool`、`gcc -std=c11 -Werror` 编译 `tests/contract/contract_abi.c` 的 12 条 `_Static_assert`）。
- **断言测试**（`tests/run_tests.sh`）：逐条校验清单、SPDX、隐私、语法、治理断言，输出 `RESULT: PASS=N FAIL=0`。
- **CI**：`.github/workflows/gate.yml` 每次 push/PR 自动执行以上门禁与测试。

## 校验

```sh
# 全仓库文本（根目录清单，不含 MD5SUMS.txt 自身）
md5sum -c MD5SUMS.txt
# 补丁目录（路径相对 01-补丁/）
cd 01-补丁 && md5sum -c MD5SUMS.txt
# 二进制附件（先下载 assets-20261221 的 11 个资产到同一目录）
sha256sum -c ASSETS-SHA256SUMS.txt
# 一键门禁 + 断言
bash scripts/check_cleanroom.sh
bash tests/run_tests.sh
```

## 使用

- **补丁**：先读 `01-补丁/00-README-补丁说明.md`（各目录来源、v12–v22 增补、适用基线与保留项）。补丁基线是 QWRT 1203（6.18.60 + 官方 218 补丁栈），混用前务必核对内核版本与已有补丁。v21 的 997-A 与 986-03 已各自独立成 `.patch`，合并 diff 仍保留供对照。
- **自建页面 / 主题 / 扩展包**：`root/` 是 overlay 结构（对应路由器 `/`），安装见各目录 `README.md`。
- **记录**：`04-迭代与维修记录/` 为 v12–v22 的发布说明与实测/复测结果（v22 含首版与重打版两套原始记录；v23 为 PSE 守卫 v2.3 修复记录），仅供核对与回溯。
- **历史固件**：itb 本体从 Release `assets-20261221` 下载，放入 `08-…/` 或 `09-…/` 后用目录内 `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt` 校验。**v8-BAD 是坏版勿刷**；v2/v3 未单独发布，v4/v7a 与 v1 终版文件已丢失。

## 说明

- 采集基线：v23 `20261223-ff201ff2`（2026-12-23 03:54 空白刷入并重建配置）；上一基线 v22 重打版 `20261221-ff201ff1`（2026-12-21 23:03 刷入）、v21 `20261221-ff201fe9`，文本与现机/构建产物一致；`02-自建页面` 与 `03-主题/qwrt` 为自建内容，`03-主题/pwrt2010g`、`03-主题/maofan` 为第三方主题（版权归原作者，此处仅作自用固件配套备份/分享，侵删）。
- **不含个人设置**：不收录任何 `etc/config/*`（ledfx / ponled / naoki66 / maofan / luci 主题键 / pon / network / firewall / mwan3 / dhcp 等）、`/etc/airoha-oc.conf`、`/etc/crontabs/root` 等本机配置；装好后由页面保存或 init 首次启动生成默认项。
- 固件镜像：`08-` 收录 v1–v12 现存归档 itb，`09-` 收录 v13 最终版与 pwrt2010gv1；`20261218-ff201fe1` 起（含 ff201fe2–ff201ff2）的 itb 在固件仓库 [xg2010g Releases](https://github.com/pwrt2010g/xg2010g/releases)。不含密钥/宽带账号；PPE 说明书中完整 PON LOID 已打码；测试记录中的公网 IPv4/IPv6、MAC 已统一替换为文档保留地址（198.51.100.x / fd00:… / 00:00:5e:00:53:xx）。
- 补丁与脚本按原样提供，刷机/改系统有风险，后果自负。
