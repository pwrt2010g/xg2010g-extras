#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# QWRT XG2010G 20261223-ff201ff2 on-router verification (v23: v22 + PSE guard v2.3)
# Usage: sh /tmp/check-v23.sh   (v23 ff2 build 2026-12-23)
PASS=0; FAIL=0
ok()  { echo "PASS  $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL  $1  ($2)"; FAIL=$((FAIL+1)); }

# 1. kernel (same as v21 build: #10 SMP Dec 20 20:12:00 UTC 2026)
KV=$(uname -v 2>/dev/null)
case "$KV" in
  *"#10 SMP"*"Dec 20 20:12:00"*) ok "kernel is v21 build (#10 SMP Dec 20 20:12:00)" ;;
  *) bad "kernel version" "uname -v => $KV" ;;
esac
[ "$(uname -r 2>/dev/null)" = "6.18.60" ] && ok "kernel release 6.18.60" || bad "kernel release" "$(uname -r)"

# 2. PSE register bit22 cleared by kernel (expect 0x00A102EB)
FC=$(devmem 0x1fb50098 32 2>/dev/null)
if [ -n "$FC" ] && [ $((FC & 0x400000)) -eq 0 ]; then
  ok "PSE_FC_CFG=$FC (bit22 PSE_PORT6_SHARE_DIS = 0)"
else
  bad "PSE_FC_CFG bit22" "expect 0x00A102EB, got '$FC'"
fi

# 3. PSE idle and port6 idle
PSE=$(devmem 0x1fb50104 32 2>/dev/null)
[ "$(echo "$PSE" | tr 'A-F' 'a-f')" = "0x00002f20" ] && ok "PSE_SHARE_BUF_STA=$PSE (idle)" || bad "PSE status" "got '$PSE' (idle expect 0x00002F20)"
P6=$(devmem 0x1fb50168 32 2>/dev/null)
[ "$(echo "$P6" | tr 'A-F' 'a-f')" = "0x00020000" ] && ok "PSE port6 CDM3 OQ=$P6 (idle)" || echo "INFO  PSE port6 CDM3 OQ=$P6 (nonzero while traffic; must drop back)"

# 4. flow stats hardware + PPE
SUM=$(cat /sys/kernel/debug/ppe/summary 2>/dev/null)
echo "$SUM" | grep -q "flow_stats: hardware" && ok "flow_stats: hardware" || bad "flow_stats" "not hardware"
echo "$SUM" | grep -q "bind_rate=00020002" && ok "PPE bind_rate=00020002" || bad "PPE bind_rate" "expect 00020002"
BR=$(cat /sys/module/airoha_eth/parameters/ppe_bind_rate 2>/dev/null)
[ "$BR" = "2" ] && ok "module ppe_bind_rate=2" || bad "module ppe_bind_rate" "got '$BR'"

# 5. fireawll offload switches
V1=$(uci -q get firewall.@defaults[0].flow_offloading 2>/dev/null)
V2=$(uci -q get firewall.@defaults[0].flow_offloading_hw 2>/dev/null)
[ "$V1" = "1" ] && ok "firewall flow_offloading=1" || bad "firewall flow_offloading" "got '$V1'"
[ "$V2" = "1" ] && ok "firewall flow_offloading_hw=1" || bad "firewall flow_offloading_hw" "got '$V2'"
ON=$(uci -q show onu-internet 2>/dev/null | grep -c "offload='1'")
[ "$ON" -ge 1 ] && ok "onu-internet offload=1" || bad "onu-internet offload" "no offload='1'"

# 6. AP mode + VLAN offload sysctls (6 keys)
SYSFAIL=0
for k in bridge-nf-call-iptables bridge-nf-call-ip6tables bridge-nf-call-arptables bridge-nf-filter-pppoe-tagged bridge-nf-filter-vlan-tagged bridge-nf-pass-vlan-input-dev; do
  v=$(cat /proc/sys/net/bridge/$k 2>/dev/null)
  [ "$v" = "1" ] || SYSFAIL=$((SYSFAIL+1))
done
[ "$SYSFAIL" -eq 0 ] && ok "AP/VLAN offload sysctl 6 keys = 1" || bad "AP/VLAN sysctl" "$SYSFAIL key(s) not 1"

