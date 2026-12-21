<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# v18–v20 新增内核补丁（20 件 · 上游原件 + 本地适配实际落地 diff）

> 对应固件版本：v18 `20261220-ff201fe6`、v19 `20261220-ff201fe7`、v20 `20261221-ff201fe8`（现机 v21 `20261221-ff201fe9` 全部沿用；v21 新增的 997-A、986-03 在 `../09-v21新增-997A-986-03/`）。
> 本目录解决 `01-补丁/` 归档里 v18–v20 只有 Release 说明文字、没有 patch 原件的缺口。

## 目录

| 路径 | 内容 |
|---|---|
| `上游原件/` | 20 个上游 patch **原样下载、未改一行**（文件名即上游原名） |
| `本地适配实际落地diff/` | 本机 v21 树上实际落地代码的 unified diff（由构建时的文件历史快照整理），用于说明「上游原件 ≠ 本机最终代码」的那几件 |

## 20 件清单与落地方式

### v18 新增（5 件）

| 补丁 | 上游来源 | 作用 | 本机落地 |
|---|---|---|---|
| `971-airoha-ppe-directional-dscp.patch` | crysister / host-patches | `nft_flow_offload.c`：按方向保留 DSCP（+6/−1） | **原件直打** |
| `9999-27-netfilter-release-route-on-unassured-flow.patch` | orangeyoo / patches-6.18 | `nft_flow_offload.c`：unassured flow 错误路径释放 route（+1/−1） | **原件直打** |
| `330-net-airoha-use-device_set_node-helper-to-setup-GDM-node.patch` | orangeyoo / patches-6.18 | `airoha_eth.c`：用 `device_set_node()` 建 GDM 节点（+1/−1） | **原件直打** |
| `986-02-net-airoha-reset-cached-state-before-rebinding-flow.patch` | crysister / host-patches | 重绑前重置缓存状态（BIND_STATE） | **本地移植**（上游 644B，本机改写到 v18 的查找循环 +3 行） |
| `9999-31-net-airoha-guard-observed-stale-l4-slot.patch` | orangeyoo / patches-6.18 | 移除表项时校验已观测 L4 槽位，过期槽不误清（+11） | **本地移植**（本机写入 `airoha_ppe_foe_remove_entry()`） |

### v19 新增（8 件）

| 补丁 | 上游来源 | 作用 | 本机落地 |
|---|---|---|---|
| `982-01-net-airoha-initialize-lan-sram-congestion.patch` | crysister / host-patches | QDMA0 LAN SRAM 拥塞阈值初始化（`CNGST_CFG`/阈值寄存器） | **原件直打** |
| `982-02-net-airoha-initialize-wan-sram-congestion.patch` | crysister / host-patches | QDMA1 WAN SRAM 拥塞阈值初始化 | **原件直打** |
| `983-net-airoha-wire-rxcsum-feature-in-set-features.patch` | crysister / host-patches | `set_features()` 真正接通 `NETIF_F_RXCSUM` 开关 | **原件直打** |
| `977-net-dsa-mt7530-pre-deassert-phy-reset-gpios-before-mdio-scan.patch` | crysister / host-patches | MT7530 MDIO 扫描前先释放 PHY reset GPIO | **原件直打** |
| `992-net-airoha-fix-BQL-underflow-in-shared-QDMA-TX-ring.patch` | crysister / host-patches | 共享 QDMA TX 环：清 IRQ 槽前确认 TX 描述符完成（BQL underflow） | **原件直打** |
| `993-net-airoha-fix-l2b-tcp-reordering.patch` | crysister / host-patches | BRIDGE 表项不置 BIND_TTL；绑定瞬间先 flush/deliver 再提交 BIND | **本地简化实现**：只取两点——`airoha_ppe.c` 的 BRIDGE 不置 TTL、`airoha_eth.c` 的 rx 绑定路径改 `skb_clone` + `napi_gro_flush` + `netif_receive_skb`；未采用上游对 ingress 函数族的整体重构 |
| `9999-28-net-airoha-bounded-ppe-debugfs.patch` | orangeyoo / patches-6.18 | `ppe/entries` 改单条 `seq_file` + `get_entry_copy()`，不再一次锁住扫 32K 槽 | **本地合并**：`get_entry_copy()` + 单条 seq_file，保留 v18 的 7581 L2B/SMAC 打印；`airoha_eth.h` 换原型、`airoha_ppe_debugfs.c` 增 `sched/signal.h` 与 start/next/stop |
| `979-net-airoha-fix-native-l2b-entry-layout.patch` | crysister / host-patches | AN7581 native L2B 表项布局 + 7581 BRIDGE 统计守卫 | **仅取守卫片段**：`airoha_ppe_foe_entry_get_stats()` 遇 7581 BRIDGE 直接 return；未取上游 `struct airoha_foe_l2b` 布局重排与 debugfs 改造 |

