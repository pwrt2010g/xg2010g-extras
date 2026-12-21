# SPDX-License-Identifier: GPL-2.0-only
# Included by sysupgrade for standard, -c and -o backups, even with -u.
naoki66_proxy_config_files() {
	/usr/libexec/naoki66-proxy-preserve list >> "$1" || return 1
	sort -u "$1" > "$1.proxy" && mv "$1.proxy" "$1"
}

sysupgrade_init_conffiles="$sysupgrade_init_conffiles naoki66_proxy_config_files"