# 7. ucode/modules md5 (v14: 3 netfilter modules rebuilt)
chk_md5() { # desc file prefix
  m=$(md5sum "$2" 2>/dev/null | cut -c1-8)
  [ "$m" = "$3" ] && ok "$1 md5 ${3}..." || bad "$1 md5" "expect $3, got '$m' ($2)"
}
KREL=$(uname -r)
chk_md5 "nf_flow_table.ko (v21 997-A)" "/lib/modules/$KREL/nf_flow_table.ko"       "932256a6"
chk_md5 "nf_flow_table_inet.ko"  "/lib/modules/$KREL/nf_flow_table_inet.ko"  "c1ce5ba8"
chk_md5 "nft_flow_offload.ko"    "/lib/modules/$KREL/nft_flow_offload.ko"    "a271ba8f"
chk_md5 "macvlan.ko"             "/lib/modules/$KREL/macvlan.ko"             "164fa58e"
chk_md5 "air_en8811h.ko (lan3 LED rules)" "/lib/modules/$KREL/air_en8811h.ko" "3f8f47de"
chk_md5 "rom air_en8811h.ko (lan3 LED rules)" "/rom/lib/modules/$KREL/air_en8811h.ko" "3f8f47de"
chk_md5 "fw4.uc"                 "/usr/share/ucode/fw4.uc"                   "a6e0f413"

# 7b. version identity (20261223-ff201ff2 = v22)
VER=$(cat /etc/openwrt_version 2>/dev/null)
[ "$VER" = "20261223-ff201ff2" ] && ok "running /etc/openwrt_version = 20261223-ff201ff2" || bad "running version" "expect 20261223-ff201ff2, got '$VER'"
RVER=$(cat /rom/etc/openwrt_version 2>/dev/null)
[ "$RVER" = "20261223-ff201ff2" ] && ok "/rom/etc/openwrt_version = 20261223-ff201ff2" || bad "/rom version" "expect 20261223-ff201ff2, got '$RVER'"
grep -q "DISTRIB_DESCRIPTION='QWRT XG2010G 20261223-ff201ff2'" /etc/openwrt_release 2>/dev/null && ok "openwrt_release DESCRIPTION new version" || bad "openwrt_release DESCRIPTION" "not 20261223-ff201ff2"
grep -q "PRETTY_NAME=\"QWRT XG2010G 20261223-ff201ff2\"" /etc/os-release 2>/dev/null && ok "os-release PRETTY_NAME new version" || bad "os-release PRETTY_NAME" "not 20261223-ff201ff2"

# 8. rootfs markers (/rom) + live copies (v13 page files retained in this build)
chk_md5 "rom luci.airoha_npu" "/rom/usr/libexec/rpcd/luci.airoha_npu" "a15f140a"
chk_md5 "live luci.airoha_npu" "/usr/libexec/rpcd/luci.airoha_npu" "a15f140a"
chk_md5 "rom NPU cores.js (merged OpenNPU+diag)" "/rom/www/luci-static/resources/view/airoha_npu/cores.js" "5f06776d"
chk_md5 "live NPU cores.js (merged OpenNPU+diag)" "/www/luci-static/resources/view/airoha_npu/cores.js" "5f06776d"
chk_md5 "rom NPU status.js (v16: hw conn pct row)" "/rom/www/luci-static/resources/view/airoha_npu/status.js" "de4ae996"
chk_md5 "live NPU status.js (v16: hw conn pct row)" "/www/luci-static/resources/view/airoha_npu/status.js" "de4ae996"
chk_md5 "rom 10_system.js (full tz name fmt)" "/rom/www/luci-static/resources/view/status/include/10_system.js" "c11418a3"
chk_md5 "rom system.js (full tz name fmt)" "/rom/www/luci-static/resources/view/system/system.js" "ed99ce2d"
chk_md5 "rom uci-defaults clock_timestyle" "/rom/etc/uci-defaults/99-default-settings-chinese" "b016839e"
TSZ=$(uci -q get system.@system[0].clock_timestyle 2>/dev/null)
ZN=$(uci -q get system.@system[0].zonename 2>/dev/null)
[ "$TSZ" = "1" ] && ok "live clock_timestyle=1 (Full TimeZone Name on)" || bad "live clock_timestyle" "expect 1, got '$TSZ'"
[ "$ZN" = "Asia/Shanghai" ] && ok "live zonename=Asia/Shanghai" || bad "live zonename" "expect Asia/Shanghai, got '$ZN'"
grep -q 'clock_timestyle="1"' /rom/etc/uci-defaults/99-default-settings-chinese 2>/dev/null && ok "rom default sets clock_timestyle=1" || bad "rom default clock_timestyle" "missing in uci-defaults"
chk_md5 "rom NPU cores menu" "/rom/usr/share/luci/menu.d/luci-app-npu-cores.json" "9f15de8e"
chk_md5 "rom NPU acl (getNpuCores)" "/rom/usr/share/rpcd/acl.d/luci-app-airoha-npu.json" "4b07ae61"
[ -f /rom/etc/rc.d/S99airoha-overclock ] && [ ! -e /rom/etc/airoha-oc.user-off ] && ok "rom NPU 8-core page + OC defaults present" || bad "rom NPU page files" "missing menu/cores"
chk_md5 "rom ocboot.js"       "/rom/www/luci-static/resources/view/airoha_npu/ocboot.js" "c6291ed1"
chk_md5 "rom luci.phyreset"   "/rom/usr/libexec/rpcd/luci.phyreset" "f4ddeadd"
[ -f /rom/usr/share/luci/menu.d/luci-app-phyreset.json ] && [ -f /rom/www/luci-static/resources/view/phyreset/reset.js ] && ok "phyreset page files present" || bad "phyreset page files" "missing in /rom"
# 8a. rebuilt defaults: ponled mode 2 (traffic) + OC autostart ON at 1200MHz/performance
chk_md5 "rom ponled config (mode 2 traffic)" "/rom/etc/config/ponled" "f18a4868"
grep -q "option mode 'traffic'" /rom/etc/config/ponled 2>/dev/null && ok "rom ponled default mode='traffic' (mode 2)" || bad "rom ponled mode" "not traffic"
grep -q "option mode 'traffic'" /etc/config/ponled 2>/dev/null && ok "live ponled mode='traffic' (mode 2)" || bad "live ponled mode" "not traffic"
chk_md5 "rom airoha-oc.conf" "/rom/etc/airoha-oc.conf" "e5978825"
if grep -q "^OC_MHZ=1200$" /rom/etc/airoha-oc.conf 2>/dev/null && grep -q "^GOVERNOR=performance$" /rom/etc/airoha-oc.conf 2>/dev/null && grep -q "^MAX_FREQ=1200000$" /rom/etc/airoha-oc.conf 2>/dev/null; then
  ok "rom OC conf = 1200 / performance / max_freq 1200000"
