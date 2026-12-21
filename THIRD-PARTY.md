<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# Third-party components and licences

| Path | Origin | Licence / note |
|---|---|---|
| `01-补丁/01-官方1203全量218/` | QWRT 1203 upstream kernel patch stack | upstream GPL-2.0 / per-patch provenance; headers untouched |
| `01-补丁/02-上游更新-20261215/` … `07-…` | OpenWrt / linux-6.18 upstream backports | GPL-2.0; patch text byte-exact |
| `03-主题/pwrt2010g/` | naoki66 LuCI theme (Carbon) | third-party, original licence; no relicensing |
| `03-主题/maofan/` | Maofan LuCI theme / overview | third-party, original licence |
| `10-扩展包/iStore/` | iStore / luci-app-store (linkease) | GPL-2.0 / original package licence |
| `10-扩展包/maofan/` | Maofan packages | original licence |
| `10-扩展包/IPTV/` | iptvserver / rtp2httpd / luci-app-onu | original licences |
| `10-扩展包/naoki66-OTA/` | naoki66 OTA | original licence; local modifications marked in README |
| `02-自建页面/root/`, `03-主题/qwrt/root/` | self-built, but runtime byte-exact mirrors | repository licence (GPL-2.0-or-later / CC-BY-SA-4.0) |
| `08-历史固件-v1-v12/`, `09-…/` firmware images | Firmware images (Release assets only) | built from GPL-2.0-or-later OpenWrt/QWRT; include closed vendor blobs — see BINARIES.md |

Binary artefacts (firmware `*.itb`, kernel modules, firmware blobs, PNG
screenshots, compiled `.lmo`, fonts, icons, webp/gif) are **not** stored in git;
they are attached to the `assets-20261221` Release and listed in
`ASSETS-SHA256SUMS.txt` + `BINARIES.md`.
