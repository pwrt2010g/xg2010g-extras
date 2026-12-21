<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 二进制附件（不在 git 中）

零二进制原则：git 只保留文本（补丁、源码、文档、清单）。镜像/模块/截图/字体/编译语言包全部放在本仓库 Releases：

- Release tag：`assets-20261221`（QWRT XG2010G 二进制附件归档 2026-12-21）
  <https://github.com/pwrt2010g/xg2010g-extras/releases/tag/assets-20261221>

## 资产清单（`ASSETS-SHA256SUMS.txt` 逐字节可校验）

| 资产 | 内容 | 还原位置 |
|---|---|---|
| 8 个 `QWRT.XG2010G*.itb` | v1–v12 历史固件（含 v8-BAD 坏版警示不动） | `08-历史固件-v1-v12/` |
| 2 个 `QWRT.XG2010G*v13 / *pwrt2010gv1.itb` | v13 最终版、pwrt2010gv1 | `09-过渡版固件-v13-pwrt2010gv1/` |
| `extras-binary-assets-20261221.tar.gz` | 64 个小二进制：39 png、6 lmo、5 ko、7 字体（woff2/woff/ttf/otf）、2 ico、1 webp、1 gif、1 eot、`en7581_npu_rv32.bin` | 解压到仓库根目录（`tar xzf … -C .`）即恢复原路径 |
| `ASSETS-SHA256SUMS.txt`（git 内） | 上述 11 个资产的 SHA-256 | 校验：`sha256sum -c ASSETS-SHA256SUMS.txt`（先下载资产到同一目录） |

小二进制对应目录：`03-主题/{qwrt,pwrt2010g,maofan}/root/…` 的字体/图标/图片，`02-自建页面/root/…` 与 `10-扩展包/…` 的 `.lmo`，`07-关键运行件/` 的 5 个 `.ko` 与 `en7581_npu_rv32.bin`，`11-截图/` 的 3 张 PNG（合计 39 PNG）。各目录 README 已注明。

`08/09` 的 `ASSETS-MD5SUMS.txt` / `ASSETS-SHA256SUMS.txt` 是历史固件的校验清单：下载对应 itb 到该目录后执行 `md5sum -c ASSETS-MD5SUMS.txt`。
`07-关键运行件/MD5-关键运行件.txt` 保留为可读哈希表（含大小/说明）；`scripts/check_cleanroom.sh` gate 1 会阻止任何二进制再次进入 git。

**资产名说明**：GitHub Releases 会把上传文件名里的中文「原版」规范为 `.`，因此 10 个 itb 资产名为 `QWRT.XG2010G…itb`；本仓库清单（`ASSETS-SHA256SUMS.txt`、`08/09` 的 `ASSETS-*SUMS.txt`）与 README 均按资产名书写，下载后直接 `sha256sum -c` / `md5sum -c` 即可。
