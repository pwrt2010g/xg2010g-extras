<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# PPE 全套补丁说明 · QWRT XG2010G 20261221-ff201fe9（v21，新增 997-A 与 986-03）

> **v21（20261221-ff201fe9）说明**：相对 v20（20261221-ff201fe8）新增 2 组内核补丁，全部放在 `09-v21新增-997A-986-03/`（v20 及更早补丁原样沿用）：
> - `v21-vs-v20-kernel.diff`：v21 相对 v20 源码的 unified diff（4 文件 9 hunk，+56/−7 行，对并 v20 树 `patch -p1` 干净通过）：`net/netfilter/nf_flow_table_ip.c`（IPv4/IPv6 守卫加 `!tuplehash->tuple.bridge_path`）、`drivers/net/ethernet/airoha/airoha_ppe.c`（新增 `airoha_ppe_flow_is_bridged()`，桥接流清 `AIROHA_FOE_IB1_BIND_TTL` bit24）、`drivers/net/ethernet/airoha/airoha_eth.c` 与 `airoha_regs.h`（986-03 QDMA0 LAN WRED：`CNGST_CFG` bit28、`WRED_NORM/DEI_CFG=0x00C398A4`、`WRED_NORM/DEI_PROB=0x260D0502`）。
> - `986-03-net-airoha-enable-an7581-qdma0-sram-wred.patch`：986-03 原始补丁。
> - `design-style.js-v21-vs-v20.diff`：主题 `www/luci-static/design/js/style.js` 两处改动（去「常用/管理」分组小字 + `removeMenuItems()` 隐藏侧栏「控制面板」Dashboard 菜单项）。
> - `v21-构建与实测要点.txt`：编译命令、产物哈希、寄存器与 TTL 实测要点。
> 效果：桥接流 TTL/hop_limit 64→64（路由流仍 64→63）；QDMA0 LAN SRAM 拥塞 WRED 生效（WAN 不变）；PPE 绑定/天花板与 v20 同级（三拨 BND 三线、2 层 VLAN、2 层 VLAN+macvlan、drops 0、bind_rate 2/2）。

> **v18–v20 新增 20 件补丁（2026-12-21 补齐归档）**：此前只散见于 Release 说明文字，现已在 `10-v18-v20新增补丁/` 补齐上游原件（20 件，取回自 `crysister/airoha-758x-packages` 13 件 + `orangeyoo/XG2010G-AN7581-OpenWrt-iStoreOS-10G-PON` 7 件）与本机实际落地 diff / 适配说明（其中 8 件为本地移植、合并或裁剪：`986-02`、`9999-31`、`993`、`9999-28`、`979`、`985`、`980`、`9999-23`）。详见该目录 `README.md` 与 `本地适配说明.md`；v20 的 997 实测对 inet flowtable 不生效，实际修复是 v21 的 997-A（见 `09-v21新增-997A-986-03/`）。

---

# PPE 全套补丁说明 · QWRT XG2010G 20261220-ff201fe4（v16，内核/补丁 = v15，未新增补丁）

> **v16（20261220-ff201fe4）说明**：本版严格基于 v15（20261218-ff201fe3），**未新增或修改任何内核补丁**；内核 `Image-v15.bin` / `kernel-v15.gz` 逐字节沿用 v15（`airoha_ppe_foe_flow_stats_update()` 禁流统计改道修复见下方 `08-v15新增-禁流统计改道/`）。v16 仅更新 rootfs 的 NPU 状态页 `status.js`（`de4ae996…`，29,418B，新增「硬件加速连接占比」行，原「硬件加速包数占比」行保留）与 4 个版本标识文件（fe4），其余全部不变。下方原 v15 说明原文保留作为补丁基线。
>
> 保留项与复发警告（v15 起，勿拆）：`pse-buffer-guard.sh` 不拆作兜底；bit22 清位（`PSE_FC_CFG=0x00A102EB`）保留作安全约束；勿换回旧内核/勿重开流统计改道。

---

# PPE 全套补丁说明 · QWRT XG2010G 20261218-ff201fe3（v15，沿用 v12/v14 补丁 + v15 新增 diff）

