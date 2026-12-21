<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# 03-主题

三套 LuCI 主题（v21 `20261221-ff201fe9` 现机采集），每套均以 `root/` 为 overlay 根（对应路由器 `/`）。
**零二进制治理**：字体/图标/图片（woff2/woff/ttf/otf/eot/ico/webp/gif/png）已移出 git，由 Release `assets-20261221` 的 `extras-binary-assets-20261221.tar.gz` 提供（`tar xzf … -C .` 还原到各自 `root/` 原路径）；因此本目录文件数为纯文本数：qwrt 11 / pwrt2010g 111 / maofan 38。
**不含任何个人设置**：`etc/config/naoki66`（仪表盘布局）、`etc/config/maofan`（个人配置）与 `/etc/config/luci` 主题键均未收录。

## 1. `qwrt/`（design，自建绿主题，49 文件）

| 路径 | 说明 |
|---|---|
| `www/luci-static/design/`（45 文件） | 主题静态资源（`css/style.css` 82077 B `3cd6932d60c9d08553558421e61614f9`、`css/compat-openwrt23.css` 9413 B `cda2d511a2250b08feaebb623c1330bb`、`js/style.js` 4446 B `2753590ed518aefc695f13de9705c812`、`js/compat.js`、`js/jquery.min.js`、字体/图标/图片、`manifest.json`、`favicon.ico`） |
| `www/luci-static/resources/menu-design.js` | 侧栏菜单脚本（6961 B `f9228c40bdc5cfb6229c602fe677d673`） |
| `usr/lib/lua/luci/view/themes/design/header.htm`、`footer.htm` | 主题页头/页脚模板（`85c32bec…` 5551 B / `08db4ee1…` 853 B） |
| `etc/init.d/luci-theme-design` | 首次开机把默认主题设为 `/luci-static/design`（只干预一次，写 `/etc/.theme_defaulted` 标记；之后换主题不再被改回） |

- v21 版 `js/style.js` 在 design 原主题上的两处改动：去掉侧栏「常用」「管理」分组小字（`GROUPS = {}`），并隐藏侧栏「控制面板」（Dashboard 别名菜单项，`removeMenuItems()`）。
- 主题注册（`/etc/config/luci`，本包不含）：`option qwrt '/luci-static/design'`；若保留设置刷入后同时出现 `Design` 旧键，执行 `uci -q delete luci.themes.Design; uci commit luci`。

## 2. `pwrt2010g/`（naoki66 / Carbon，第三方，121 文件）

来自 `luci-theme-naoki66 0.2.0-r1`（含 `luci-i18n-naoki66-zh-cn` 的 lmo），已剔除 `lib/apk/*` 包数据库清单、首次启动即被消费的 `etc/uci-defaults` 脚本，以及 **`etc/config/naoki66`（仪表盘布局，个人设置，不收录）**：

- `www/luci-static/naoki66/`：`carbon.css`、`carbon.js`、`brands.js`、`css/*`、`fonts/*`、`i18n/*`、`icon/*`、`img/*`、`favicon.ico`、`js-version`、`logo.svg`
- `www/luci-static/resources/naoki66/`（26）、`resources/menu-naoki66.js`、`resources/naoki66-netpath.js`、`resources/view/naoki66/{overview,firewall}.js`
- `usr/libexec/rpcd/{luci.naoki66,luci.vantage.ports,luci.vantage.traffic}`、`usr/share/rpcd/ucode/luci.vantage`
- `usr/share/ucode/luci/{naoki66-branding.uc,naoki66-palette.uc}`、`usr/share/ucode/luci/template/themes/naoki66/{header,footer}.ut`
- `usr/share/luci/menu.d/*`、`usr/share/rpcd/acl.d/luci-*naoki66*`、`usr/share/naoki66/{migrate-layout.sh,version}`

- 主题注册：`option pwrt2010g '/luci-static/naoki66'`。版权归 naoki66 / 原作者。

## 3. `maofan/`（第三方，38 文件 + 2 符号链接，共 40 项）

maofan 主题 + `Maofan 概览` 页 + 数据采集器（整套）：

- 静态：`www/luci-static/maofan/`（7）、`www/luci-static/resources/maofan/`（4）、`resources/menu-maofan.js`、`resources/view/maofan/overview.js`
- 模板与脚本：`usr/share/ucode/luci/template/themes/maofan/`（3）、`usr/share/maofan/*.uc`（15）、`usr/libexec/maofan-{run,stun,upgrade.sh}`、`usr/libexec/rpcd/maofan`
- LuCI：`usr/share/luci/menu.d/zzz-luci-app-maofan.json`、`usr/share/rpcd/acl.d/luci-app-maofan.json`
- 服务：`etc/init.d/maofan-collector`、`etc/rc.d/{S95,K10}maofan-collector`（链接）

- 主题注册：`option Maofan '/luci-static/maofan'`。
- `etc/config/maofan` **不在本包**（本机个人配置；其默认含 `stun_host 'stun6.gou.fan'`、`auto_nat '1'`、`collector '1'`、`update_check '1'`、`wallpaper_mode 'bing'` 等外联项，需要时由主题自身默认/首次保存生成，可在 uci 关闭，如 `maofan.main.auto_nat=0`、`update_check=0`、`collector=0`）。版权归 maofan / 原作者。

## 安装（overlay 方式，先备份）

```sh
# 选一套或多套，进入对应 root/ 目录后
cp -a root/. /
chmod 755 etc/init.d/* 
# 如为 maofan 启用采集器
/etc/init.d/maofan-collector enable
# 切换主题（uci）
uci set luci.main.mediaurlbase='/luci-static/design'   # 或 /luci-static/naoki66、/luci-static/maofan
uci commit luci
/etc/init.d/rpcd restart ; /etc/init.d/uhttpd restart
rm -f /tmp/luci-indexcache* ; rm -rf /tmp/luci-modulecache/
```

- 权限：静态文件 644、目录 755；脚本/rpcd 755；`usr/libexec/maofan-*` 755；`etc/init.d/*` 755。
- `03-主题` 除 `etc/init.d/luci-theme-design`（本次补入）与 `etc/init.d/maofan-collector` 外均为 v21 现机原文件（见根目录 `MD5SUMS.txt`）；`etc/config/*` 个人设置未收录。

## 本地微调（2026-12-21）

仅 `pwrt2010g`（naoki66/Carbon）与 `maofan` 两套主题的前端菜单渲染做了微调（见 `本地微调-20261221/`）：
- `pwrt2010g`：隐藏侧栏「控制面板」（`menu-naoki66.js` 过滤 `dashboard` 节点）；去掉分节小字「常用」「系统」「全部设置」（`carbon.js` 两处 `cb-nav-sect`）；`js-version` 改 `20261221menufix` 用于缓存刷新。
- `maofan`：隐藏顶栏/页签「控制面板」（`menu-maofan.js` 过滤 `dashboard`）；「Maofan 概览」保留。
- `qwrt`（design）未动（`style.js` 仍为 v21 版本 `2753590e…`）。本目录下 `pwrt2010g/`、`maofan/` 的 `root/` 副本已同步为改后文件；`THIRD-PARTY` 说明不变。
- 已并入 v22 重打 rootfs（`20261221-ff201ff1`，rootfs md5 `ddd7d491…` / itb md5 `33b7a39b…`）并保留设置刷入现机；后续 apk 升级对应主题包可能覆盖这 4 个文件，升后复查 md5。