else
  bad "rom OC conf" "expect OC_MHZ=1200, GOVERNOR=performance, MAX_FREQ=1200000"
fi
if [ ! -e /rom/etc/airoha-oc.user-off ] && [ -L /rom/etc/rc.d/S99airoha-overclock ]; then
  ok "rom OC autostart default ON (S99 link, no user-off)"
else
  bad "rom OC autostart default" "expect S99airoha-overclock link and no airoha-oc.user-off"
fi
if [ ! -e /etc/airoha-oc.user-off ] && [ -L /etc/rc.d/S99airoha-overclock ]; then
  ok "live OC autostart enabled (S99 link, no user-off)"
else
  bad "live OC autostart" "missing S99 link or user-off present"
fi
GOV=$(cat /sys/devices/system/cpu/cpufreq/policy0/scaling_governor 2>/dev/null)
MAXF=$(cat /sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq 2>/dev/null)
[ "$GOV" = "performance" ] && [ "$MAXF" = "1200000" ] && ok "cpufreq governor=performance max_freq=1200000" || bad "cpufreq defaults" "gov='$GOV' max='$MAXF'"
chk_md5 "rom luci.naoki66_overview (v13 page, same)" "/rom/usr/libexec/rpcd/luci.naoki66_overview" "eca7bd4b"
chk_md5 "rom naoki66 status.js (v13 page, same)"     "/rom/www/luci-static/resources/view/naoki66_overview/status.js" "0635bb16"
chk_md5 "live luci.naoki66_overview (v13 page, same)" "/usr/libexec/rpcd/luci.naoki66_overview" "eca7bd4b"
chk_md5 "live naoki66 status.js (v13 page, same)"     "/www/luci-static/resources/view/naoki66_overview/status.js" "0635bb16"

# 8a-2. v4 rebuilt default: lan4 LEDs (green = link 10/100/1000, yellow = link 10/100/1000 + tx/rx blink)
chk_md5 "rom board.d 01_leds (lan4 yellow link+activity)" "/rom/etc/board.d/01_leds" "d2e44f75"
YEL=$(uci -q get system.led_lan4_yellow.mode 2>/dev/null)
GRN=$(uci -q get system.led_lan4_green.mode 2>/dev/null)
[ "$YEL" = "link_10 link_100 link_1000 tx rx" ] && ok "live lan4 yellow mode = link_10 link_100 link_1000 tx rx" || bad "live lan4 yellow mode" "got '$YEL'"
[ "$GRN" = "link_10 link_100 link_1000" ] && ok "live lan4 green mode = link_10 link_100 link_1000" || bad "live lan4 green mode" "got '$GRN'"
YTR=$(sed -n 's/.*\[\(.*\)\].*/\1/p' /sys/class/leds/yellow:lan-4/trigger 2>/dev/null)
if [ "$YTR" = "netdev" ] && [ "$(cat /sys/class/leds/yellow:lan-4/device_name 2>/dev/null)" = "lan4" ] && [ "$(cat /sys/class/leds/yellow:lan-4/link_1000 2>/dev/null)" = "1" ] && [ "$(cat /sys/class/leds/yellow:lan-4/tx 2>/dev/null)" = "1" ] && [ "$(cat /sys/class/leds/yellow:lan-4/rx 2>/dev/null)" = "1" ]; then
  ok "yellow:lan-4 netdev trigger bound to lan4 (link_1000 + tx + rx)"
