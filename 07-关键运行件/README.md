<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 07-关键运行件（v21 `20261221-ff201fe9`）

现役关键运行件（编译产物/固件/脚本），用于核对哈希或替换同版文件。**不含个人设置**。
`MD5-关键运行件.txt` 为原清单；下表与之对应：

| 文件（仓库内） | 大小 | md5 | 现机路径 | 说明 |
|---|---:|---|---|---|
| `nf_flow_table.ko` | 58,952 B | `932256a6ce815d78b14941f461cbd18a` | `/lib/modules/6.18.60/` | v21 重编（997-A 桥接守卫），v20 `253d1164…` |
| `nf_flow_table_inet.ko` | 6,744 B | `c1ce5ba8419d653889e13f6040c43ab3` | `/lib/modules/6.18.60/` | v20 重编后未变 |
| `nft_flow_offload.ko` | 8,728 B | `a271ba8f65c4f1ad0508ac20d0f38387` | `/lib/modules/6.18.60/` | v18 起未变 |
| `macvlan.ko` | 33,368 B | `164fa58e0c4c7d5167abb39d9d2b14c0` | `/lib/modules/6.18.60/` | 未变 |
| `air_en8811h.ko` | 21,576 B | `3f8f47de6b66d94f5ed4d36fe51c6345` | `/lib/modules/6.18.60/` | v14 终版（lan3 EN8811H LED 默认规则） |
| `fw4.uc` | 93,305 B | `a6e0f4137f7fdd1a3dba324325c7ae87` | `/usr/share/ucode/fw4.uc` | 未变 |
| `en7581_npu_rv32.bin` | 120,272 B | `3570aec2adad5ef5ab647316b0863bc8` | `/lib/firmware/airoha/en7581_npu_rv32.bin` | NPU fw 1456.62，未变 |

- v21 内核 Image（不在此目录，见 Release 说明）：14,088,200 B `d6ee7325f087baea8c2c87eaa7177517`（`#10 SMP Sun Dec 20 20:12:00 UTC 2026`）。
- 校验：`cd 07-关键运行件 && for f in *.ko fw4.uc *.bin; do md5sum "$f"; done` 对照上表 / `MD5-关键运行件.txt`。
- 说明：`nf_flow_table.ko` 的 v21 版本含 997-A（桥接 TTL）改动，需与内核 Image（#10）配套；与 v20 (#9) 内核混用不匹配。
- **零二进制（2026-12-21 治理）**：5 个 `.ko` 与 `en7581_npu_rv32.bin` 已移出 git，改由 Release `assets-20261221` 的 `extras-binary-assets-20261221.tar.gz` 提供（`tar xzf … -C .` 还原到本目录，SHA-256 在仓库根 `ASSETS-SHA256SUMS.txt`）。本目录仅保留文本：`fw4.uc`（93,305 B `a6e0f413…`）与本说明/哈希表；下载后逐文件 md5 对照上表。
