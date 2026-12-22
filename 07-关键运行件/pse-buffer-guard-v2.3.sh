#!/bin/sh
# PSE shared buffer guard v2.3
# Watch the Airoha PSE shared packet buffer (0x1fb50104: [30:16] used, [14:0] free).
# High occupancy is normal traffic buffering during heavy bursts or when an
# egress port is oversubscribed. Reboot only when forwarding is actually
# unhealthy:
#   - P6 CDM3 OQ (0x1fb50168) is non-empty, or
#   - an IPv4 default route exists (WAN is meant to be up) but WAN ping fails
# for STREAK_MAX consecutive 5s polls (~15s).  If there is no IPv4 default
# route (WAN legitimately down), ping failure is expected and is not treated
# as a health signal.  Works for any WAN type/name (pppoe, dhcp, static, multi-WAN).
# Last-resort fallback: if the buffer stays >=90% for BUSY_MAX consecutive polls
# (~1 hour) while forwarding looks healthy, re-check actual traffic: active
# traffic means legitimate congestion (reset the counter and keep watching);
# near-zero traffic with a full buffer means the buffer is stuck -> reboot.

PATH=/usr/sbin:/usr/bin:/sbin:/bin
REG=0x1fb50104
REG_P6OQ=0x1fb50168
P6OQ_EMPTY=0x00020000
LIMIT_PCT=90
STREAK_MAX=3
BUSY_MAX=720
ACTIVE_MBPS=500
INTERVAL=5
LOG=/tmp/pse-buffer-guard.log

log() {
	echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"
	logger -t pse-guard "$*" 2>/dev/null
}

wan_up() {
	ip -4 route show default 2>/dev/null | grep -q '^default'
}

wan_ping_ok() {
	ping -c 1 -W 1 223.5.5.5 >/dev/null 2>&1 && return 0
	ping -c 1 -W 1 119.29.29.29 >/dev/null 2>&1 && return 0
	return 1
}

total_bytes() {
	# rx_bytes only: each forwarded packet is counted once on its ingress interface
	# (WAN rx for downloads, LAN rx for uploads), so the delta is the real payload rate.
	awk 'NR>2 && $1 != "lo:" { s += $2 } END { printf "%.0f", s }' /proc/net/dev
}

streak=0
busy=0
while :; do
	val=$(devmem "$REG" 32 2>/dev/null)
	case "$val" in
		0x*|0X*) ;;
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
		oq=$(devmem "$REG_P6OQ" 32 2>/dev/null | tr 'A-F' 'a-f')
		healthy=1
		[ "$oq" = "$P6OQ_EMPTY" ] || healthy=0
		ping_ok=-1
		if wan_up; then
			ping_ok=0
			wan_ping_ok && ping_ok=1
			[ "$ping_ok" = 1 ] || healthy=0
		fi
		if [ "$healthy" = 1 ]; then
			streak=0
			busy=$((busy + 1))
			if [ "$busy" -ge "$BUSY_MAX" ]; then
				b1=$(total_bytes)
				sleep 1
				b2=$(total_bytes)
				mbps=$(( (b2 - b1) * 8 / 1000000 ))
				if [ "$mbps" -ge "$ACTIVE_MBPS" ]; then
					log "PSE buffer ${pct}% high for ${BUSY_MAX} polls with ${mbps} Mbps active traffic: normal congestion, keep watching"
					busy=0
				else
					log "PSE buffer ${pct}% high for ${BUSY_MAX} polls with only ${mbps} Mbps traffic: buffer appears stuck, rebooting"
					sync
					sleep 1
					reboot
					exit 0
				fi
			fi
		else
			busy=0
			streak=$((streak + 1))
			log "PSE unhealthy: used=$used pct=${pct}% p6_oq=${oq:-unknown} ping_ok=$ping_ok streak=$streak"
			if [ "$streak" -ge "$STREAK_MAX" ]; then
				log "PSE shared buffer ${pct}% used for ${STREAK_MAX} polls with forwarding unhealthy: rebooting to clear hardware buffer"
				sync
				sleep 1
				reboot
				exit 0
			fi
		fi
	else
		streak=0
		busy=0
	fi
	sleep "$INTERVAL"
done