else
  bad "yellow:lan-4 trigger" "trigger=$YTR dev=$(cat /sys/class/leds/yellow:lan-4/device_name 2>/dev/null) link_1000=$(cat /sys/class/leds/yellow:lan-4/link_1000 2>/dev/null) tx=$(cat /sys/class/leds/yellow:lan-4/tx 2>/dev/null) rx=$(cat /sys/class/leds/yellow:lan-4/rx 2>/dev/null)"
fi

# 8b. frame engine JSON: 5 GDM logical ports (reg 1,2,3/nbq5,4/nbq0,4/nbq1) + 2 CDM
FE=$(ubus call luci.naoki66_overview getFrameEngine 2>/dev/null)
if [ -n "$FE" ]; then
  NBQ=$(echo "$FE" | grep -c '"nbq":')
  R4=$(echo "$FE" | grep -c '"reg": 4')
  N5=$(echo "$FE" | grep -c '"nbq": 5')
  [ "$NBQ" = "5" ] && ok "getFrameEngine gdm entries = 5 (nbq fields=$NBQ)" || bad "getFrameEngine gdm count" "expect 5 nbq fields, got $NBQ"
  [ "$R4" = "2" ] && ok "GDM4 split into 2 logical ports (nbq 0 + nbq 1)" || bad "GDM4 split" "expect 2 entries with reg 4, got $R4"
  [ "$N5" = "1" ] && ok "GDM3-5 (nbq 5 = 10G LAN2) present" || bad "GDM3-5" "no nbq=5 entry"
else
  bad "getFrameEngine" "empty response"
fi

# 9. network / services
UP=0
for ifc in pppoe-wan pppoe-wan1 pppoe-wan2; do
  ip link show "$ifc" 2>/dev/null | grep -q "UP" && UP=$((UP+1))
done
[ "$UP" = "3" ] && ok "pppoe-wan/wan1/wan2 all UP" || bad "PPPoE interfaces up" "$UP/3"
OL=$(mwan3 status 2>/dev/null | grep -c "is online")
[ "$OL" -ge 3 ] && ok "mwan3 online interfaces: $OL" || bad "mwan3 online" "got $OL"

for svc in pse-buffer-guard ledfxd ponledd mwan3track airoha-oc-guard; do
  ps w 2>/dev/null | grep "$svc" | grep -v grep >/dev/null && ok "running: $svc" || echo "INFO  not found in ps: $svc"
done


