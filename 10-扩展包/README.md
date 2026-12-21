# 扩展包（iStore / 自建在线升级 OTA / maofan 包 / IPTV）

> 全部从 **PPE 全套的 v21 固件 itb** 内 rootfs 提取：`QWRT20261217ppe全套/01-固件/pwrt2010g-XG2010G-20261221-ff201fe9-airoha-an7581-gemtek_xg2010g-ubi-squashfs-sysupgrade.itb`（md5 `539d9cb4…`，hsqs 偏移 5,713,920，rootfs 43,823,104B）。
> **不含任何 `etc/config/*` 个人设置**，不含密钥、LOID、公网 IP/MAC；`root/` 为 overlay 结构，对应路由器 `/`。
>
> **零二进制治理**：本目录内的图标/字体/`.lmo` 等二进制已移出 git，由 Release `assets-20261221` 的 `extras-binary-assets-20261221.tar.gz` 提供（解压到仓库根即还原原路径）。

| 子目录 | 来源包（v21 rootfs 实装） | 文件 | 已剔除的 etc/config | 说明 |
|---|---|---:|---|---|
| `iStore/root/` | `luci-app-store 0.2.1-r1`、`luci-lib-taskd 1.0.26`、`luci-lib-xterm 4.18.0`、`taskd 1.0.3-r2` | 34 | `etc/config/istore` | 含 `/bin/is-opkg`、`/etc/apk/keys/istore.pem`、`/etc/apk/repositories.d/compat.list`、iStore 前端/后端、tasks/taskd。默认配置：`super_arch 'aarch64'`、`hide_docker '1'`（首次由页面/手动写入）。iStore 备份/终端还依赖 apk 包 `mount-utils script-utils coreutils-stty tar xz-utils bzip2` 等（未重复收录通用库/二进制） |
| `naoki66-OTA/root/` | `luci-app-naoki66-ota 1.0.0-r6`、`naoki66-proxy-preserve 2` | 18（+1 样例） | `etc/config/naoki66-ota`、`etc/config/naoki66-proxy-preserve` | 自建在线升级（检查 `pwrt2010g/xg2010g` Releases、下载/校验/重启倒计时、代理保留）。`naoki66-ota.config.example` 是默认配置样例（`repo 'pwrt2010g/xg2010g'`，去掉 etc/config 前缀），需要时复制为 `/etc/config/naoki66-ota`；`etc/naoki66-ota-config-epoch`（值 3）已含 |
| `maofan/root/` | maofan 1.3.1 整套（非 apk 包，overlay 安装） | 39 文件 + 2 软链 | `etc/config/maofan` | 主题/仪表盘 + `maofan-run/stun/upgrade.sh`、`rpcd/maofan`、`/usr/share/maofan`、ucode 模板、`etc/uci-defaults/30-luci-theme-maofan`、`etc/init.d/maofan-collector` 及 rc.d 链接；默认含第三方 `stun_host 'stun6.gou.fan'`、`collector '1'`（maofan 上游默认，非本机配置） |
| `IPTV/root/` | `luci-app-naoki66-iptvserver 0.2.0-r1`、`luci-i18n-naoki66-iptvserver-zh-cn`、`rtp2httpd 3.17.2-r1`、`luci-app-onu`（含 IPTV 拓扑脚本与页面） | 39 | `etc/config/rtp2httpd`、`etc/config/onu-internet`、`etc/config/onu-iptv`、`etc/config/onu-voice` | IPTV 服务页 + rtp2httpd 二进制/init + `iptv-apply/status/trunk-multicast`、`etc/init.d/iptv`、iface hotplug、ONU 页面（internet/iptv/voice/identity 等）。默认 `onu-iptv enabled '0'`、`rtp2httpd enabled '0'`，由页面保存生成/修改 |

## 使用

```sh
# 例：安装 OTA（路由器上）
cp -a naoki66-OTA/root/. /
[ -f /etc/config/naoki66-ota ] || cp naoki66-OTA/naoki66-ota.config.example /etc/config/naoki66-ota
/etc/init.d/rpcd restart
```

- 文件权限/软链按 rootfs 原样保留（可执行脚本 755、配置 644）；刷机后 overlay 会保留，重新刷 rootfs 时需重拷。
- 从 rootfs 原包提取时只删除了 `etc/config/*` 下的运行配置；其余脚本内的默认值（如 OTA 仓库、maofan 外联域名）为上游默认，不是本机个人设置。
- 本目录同 `03-主题/maofan/root/` 有重叠（03 是较前一轮提取）；以本目录更全（多 `etc/uci-defaults/30-luci-theme-maofan`）。校验以仓库根 `MD5SUMS.txt` 为准。
