#!/bin/sh
#
# airoha-oc-guard.sh — Airoha AN7581/en7581 CPU 超频 + 温度守护
#
# 背景（已在实机验证）：
#   本平台 CPU PLL 由 BL31/ATF 掌管，内核每次 cpufreq 频率切换都会经
#   SMC(0x82000301) 让 BL31 重新编程 PLL。因此"直接写 PLL"得到的超频
#   会被任何一次频率切换冲掉 —— 必须由本脚本在需要时重新施加。
#
#   回落方向则走 cpufreq（只写 sysfs，不碰寄存器）：
#   写一个不同的 max_freq 再写回 1200000，内核就会把 PLL 重编程回 1200。
#
# 用法：
#   airoha-oc-guard.sh apply    设 governor=performance + max=1200，再超频到 OC_MHZ
#   airoha-oc-guard.sh revert   强制一次调频切换，把 PLL 拉回 STOCK_MHZ
#   airoha-oc-guard.sh status   打印当前状态
#   airoha-oc-guard.sh daemon   前台常驻：温度 >= TRIP_HIGH 回落，<= TRIP_LOW 恢复
#
# 可调参数（环境变量或 /etc/airoha-oc.conf 覆盖）：
#   OC_MHZ     超频目标，默认 1200
#   TRIP_HIGH  回落阈值（摄氏度），默认 95
#   TRIP_LOW   恢复阈值（摄氏度），默认 90
#   INTERVAL   轮询间隔（秒），默认 10

: "${OC_MHZ:=1200}"
: "${TRIP_HIGH:=95}"
: "${TRIP_LOW:=90}"
: "${INTERVAL:=10}"
: "${STOCK_MHZ:=1200}"

POLICY=/sys/devices/system/cpu/cpufreq/policy0
THERM=/sys/class/thermal/thermal_zone0/temp
PLUGIN=luci.airoha_npu
FLAG=/etc/airoha-oc.disabled
LOG=/tmp/airoha-oc.log
PCW_REG=0x1fa202b4
POS_REG=0x1fa202b8

log() {
	msg="$(date '+%Y-%m-%d %H:%M:%S') $*"
	echo "$msg" >> "$LOG"
	logger -t airoha-oc "$*" 2>/dev/null
}

temp_c() {
	raw=$(cat "$THERM" 2>/dev/null)
	case "$raw" in ''|*[!0-9]*) echo 0 ;; *) echo $((raw / 1000)) ;; esac
}

# 读实际 PLL 频率（MHz）。en7581: pcw=(reg>>24)&0xff, posdiv=(reg>>4)&7
# posdiv 0 -> pcw*50 ; posdiv 1 -> pcw*25
pll_mhz() {
	command -v devmem > /dev/null 2>&1 || { echo 0; return; }
	p=$(devmem $PCW_REG 2>/dev/null)
	o=$(devmem $POS_REG 2>/dev/null)
	[ -n "$p" ] && [ -n "$o" ] || { echo 0; return; }
	pcw=$(( (p >> 24) & 0xff ))
	posdiv=$(( (o >> 4) & 0x7 ))
	case "$posdiv" in
		0) echo $((pcw * 50)) ;;
		1) echo $((pcw * 25)) ;;
		*) echo 0 ;;
	esac
}

set_governor() {
	[ -d "$POLICY" ] || return 0
	echo performance > "$POLICY/scaling_governor" 2>/dev/null
}

# 开机时本脚本可能早于 rpcd 就绪，等 setOverclock 方法可用（最多 ~60s）
wait_plugin() {
	i=0
	while [ "$i" -lt 30 ]; do
		if ubus -v list "$PLUGIN" 2>/dev/null | grep -q setOverclock; then
			return 0
		fi
		i=$((i + 1))
		sleep 2
	done
	log "等待 $PLUGIN.setOverclock 超时"
	return 1
}

# 制造一次"真实"的调频切换：内核只有在目标频率发生变化时才走 SMC/重编程 PLL。
# 写 500000 再写回原厂上限，确保 PLL 一定被 BL31 重新编程。
force_transition() {
	[ -d "$POLICY" ] || return 0
	echo 500000 > "$POLICY/scaling_max_freq" 2>/dev/null
	sleep 1
	echo $((STOCK_MHZ * 1000)) > "$POLICY/scaling_max_freq" 2>/dev/null
	sleep 1
}