# 11. v17 fe5 additions: iStore 0.2.1-r1 preinstalled (19 pkgs / 395 installed / world 382 lines) + design 3 new files
chk_md5 "rom design style.css (v17 new)" "/rom/www/luci-static/design/css/style.css" "3cd6932d"
chk_md5 "rom design compat-openwrt23.css (v17 new)" "/rom/www/luci-static/design/css/compat-openwrt23.css" "cda2d511"
chk_md5 "rom design style.js (v17 new)" "/rom/www/luci-static/design/js/style.js" "2753590e"
chk_md5 "live design style.css (v17 new)" "/www/luci-static/design/css/style.css" "3cd6932d"
chk_md5 "live design compat-openwrt23.css (v17 new)" "/www/luci-static/design/css/compat-openwrt23.css" "cda2d511"
chk_md5 "live design style.js (v17 new)" "/www/luci-static/design/js/style.js" "2753590e"
chk_md5 "rom /bin/is-opkg (iStore)" "/rom/bin/is-opkg" "9e991fbb"
chk_md5 "rom /etc/apk/world (382 lines)" "/rom/etc/apk/world" "13a0d560"
chk_md5 "rom /usr/libexec/istore/backup" "/rom/usr/libexec/istore/backup" "a7ed941b"
chk_md5 "rom luci controller store.lua" "/rom/usr/lib/lua/luci/controller/store.lua" "ff058968"
chk_md5 "rom luci-static istore index.js" "/rom/www/luci-static/istore/index.js" "8c405eb6"
chk_md5 "rom /etc/init.d/istore" "/rom/etc/init.d/istore" "bf756ae6"
chk_md5 "rom /etc/init.d/tasks" "/rom/etc/init.d/tasks" "20393713"
chk_md5 "rom /usr/libexec/tar-gnu" "/rom/usr/libexec/tar-gnu" "69ab393c"
chk_md5 "rom /usr/lib/liblzma.so.5.8.5" "/rom/usr/lib/liblzma.so.5.8.5" "138cf1df"
chk_md5 "rom /etc/apk/keys/istore.pem" "/rom/etc/apk/keys/istore.pem" "13f69c91"
chk_md5 "rom /etc/config/istore" "/rom/etc/config/istore" "0932d5d6"
chk_md5 "rom /etc/xattr.conf" "/rom/etc/xattr.conf" "4458c7cb"
chk_md5 "rom /lib/upgrade/keep.d/luci-app-store" "/rom/lib/upgrade/keep.d/luci-app-store" "2c7efa40"
NR=$(grep -c '^aarch64_' /rom/etc/apk/arch 2>/dev/null)
grep -q '^aarch64_generic$' /rom/etc/apk/arch 2>/dev/null && [ "$NR" = "2" ] && ok "rom /etc/apk/arch = aarch64_cortex-a53 + aarch64_generic (2 lines)" || bad "rom /etc/apk/arch" "expect 2 aarch64 lines incl generic, got $NR"
NW=$(wc -l < /rom/etc/apk/world 2>/dev/null | tr -d ' ')
[ "$NW" = "382" ] && ok "rom /etc/apk/world lines = 382 (iStore +6 explicit)" || bad "rom world lines" "expect 382, got '$NW'"
NI=$(grep -c '^P:' /rom/lib/apk/db/installed 2>/dev/null)
[ "$NI" = "399" ] && ok "rom apk installed packages = 399 (395 + 4 new libs)" || bad "rom installed count" "expect 399, got '$NI'"
[ -L /rom/etc/rc.d/S45istore ] && [ -L /rom/etc/rc.d/S49tasks ] && ok "rom rc.d S45istore + S49tasks links present" || bad "rom rc.d links" "missing S45istore/S49tasks"
[ "$(readlink /rom/bin/tar 2>/dev/null)" = "/usr/libexec/tar-gnu" ] && [ "$(readlink /rom/usr/bin/xz 2>/dev/null)" = "/usr/libexec/xz-lzmautils" ] && [ "$(readlink /rom/sbin/ip 2>/dev/null)" = "/usr/libexec/ip-full" ] && ok "rom GNU tar/xz + ip-full alternatives wired" || bad "rom GNU alternatives" "bin/tar=$(readlink /rom/bin/tar 2>/dev/null) usr/bin/xz=$(readlink /rom/usr/bin/xz 2>/dev/null) sbin/ip=$(readlink /rom/sbin/ip 2>/dev/null)"
[ "$(readlink /bin/tar 2>/dev/null)" = "/usr/libexec/tar-gnu" ] && [ "$(readlink /sbin/ip 2>/dev/null)" = "/usr/libexec/ip-full" ] && ok "live tar + ip-full active (GNU tar + iproute2)" || bad "live alternatives" "bin/tar=$(readlink /bin/tar 2>/dev/null) sbin/ip=$(readlink /sbin/ip 2>/dev/null)"
[ "$(uci -q get istore.istore.super_arch 2>/dev/null)" = "aarch64" ] && [ "$(uci -q get istore.istore.hide_docker 2>/dev/null)" = "1" ] && ok "live istore config super_arch=aarch64 hide_docker=1" || bad "live istore config" "super_arch=$(uci -q get istore.istore.super_arch 2>/dev/null) hide_docker=$(uci -q get istore.istore.hide_docker 2>/dev/null)"
NL=$(wc -l < /etc/apk/world 2>/dev/null | tr -d ' ')
NLIVE=$(grep -c '^P:' /lib/apk/db/installed 2>/dev/null)
[ "$NL" -ge 382 ] && [ "$NLIVE" -ge 399 ] && ok "live world>=382 ($NL) / installed>=399 ($NLIVE)" || bad "live apk state" "world=$NL installed=$NLIVE"
[ -x /etc/init.d/istore ] && [ -x /etc/init.d/tasks ] && [ -L /etc/rc.d/S45istore ] && [ -x /usr/libexec/istore/backup ] && ok "live iStore runtime present (init.d + rc.d + libexec)" || bad "live iStore runtime" "missing init/rc.d/libexec"


