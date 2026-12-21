<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 02-自建页面

自建 LuCI 页面与后端（v21 `20261221-ff201fe9` 现机采集；v22 内核/页面未变）。**零二进制治理**：自建 `.lmo` 3 个已移出 git，由 Release `assets-20261221` 归档提供（解压到仓库根即还原到 `root/` 原路径）。`root/` 为 overlay 目录结构，可直接对应路由器根目录 `/`。
**不含任何个人设置**：`etc/config/*`（ledfx / ponled / airoha-oc.conf 等本机配置）一律未收录，装好后在页面保存一次即生成默认项。

## 页面组与文件对照

| 页面组 | 前端（`www/luci-static/resources/view/…`） | 后端（`usr/libexec/rpcd/…`） | 菜单（`usr/share/luci/menu.d/…`） | 权限（`usr/share/rpcd/acl.d/…`） |
|---|---|---|---|---|
| CPU 超频自启（ocboot） | `airoha_npu/ocboot.js` | `luci.airoha_npu` | `luci-app-airoha-ocboot.json` | `luci-app-airoha-npu.json` |
| SoC Status（中文菜单「芯片状态」）与 NPU 八核心 | `airoha_npu/status.js`、`airoha_npu/cores.js` | `luci.airoha_npu` | `luci-app-airoha-npu.json`、`luci-app-npu-cores.json` | `luci-app-airoha-npu.json` |
| LED 灯效（ledfx） | `ledfx/effect.js` | `luci.ledfx` | `luci-app-ledfx.json` | `luci-app-ledfx.json` |
| PON 指示灯（ponled） | `ponled/mode.js` | `luci.ponled` | `luci-app-ponled.json` | `luci-app-ponled.json` |
| PHY 复位（phyreset） | `phyreset/reset.js` | `luci.phyreset` | `luci-app-phyreset.json` | `luci-app-phyreset.json` |
| 状态页扩展（PON / mwan3 卡片） | `status/include/35_pon.js`、`status/include/90_mwan3.js` | — | — | — |

中文翻译：`usr/lib/lua/luci/i18n/luci-app-airoha-npu.zh-cn.lmo`（自建 lmo，1652 B `db624aced7c3cce85e10bfeea8cac67f`；菜单 `SoC Status` 在中文界面显示为 **「芯片状态」** 就靠它，缺了会显示英文或串不齐）。

说明：LuCI 页面靠「前端 + menu.d + acl.d + rpcd 后端」四件套工作，缺一即死页；`ocboot`/`status`/`cores` 三个页面共用 `luci.airoha_npu` 一个 rpcd 后端。`Maofan 概览` 与 maofan 主题一起放在 `03-主题/maofan/`（非自建，第三方）。

## 附：自建守护 / 初始化脚本（同一套自建组件，非页面）

| 文件 | 作用 |
|---|---|
| `etc/init.d/airoha-overclock` + `usr/bin/airoha-oc-guard.sh` + `etc/init.d/qacore-fix` | 超频自启（读 `/etc/airoha-oc.conf`，默认 1200/performance；`ocboot` 页面控制）与降频/保护逻辑 |
| `etc/init.d/ledfx` + `usr/bin/ledfxd.lua` | LED 灯效守护（44 项灯效，仅控 4 路主状态灯；`ledfx` 页面控制） |
| `etc/init.d/ponled` + `usr/bin/ponledd.lua` | PON 灯模式守护（`ponled` 页面控制） |
| `etc/init.d/ppe-bind-rate` | S11 开机把 `ppe_bind_rate` 模块参数=2、debugfs `bind_rate`=`2 2`（防懒加载 `ppe_hw_init` 时被重置回 30/30） |
| `etc/init.d/pse-buffer-guard` + `usr/bin/pse-buffer-guard.sh` | S99/K10：每 5s 读 `0x1fb50104`（PSE 共享缓冲），≥90% 连续 3 次（约 15s）→ `sync; reboot`；日志 `/tmp/pse-buffer-guard.log`；≥75% 记日志不动作。保留项，勿拆 |

## 安装（overlay 方式，先备份）

```sh
# 在路由器上（root/ 为解压出来的 overlay 根）
cp -a root/. /
chmod 755 usr/libexec/rpcd/luci.* usr/bin/ledfxd.lua usr/bin/ponledd.lua usr/bin/airoha-oc-guard.sh \
          usr/bin/pse-buffer-guard.sh etc/init.d/airoha-overclock etc/init.d/ledfx etc/init.d/ponled \
          etc/init.d/qacore-fix etc/init.d/ppe-bind-rate etc/init.d/pse-buffer-guard
chmod 644 usr/share/luci/menu.d/*.json usr/share/rpcd/acl.d/*.json \
          www/luci-static/resources/view/airoha_npu/*.js www/luci-static/resources/view/ledfx/*.js \
          www/luci-static/resources/view/ponled/*.js www/luci-static/resources/view/phyreset/*.js \
          www/luci-static/resources/view/status/include/*.js usr/lib/lua/luci/i18n/luci-app-airoha-npu.zh-cn.lmo
# 按需启用守护
/etc/init.d/airoha-overclock enable
/etc/init.d/ledfx enable
/etc/init.d/ponled enable
/etc/init.d/ppe-bind-rate enable
/etc/init.d/pse-buffer-guard enable
# 生效
/etc/init.d/rpcd restart
rm -f /tmp/luci-indexcache* ; rm -rf /tmp/luci-modulecache/ ; /etc/init.d/uhttpd restart
```

- 配置：`ledfx`、`ponled`、`airoha-overclock` 的 uci 配置（`/etc/config/ledfx`、`/etc/config/ponled`、`/etc/airoha-oc.conf`）**不在本包**（个人设置）；由 init 首次启动生成 / 在 LuCI 页面保存后生成，按板卡与喜好自行调整。
- 依赖：`airoha_npu` 内核模块/固件与 debugfs（NPU 页面、SoC Status）；板上 4 路状态 LED（ledfx）；PON 口与 `pon0`（ponled）；`mwan3`（`90_mwan3.js` 状态卡）。不满足时页面会报错或无数据，属预期。
- 与固件版本绑定较紧的后端脚本（`luci.airoha_npu`、`luci.ledfx` 等）建议按现机同版本使用；跨版本先备份原文件。
- `etc/config` 未收录（个人设置）。`/etc/crontabs/root`（含 `pon-link-watchdog` 等个人定时任务）同样不在本包。