apply_oc() {
	if [ -e "$FLAG" ]; then
		log "apply 跳过：存在禁用标志 $FLAG"
		return 0
	fi
	set_governor
	force_transition
	wait_plugin || return 1
	out=$(ubus call $PLUGIN setOverclock "{\"freq_mhz\":\"$OC_MHZ\"}" 2>&1)
	sleep 1
	want=$(pll_mhz)
	if [ "$want" -ge $((OC_MHZ - 50)) ]; then
		log "apply OK: $out | PLL=${want}MHz temp=$(temp_c)C"
	else
		log "apply 异常: $out | PLL=${want}MHz（期望 ${OC_MHZ}）"
	fi
}

revert_oc() {
	set_governor
	if [ -d "$POLICY" ]; then
		force_transition
	else
		# 新内核无 cpufreq：直接经 rpcd 把 PLL 写回原厂频率
		ubus call $PLUGIN setOverclock "{\"freq_mhz\":\"$STOCK_MHZ\"}" >/dev/null 2>&1
		sleep 1
	fi
	log "revert: PLL=$(pll_mhz)MHz temp=$(temp_c)C"
}

show_status() {
	echo "governor   : $(cat $POLICY/scaling_governor 2>/dev/null)"
	echo "max_freq   : $(cat $POLICY/scaling_max_freq 2>/dev/null)"
	echo "cur_freq   : $(cat $POLICY/scaling_cur_freq 2>/dev/null)"
	echo "PLL 实际   : $(pll_mhz) MHz"
	echo "CPU 温度   : $(temp_c) C"
	echo "超频目标   : ${OC_MHZ} MHz（原厂 ${STOCK_MHZ}）"
	echo "回落阈值   : >= ${TRIP_HIGH}C 回落 / <= ${TRIP_LOW}C 恢复"
	echo "轮询间隔   : ${INTERVAL} s"
	echo "禁用标志   : $([ -e "$FLAG" ] && echo 存在 || echo 无)"
	echo "最近日志   :"
	tail -5 "$LOG" 2>/dev/null | sed 's/^/  /'
}

daemon() {
	log "daemon 启动: 目标 ${OC_MHZ}MHz, 回落>=${TRIP_HIGH}C, 恢复<=${TRIP_LOW}C, 间隔 ${INTERVAL}s"
	state=""
	while :; do
		t=$(temp_c)
		cur=$(pll_mhz)

		# 稳定运行满 10 分钟后，清除"开机循环保护"计数
		if [ ! -f /tmp/.airoha-oc-stable ]; then
			up=$(cut -d. -f1 /proc/uptime 2>/dev/null)
			case "$up" in ''|*[!0-9]*) up=0 ;; esac
			if [ "$up" -gt 600 ]; then
				rm -f /etc/airoha-oc.bootcount
				touch /tmp/.airoha-oc-stable
				log "已稳定运行 $((up / 60)) 分钟，清除开机计数"
			fi
		fi

		if [ -z "$state" ]; then
			if [ "$cur" -ge $((OC_MHZ - 50)) ]; then state=oc; else state=stock; fi
			log "初始状态: $state (PLL=${cur}MHz temp=${t}C)"
		fi
		case "$state" in
			oc)
				if [ "$t" -ge "$TRIP_HIGH" ]; then
					log "温度 ${t}C >= ${TRIP_HIGH}C -> 回落到 ${STOCK_MHZ}MHz"
					revert_oc
					state=stock
				fi
				;;
			stock)
				if [ "$t" -le "$TRIP_LOW" ]; then
					if [ -e "$FLAG" ]; then
						log "温度 ${t}C <= ${TRIP_LOW}C 但存在禁用标志，保持 ${STOCK_MHZ}MHz"
					else
						log "温度 ${t}C <= ${TRIP_LOW}C -> 恢复 ${OC_MHZ}MHz"
						apply_oc
						state=oc
					fi
				fi
				;;
		esac
		sleep "$INTERVAL"
	done
}

case "$1" in
	apply)  apply_oc ;;
	revert) revert_oc ;;
	status) show_status ;;
	daemon) daemon ;;
	logmsg) shift; log "$*" ;;
	*)
		echo "usage: $0 {apply|revert|status|daemon}"
		exit 1
		;;
esac