# 12. v19 fe7 additions: 97 package upgrades (kernel/kmod/mwan3 pinned), two firmware pkgs, maofan theme, QDMA thresholds, bounded debugfs
chk_pkg() { # desc pkg want
  got=$(awk -v p="P:$2" '$0==p{f=1;next} f&&/^V:/{print substr($0,3);exit}' /lib/apk/db/installed 2>/dev/null)
  [ "$got" = "$3" ] && ok "$1 $2=$3" || bad "$1 $2" "expect $3, got '$got'"
}
chk_pkg "pkg firmware" "airoha-en7581-npu-firmware" "20261124-r4"
chk_pkg "pkg firmware" "airoha-en8811h-firmware" "20261124-r4"
chk_pkg "pkg upgraded" "busybox" "1.38.0-r7"
chk_pkg "pkg upgraded" "dnsmasq-full" "2.93-r21"
chk_pkg "pkg upgraded" "ucode" "2026.12.13~fda347dd-r1"
chk_pkg "pkg upgraded" "netifd" "2026.12.12~9cc9a5aa-r1"
chk_pkg "pkg upgraded" "luci-base" "26.349.10252~5ee584a"
chk_pkg "pkg upgraded" "pbr" "1.2.4-r2"
chk_pkg "pkg upgraded" "curl" "8.24.0-r1"
chk_pkg "pkg pinned" "kernel" "6.18.60~a8d224c5e6bc444a750b20bede072fe0-r1"
chk_pkg "pkg pinned" "kmod-airoha-xpon" "6.18.60-r79"
chk_md5 "rom NPU fw rv32 (unchanged)" "/rom/lib/firmware/airoha/en7581_npu_rv32.bin" "3570aec2"
chk_md5 "rom NPU fw data (unchanged)" "/rom/lib/firmware/airoha/en7581_npu_data.bin" "8b3c8961"
chk_md5 "rom EN8811H DSP (unchanged)" "/rom/lib/firmware/airoha/EthMD32.DSP.bin" "b8c27735"
chk_md5 "rom EN8811H dm (unchanged)" "/rom/lib/firmware/airoha/EthMD32.dm.bin" "023d51d6"
[ -f /rom/www/luci-static/maofan/cascade.css ] && [ -f /www/luci-static/maofan/theme.js ] && ok "maofan theme assets present (rom+live)" || bad "maofan theme assets" "missing"
[ -f /rom/usr/share/ucode/luci/template/themes/maofan/header.ut ] && [ -f /rom/usr/share/luci/menu.d/zzz-luci-app-maofan.json ] && ok "maofan templates/menu present" || bad "maofan templates/menu" "missing"
grep -q '"admin/status/maofan-overview"' /rom/usr/share/luci/menu.d/zzz-luci-app-maofan.json && ! grep -q '"admin/dashboard"' /rom/usr/share/luci/menu.d/zzz-luci-app-maofan.json && ok "maofan menu does NOT override admin/dashboard (separate entry)" || bad "maofan menu override" "still hijacks admin/dashboard"
grep -q '"admin/dashboard"' /usr/share/luci/menu.d/zzz-luci-app-maofan.json 2>/dev/null && bad "live maofan menu" "hijacks admin/dashboard" || ok "live maofan menu separate (admin/dashboard free)"
grep -q '"path": "admin/status/overview"' /rom/usr/share/luci/menu.d/luci-app-naoki66-dashboard.json && ok "default dashboard alias preserved (admin/status/overview)" || bad "default dashboard alias" "missing"
chk_md5 "rom green theme Lua header" "/rom/usr/lib/lua/luci/view/themes/design/header.htm" "85c32bec"
chk_md5 "live green theme Lua header" "/usr/lib/lua/luci/view/themes/design/header.htm" "85c32bec"
chk_md5 "rom green theme Lua footer" "/rom/usr/lib/lua/luci/view/themes/design/footer.htm" "08db4ee1"
chk_md5 "live green theme Lua footer" "/usr/lib/lua/luci/view/themes/design/footer.htm" "08db4ee1"
chk_md5 "rom menu-design.js" "/rom/www/luci-static/resources/menu-design.js" "f9228c40"
chk_md5 "live menu-design.js" "/www/luci-static/resources/menu-design.js" "f9228c40"
[ -f /rom/usr/share/maofan/collector.uc ] && [ -x /rom/usr/libexec/maofan-stun ] && [ -x /etc/init.d/maofan-collector ] && [ -L /rom/etc/rc.d/S95maofan-collector ] && ok "maofan data/collector/stun present" || bad "maofan data/collector/stun" "missing"
[ -f /rom/etc/config/maofan ] && [ -f /etc/config/maofan ] && ok "maofan config present (rom+live)" || bad "maofan config" "missing"
[ "$(uci -q get luci.main.mediaurlbase 2>/dev/null)" = "/luci-static/design" ] && ok "default theme remains design (/luci-static/design)" || bad "default theme" "got '$(uci -q get luci.main.mediaurlbase 2>/dev/null)'"
[ "$(uci -q get luci.themes.Maofan 2>/dev/null)" = "/luci-static/maofan" ] && ok "maofan registered as optional theme" || bad "maofan theme registration" "got '$(uci -q get luci.themes.Maofan 2>/dev/null)'"
chk_reg() { # desc addr want
  got=$(devmem "$2" 32 2>/dev/null | tr 'A-F' 'a-f')
  [ "$got" = "$3" ] && ok "$1=$got" || bad "$1" "expect $3, got '$got' (addr $2)"
}
chk_reg "982-01 LAN total THR" "0x1fb550a4" "0x3ff03f00"
chk_reg "982-01 LAN chan THR"  "0x1fb550a8" "0x3ff00400"
chk_reg "982-01 LAN queue THR" "0x1fb550ac" "0x20000020"
chk_reg "982-01 LAN DEI total" "0x1fb550d4" "0x1ff81f80"
chk_reg "982-01 LAN DEI chan"  "0x1fb550d8" "0x1ff80200"
chk_reg "982-01 LAN DEI queue" "0x1fb550dc" "0x10000010"
chk_reg "982-02 WAN total THR" "0x1fb570a4" "0x39992e00"
chk_reg "982-02 WAN chan THR"  "0x1fb570a8" "0x39990400"
chk_reg "982-02 WAN queue THR" "0x1fb570ac" "0x20000020"
chk_reg "982-02 WAN DEI total" "0x1fb570d4" "0x1ccc1700"
chk_reg "982-02 WAN DEI chan"  "0x1fb570d8" "0x1ccc0200"
chk_reg "982-02 WAN DEI queue" "0x1fb570dc" "0x10000010"
[ -r /sys/kernel/debug/ppe/entries ] && head -c 64 /sys/kernel/debug/ppe/entries 2>/dev/null | grep -q . && ok "ppe/entries readable (bounded seq_file)" || bad "ppe/entries" "read failed"