本目录含 v10/v11/v12/v14 各时期 PPE 补丁原件，以及 v15（20261218-ff201fe3）新增的禁流统计改道 diff（见下 `08-v15新增-禁流统计改道/`）；v15 另新增 NPU 八核心页面（随 rootfs，不在补丁目录）。

## 07-v14新增-2vlan-macvlan/
| 文件 | 说明 |
|---|---|
| `v14-vs-v13-kernel.diff` | v14 相对 v13 源码的 unified diff（4 文件 364 行 9 hunk，`patch -p1` 可用）：`include/net/netfilter/nf_flow_table.h`（`NF_FLOW_TABLE_ENCAP_MAX` 2→3、`flow_offload_tuple` 位域拆两字节：`encap_num:3`/`in_vlan_ingress:3`、`nf_flow_route.in` 扩 3 bit）；`net/netfilter/nf_flow_table_ip.c`（新增 `nf_flow_skb_parse_encap()` 解析最多 3 层封装（硬件 VLAN tag / 802.1Q / 802.1AD / PPPoE sid+PPP IP/IPv6），tuple/protocol/pop 循环化）；`net/netfilter/nf_flow_table_inet.c`（ingress hook 循环剥最多 3 层 VLAN/PPPoE）；`drivers/net/ethernet/airoha/airoha_ppe.c`（`airoha_ppe_foe_prepare_bridge_subflow()` PON VLAN 子流支持 1–2 层 VLAN + 中间 `DEV_PATH_VLAN`/macvlan 混叠、末端 PON GDM；`ctx.vlan` 逆序写入 `hdr[0]` 外层/`hdr[1]` 内层、IB1 `VLAN_LAYER=2`、VPM 外层 TPID、PON GEM 查外层 tag）。 |
| `v14-编译与打包记录.txt` | 编译/打包/模块/内核/rootfs/itb 的 MD5、大小、depends、校验与踩坑记录。 |
| `en8811h-led-default.diff` | v14 最终版（16:36）新增：`drivers/net/phy/air_en8811h.c` 默认 LED 规则改动（LED0=绿 LINK 常亮 / LED1=黄 LINK+RX+TX 常亮+收发闪 / LED2 同 LED1；lan3 灯效与 lan4 对齐），`patch -p1` 可用。 |

- 验证：`patch -p1 --dry-run` 对 v13 源码（4 个文件）干净通过（rc=0）。
- 配套：路由/PPPoE 卸载沿用 `airoha_ppe_flow_offload_replace()` 最多 2×`VLAN_PUSH` + 1×`PPPoE_PUSH`（`hdr[0]` 为外层服务 tag）；重编后需同时替换 `nf_flow_table.ko` / `nf_flow_table_inet.ko` / `nft_flow_offload.ko`（tuple 布局变化），见 `05-关键运行件/`。
- 不改行为：❌ veth / 0x9100 / 本机发起 / 代理 / 隧道仍不加速；每流上限仍为 2 层 VLAN（外加 PPPoE 共 3 encap 槽）。

## 08-v15新增-禁流统计改道/
| 文件 | 说明 |
|---|---|
| `airoha_ppe.c` | v15 改后完整源码（85,462B，md5 `4c29b5fd2ed5ebcc35d1e5c1c83b0aa5`，内核 6.18.60 树 `drivers/net/ethernet/airoha/airoha_ppe.c`），即 diff 应用后的全文。 |
| `airoha_ppe.c.pre-v15` | v14（ff201fe2）基线原件（85,008B，md5 `52a05f026568445f541ddc356e7bdfab`，v15 编译前备份）；与 `airoha_ppe.c` 对比即 `v15-vs-v14-kernel.diff`。 |
| `v15-vs-v14-kernel.diff` | v15 相对 v14 源码的 unified diff（19 行 1 文件 1 hunk，`patch -p1` 可用）：`drivers/net/ethernet/airoha/airoha_ppe.c` 的 `airoha_ppe_foe_flow_stats_update()` 在 `if (!npu->stats) return;` 之后直接 `return;`，不再把任何已 PPE 硬件卸载的流改道 PSE 端口 6（CDM3 / NPU）更新每流统计。原因：NPU fw 1456.62 core5 在突发流量下卡在 `0x8400b0fa–0x8400b114` 等待循环，P6 OQ 灌满 PSE 共享池（12032+/12064 页）→ 所有加速流堵死 → `pse-buffer-guard.sh` 重启；清 bit22（9999-49）不足。效果：PPE 硬件转发保留（flow_offloading=1/1、conntrack 仍 `[HW_OFFLOAD]`），只失去可选的每流 NPU 计数；未改 NBQ 换核，未退软件加速。 |
| `v15-编译与打包记录.txt` | v15 内核重编（#6 SMP Dec 18 11:30:48 UTC 2026）、rootfs 更新四件套/版本文件、zopfli 压缩、FIT 打包、fwtool 用法踩坑、刷机复测与压测结果。 |

