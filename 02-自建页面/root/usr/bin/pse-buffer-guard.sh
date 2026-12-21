#!/bin/sh
# PSE shared buffer guard
# Watch the Airoha PSE shared packet buffer (0x1fb50104: [30:16] used, [14:0] free).
# Sustained occupancy near full means a hardware queue is stuck/leaking and
# the switch stops forwarding (router unreachable). Reboot clears the buffer.
# Threshold: >=90% used for 3 consecutive 5s polls (~15s) -> sync + reboot.

PATH=/usr/sbin:/usr/bin:/sbin:/bin
REG=0x1fb50104
LIMIT_PCT=90
STREAK_MAX=3
INTERVAL=5
LOG=/tmp/pse-buffer-guard.log

log() {
	echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"
	logger -t pse-guard "$*" 2>/dev/null
}

streak=0
while :; do
	val=$(devmem "$REG" 32 2>/dev/null)
	case "$val" in
		0x*) ;;
		*) sleep "$INTERVAL"; continue ;;
	esac
	v=$((val))
	used=$(( (v >> 16) & 0x7FFF ))
	free=$(( v & 0x7FFF ))
	total=$(( used + free ))
	if [ "$total" -le 0 ]; then
		sleep "$INTERVAL"; continue
	fi
	pct=$(( used * 100 / total ))
	if [ "$used" -gt 0 ] && [ "$pct" -ge 75 ]; then
		log "PSE shared buffer high: used=$used free=$free total=$total (${pct}%)"
	fi
	if [ "$used" -gt 0 ] && [ "$pct" -ge "$LIMIT_PCT" ]; then
		streak=$((streak + 1))
	else
		streak=0
	fi
	if [ "$streak" -ge "$STREAK_MAX" ]; then
		log "PSE shared buffer ${pct}% used for ${STREAK_MAX} polls: rebooting to clear hardware buffer"
		sync
		sleep 1
		reboot
		exit 0
	fi
	sleep "$INTERVAL"
done