# 13. v21 fe9 additions: 997-A bridge TTL (module verified above) + 986-03 QDMA0 LAN WRED + theme tweaks
chk_reg "986-03 LAN CNGST_CFG (WRED_EN bit28)" "0x1fb550a0" "0xf00700fa"
chk_reg "986-03 LAN WRED NORM_CFG" "0x1fb55090" "0x00c398a4"
chk_reg "986-03 LAN WRED DEI_CFG"  "0x1fb55094" "0x00c398a4"
chk_reg "986-03 LAN WRED NORM_PROB" "0x1fb54080" "0x260d0502"
chk_reg "986-03 LAN WRED DEI_PROB"  "0x1fb54084" "0x260d0502"
chk_reg "982-02 WAN CNGST_CFG unchanged (no WRED)" "0x1fb570a0" "0xe00700fa"
[ "$(uci -q get luci.themes.qwrt 2>/dev/null)" = "/luci-static/design" ] && ok "design theme renamed to qwrt in live luci.themes" || bad "theme qwrt live" "got '$(uci -q get luci.themes.qwrt 2>/dev/null)'"
[ -z "$(uci -q get luci.themes.Design 2>/dev/null)" ] && ok "old Design theme key removed (live)" || bad "theme Design removed" "still present"
grep -q "option qwrt '/luci-static/design'" /rom/etc/config/luci 2>/dev/null && ok "rom luci.themes has qwrt (not Design)" || bad "rom theme qwrt" "missing"
if grep -q "var GROUPS = {};" /rom/www/luci-static/design/js/style.js 2>/dev/null && ! grep -q "常用" /rom/www/luci-static/design/js/style.js 2>/dev/null && ! grep -q "管理" /rom/www/luci-static/design/js/style.js 2>/dev/null && grep -q "removeMenuItems" /rom/www/luci-static/design/js/style.js 2>/dev/null; then
  ok "design theme style.js: 常用/管理 labels removed + Dashboard(控制面板) item hidden (rom)"
else
  bad "design style.js labels" "still has 常用/管理 group labels"
fi
if grep -q "var GROUPS = {};" /www/luci-static/design/js/style.js 2>/dev/null; then
  ok "design theme style.js: labels removed (live)"
else
  bad "design style.js labels live" "not updated"
fi
for th in naoki66 maofan bootstrap; do
  [ -d "/rom/www/luci-static/$th" ] && ok "other theme untouched present: $th" || bad "theme $th missing" "dir absent"