- 验证：`patch -p1 --dry-run` 对 v14 源码干净通过（rc=0）；编译产物 Image 14,088,200B md5 `a271971c…`；刷机后自检 PASS=59 FAIL=0。
- 配套说明：v15 新增页面文件 `usr/share/luci/menu.d/luci-app-npu-cores.json`（209B `9f15de8e…`）、`www/luci-static/resources/view/airoha_npu/cores.js`（18,871B `5f06776d…`）、`usr/libexec/rpcd/luci.airoha_npu`（56,886B `a15f140a…`）、acl（500B `4b07ae61…`）。

## 06-v12新增-bit22修复/
| 文件 | 说明 |
|---|---|
| `9999-49-net-airoha-ppe-clear-pse-port6-share-dis.patch` | v12 新增补丁（OpenWrt 命名，可直接放进 `target/linux/airoha/patches-6.18/`）。含两个文件改动：`airoha_regs.h` 新增 `PSE_FC_CFG 0x0098` / `PSE_PORT6_SHARE_DIS BIT(22)`；`airoha_ppe.c` 的 `airoha_ppe_hw_init()` 在 `sram_num_stats_entries > 0` 时执行 `airoha_fe_clear(eth, PSE_FC_CFG, PSE_PORT6_SHARE_DIS)`。 |
| `v12-vs-v10-kernel.diff` | 与上面同一份 diff 的副本（便于对照/审阅）。 |

- 已验证：`patch -p1 --dry-run` 对 v10/v11 内核源码干净通过，打补丁后 `airoha_ppe.c` md5 `cf1fd56d9f4fe70e4314f8fb3af48701`、`airoha_regs.h` md5 `899b1f0de62eecbbcb1aff46dbe7178e`，与 v12 实际编译树一致。
- 作用：flow stats 可用（`CONFIG_NET_AIROHA_FLOW_STATS=y`）时，PSE 端口 6（CDM3，NPU 流统计回写）纳入共享缓冲流控；不再在 NPU 不排空时把 12064 页共享池占满导致断网/重启。
- 上游对齐：对应 2026-10 上游补丁 `[PATCH net v3] net: airoha: keep PPE offload when NPU refuses flow stats` 中“flow stats 可用时清 bit22”的逻辑。
- 保留：v15 内核重编仍含此修复（首条 offload 后 `PSE_FC_CFG=0x00A102EB`）。注意：12-18 18:18 实锤清 bit22 不足以防重启，v15 另加 08 禁流改道。