### v20 新增（7 件）

| 补丁 | 上游来源 | 作用 | 本机落地 |
|---|---|---|---|
| `997-net-netfilter-flowtable-bridge-do-not-decrement-ttl.patch` | crysister / host-patches | flowtable bridge 流不减 TTL/hop_limit | **原件直打**（实测基于 `type->family != NFPROTO_BRIDGE` 的守卫对 inet flowtable 恒真、不生效；v21 的 997-A 才是实际修复，见 `../09-v21新增-997A-986-03/`） |
| `9999-33-netfilter-flowtable-fix-route-iif-for-nat-flows.patch` | orangeyoo / patches-6.18 | `nf_flow_table_path.c`：修正 route iif 破坏 NAT flow offload | **原件直打** |
| `984-net-airoha-reuse-skb-dev-on-scattered-rx-fragments.patch` | crysister / host-patches | 散列 RX frag 复用 `skb->dev` | **原件直打** |
| `920-hwrng-airoha-fix-init-sequence-default-to-DRBG.patch` | orangeyoo / patches-6.18 | `airoha-trng.c`：修正初始化顺序、默认 DRBG、允许 RAW | **原件直打** |
| `985-net-airoha-ppe-sync-mtu-and-updmem-across-all-ppes.patch` | crysister / host-patches | PPE MTU / UPDMEM 同步到所有 PPE | **部分落地**：`set_mtu()` 去 `ppe_id`、`set_xmit_frame_size()` 遍历 `num_ppe` 写 `REG_PPE_MTU(i,index)`；未取 `init_upd_mem()` 循环 hunk，也未改 `len += VLAN_ETH_HLEN + 16` |
| `980-net-airoha-fix-wan-ipv6-pppoe-flow-offload.patch` | crysister / host-patches | WAN IPv6 PPPoE 流卸载修复（WAN_MTU1 / PPPOE_ID / 非 BRIDGE 不建 L2 流 / ≥3T 跳过统计） | **部分落地 + 本地合并**：`airoha_eth.c` 同步写 `WAN_MTU1`（沿用现有 `VLAN_ETH_HLEN + len`，不加 16）；`airoha_ppe.c` 三处：IPv6 subflow 保留 `AIROHA_FOE_MAC_PPPOE_ID`、非 BRIDGE 不进 L2 流建立、`get_stats()` 对 `>= PPE_PKT_TYPE_IPV6_ROUTE_3T` 直接 return；未取 `flow_stats_update()` hunk（v15 起流统计改道已禁） |
| `9999-23-net-airoha-reject-local-and-tagged-auto-bridge-bind.patch` | orangeyoo / patches-6.18 | 拒绝 local FDB 与无 metadata 的自动 bridge 绑定 | **裁剪**：只取 `br_device.c` 拒 `BR_FDB_LOCAL` + `airoha_ppe.c` 的 `egress == skb->dev` 守卫；**不取** upstream 的 VLAN metadata 提前返回（`skb_vlan_tag_present || eth_type_vlan || is_vlan_dev` 一段，会误杀 VLAN subflow） |

## 上游来源（取回时间 2026-12-21 18:25 GMT+8）

| 仓库 | 分支 | 取回时 HEAD | 路径 | 件数 |
|---|---|---|---|---:|
| `crysister/airoha-758x-packages` | `main` | `f7242270df87`（2026-12-20T18:36Z） | `host-patches/immortalwrt-6.18/` | 13 |
| `orangeyoo/XG2010G-AN7581-OpenWrt-iStoreOS-10G-PON` | `source-1.0` | `d6fb15177026`（2026-12-21T03:57Z） | `target/linux/airoha/patches-6.18/` | 7 |

- 上游原件与构建时 `cand/` 使用版本逐行核对一致（可作 `patch -p1` 基线/溯源；树不同时其中 8 件需按 `本地适配实际落地diff/` 与 `本地适配说明.md` 重做适配）。
- 与 v21 的关系：v21 的 997-A（桥接流真正不减 TTL）与 986-03（QDMA0 WRED）已在 `09-v21新增-997A-986-03/`，不在本目录重复。
- 现机实测与回归：见 `04-迭代与维修记录/` 的 v18–v21 Release 说明 / 复测记录，以及 `06-PPE天花板/`。

## 校验

文件 md5 见上级 `01-补丁/MD5SUMS.txt` 与仓库根 `MD5SUMS.txt`（均带 `10-v18-v20新增补丁/...` 相对路径）。