done


# 14. v22 ff1 additions: rpcd ubus-leak fixes (luci.vantage cached conn + ucode/luci getBuiltinEthernetPorts disconnect)
chk_md5 "live rpcd ucode luci.vantage (v22 leak fix)" "/usr/share/rpcd/ucode/luci.vantage" "2c2a080d"
chk_md5 "rom  rpcd ucode luci.vantage (v22 leak fix)" "/rom/usr/share/rpcd/ucode/luci.vantage" "2c2a080d"
chk_md5 "live rpcd ucode luci (v22 disconnect fix)"   "/usr/share/rpcd/ucode/luci"          "8ac8e342"
chk_md5 "rom  rpcd ucode luci (v22 disconnect fix)"   "/rom/usr/share/rpcd/ucode/luci"       "8ac8e342"
SZ1=$(wc -c < /usr/share/rpcd/ucode/luci.vantage 2>/dev/null | tr -d ' ')
SZ2=$(wc -c < /usr/share/rpcd/ucode/luci 2>/dev/null | tr -d ' ')
[ "$SZ1" = "34345" ] && [ "$SZ2" = "18330" ] && ok "rpcd ucode sizes = 34345 / 18330 (v22)" || bad "rpcd ucode sizes" "got $SZ1 / $SZ2, expect 34345 / 18330"
RP=$(pidof rpcd 2>/dev/null)
if [ -n "$RP" ]; then
  FB=$(ls /proc/$RP/fd 2>/dev/null | wc -l | tr -d ' ')
  i=0; while [ "$i" -lt 10 ]; do ubus call luci.vantage wireless >/dev/null 2>&1; i=$((i+1)); done
  i=0; while [ "$i" -lt 5 ];  do ubus call luci getBuiltinEthernetPorts >/dev/null 2>&1; i=$((i+1)); done
  sleep 1
  FA=$(ls /proc/$RP/fd 2>/dev/null | wc -l | tr -d ' ')
  if [ $((FA - FB)) -le 4 ] && [ "$FA" -le 40 ]; then
    ok "rpcd fd no leak after 10x wireless + 5x getBuiltinEthernetPorts (fd $FB -> $FA)"
  else
    bad "rpcd fd leak regression" "fd $FB -> $FA after 15 calls (expect delta<=4)"
  fi
  UD=$(ls /proc/$(pidof ubusd 2>/dev/null)/fd 2>/dev/null | wc -l | tr -d ' ')
  [ -n "$UD" ] && [ "$UD" -le 64 ] && ok "ubusd fd normal: $UD" || bad "ubusd fd" "got '$UD' (expect <=64)"
else
  bad "rpcd process" "rpcd not running"
fi


# 15. v23 ff2: PSE guard v2.3 (health-aware + generic WAN + active traffic re-check)
chk_md5 "live pse-buffer-guard.sh (v23 v2.3)" "/usr/bin/pse-buffer-guard.sh" "8bdd2208"
chk_md5 "rom  pse-buffer-guard.sh (v23 v2.3)" "/rom/usr/bin/pse-buffer-guard.sh" "8bdd2208"
[ "$(wc -c < /usr/bin/pse-buffer-guard.sh 2>/dev/null | tr -d ' ')" = "3456" ] && ok "pse-buffer-guard size 3456 (v2.3)" || bad "pse guard size" "expect 3456"
if grep -q "ACTIVE_MBPS=500" /usr/bin/pse-buffer-guard.sh && grep -q "route show default" /usr/bin/pse-buffer-guard.sh && grep -q "REG_P6OQ=0x1fb50168" /usr/bin/pse-buffer-guard.sh; then
  ok "pse-buffer-guard v2.3: 500Mbps active check + generic default-route WAN + P6 OQ"
else
  bad "pse-buffer-guard v2.3 content" "missing expected health-aware markers"
fi
[ -x /usr/bin/pse-buffer-guard.sh ] && ok "pse-buffer-guard.sh is executable (755)" || bad "pse guard perms" "not executable"

# 10. info
echo "INFO  RNG: $(cat /sys/class/misc/hw_random/rng_current 2>/dev/null) entropy=$(cat /proc/sys/kernel/random/entropy_avail 2>/dev/null)"
echo "INFO  uptime: $(cut -d. -f1 /proc/uptime 2>/dev/null)s, governor=$(cat /sys/devices/system/cpu/cpufreq/policy0/scaling_governor 2>/dev/null) max_freq=$(cat /sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq 2>/dev/null), bootcount=$(cat /etc/airoha-oc.bootcount 2>/dev/null || echo -)"
echo "RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