## 其余目录（均为 v12/v13 已包含的既有补丁原件）
| 目录 | 文件数 | 内容 |
|---|---:|---|
| `01-官方1203全量218/` | 218 | 官方 1203 源码 `target/linux/airoha/patches-6.18` 全量原版补丁（含全部 PPE / flow offload / NPU / GDM / ethtool 补丁） |
| `02-20261215上游补丁10件/` | 10 | 2026-12-15 上游新增/更新的 10 件：`612.patch`(mac80211 AP VLAN/链路变化失效 station path)、`939.patch`(NPU 校验 MT7996 tx-bufid 预留大小)、`990-02`(station path 变化清流)、`9998`(bridge path 变化 netevent)、`9999-14`(容忍不支持的 flow stats，新版)、`9999-40`(导出硬件 GDM ethtool 统计)、`9999-41`(动态 IPv6 SMAC 多 PPE 同步)、`9999-44`(NPU mailbox 串行化/超时隔离)、`9999-45`(USXGMII 重协商后 relink，lan2 修复)、`9999-46`(路径变化时 retire PPE 槽位) |
| `03-8021ad两件/` | 2 | `9999-47` flowtable 支持 802.1ad、`9999-48` 允许 802.1ad PON VLAN upper |
| `04-macvlan三件及上游原件/` | 6 | `9999-42` macvlan `ndo_fill_forward_path`、`9999-43` FE MAC 范围含 upper 设备、`002-firewall4` macvlan→lower 解析；另附上游 commit 原件 `c9df0b074eb4.patch` / `cd79867448d0.patch` / `fdb06762522a.patch` |
| `05-1029最初十个原件/` | 10 | 你 10-29 提供的十个 PPE 原始补丁（927 / 990-01 / 9990 / 9999-14 / 9993 / 9994 / 9995 / 9996 / 9999-11 / 9999-12）。其中 927、990-01、9990、9999-14 与官方版同字节；9993/9994/9995/9996/9999-11/9999-12 官方 1203 内是更新版（以 `01-…` 为准） |

## 补丁归属对照（对应 `04-截图/截图2-补丁归属与md5-20261217-202743.png`）
- 你的十个（10-29）：全含（取新版）。
- 66 原版 1203 自带：全含（`01-官方1203全量218`）。
- 2026-12-15 上游新增 8 项（+ 612/939 两个更新）：全含（`02-20261215上游补丁10件`）。
- 2010g 专用 5 项（9999-42/43/44/45、002 fw4、8021ad 两件）：全含（`03`、`04`）。
- 2026-12-17 v12 新增 1 项（9999-49 bit22）：`06`。
- 2026-12-18 v14 新增：2 层 VLAN + macvlan + PPPoE 支持 diff：`07-v14新增-2vlan-macvlan`。
- 2026-12-18 v14 最终版（16:36）新增：lan4 板级 LED 默认（`etc/board.d/01_leds`，随固件 rootfs）+ lan3 EN8811H LED 默认规则（`en8811h-led-default.diff`，重编 `air_en8811h.ko` md5 `3f8f47de…`，随固件与 `05-关键运行件/`）。
- 2026-12-18 v15 新增：禁流统计改道 diff（`08-v15新增-禁流统计改道/v15-vs-v14-kernel.diff`，仅 `drivers/net/ethernet/airoha/airoha_ppe.c`），另新增 NPU 八核心融合页（rootfs 四件套）。

## ⚠️ 保留项与复发警告（v15 起保留，勿拆）
- **`pse-buffer-guard.sh` 保留不拆**：它是兜底保护，不是修复主体；今后若换回旧内核，或重新开启流统计改道（例如实验恢复 NPU 每流统计的固件），重启问题就可能复发，届时由它兜底（PSE 共享池使用率 ≥90% 连续 3 次 → `sync; reboot`）。
- **驱动清 bit22（`PSE_FC_CFG=0x00A102EB`，v12 的 9999-49）保留**：v15 起它只是安全约束，不是修复主体；若 P6 以后因别的原因来包，仍会受共享缓冲流控限制。
- **范围**：v15 结论只覆盖「流统计改道 PSE 端口 6 / CDM3 / NPU」这条已知重启根因，其它与 P6 无关的重启原因不在此保证内（目前未见异常：NPU mailbox 0/0、PPE drops 0、温度正常）。

## 文件校验
见上级目录 `MD5SUMS.txt`、本目录 `MD5SUMS.txt`（整包）与 `05-关键运行件/MD5-关键运行件.txt`。

## 2026-12-21 治理补充
- v21 的 997-A 已从合并的 `v21-vs-v20-kernel.diff` 中拆出为独立 `.patch`：`09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch`（只含 `net/netfilter/nf_flow_table_ip.c` 与 `drivers/net/ethernet/airoha/airoha_ppe.c` 两段，94 行，内容与实测落地 diff 逐字一致）；986-03 原本已有独立 `.patch`，合并 diff 仍保留供对照。
