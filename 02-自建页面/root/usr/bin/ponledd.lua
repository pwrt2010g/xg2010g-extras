#!/usr/bin/lua
-- ponledd.lua —— PON 口指示灯守护
--
-- 硬件（Gemtek XG2010G，实测确认）
--   PON 口旁两个灯孔：
--     孔A = 双色，green:wan(gpio15) + red:wan(gpio16) 共用一根导光柱
--     孔B = 单色绿，green:wan-online(gpio14)
--   全部 ACTIVE LOW、max_brightness=1，即纯开关型，没有 PWM / pattern 触发器。
--
-- 三种模式（/etc/config/ponled 的 mode）
--   signal  模式一，出厂默认
--             孔A：有光 → 绿常亮；丢光 → 红常亮
--             孔B：已注册 → 绿常亮；未注册 → 灭
--   traffic 模式二
--             孔A：同上（与模式一完全一致）
--             aggregate=0  孔B 绑单个接口，交给内核 netdev 触发器（几乎不占 CPU）
--             aggregate=1  孔B 合计所有匹配接口的上下行，本守护自己求和，两档快慢闪
--   traffic_nosig 模式三
--             孔A：不检测光信号，常灭（红绿都不亮）
--             孔B：完全同模式二（aggregate=0 单接口 / aggregate=1 合计）
--   traffic_green 模式四
--             孔A：不检测光信号，绿常亮
--             孔B：完全同模式二（aggregate=0 单接口 / aggregate=1 合计）
--
-- 判定来源（真机验证）
--   光信号   ponctl status --json → line.optical_signal（布尔）
--            退路 line.lifecycle == "operational"
--   已注册   ponctl status --json → registration.mpcp_state == "registered"
--            退路 registration.llid_valid == true
--
-- 为什么孔A 不让内核的 pon0-registration / pon0-los 触发器管？
--   这两个触发器只在「状态翻转的那一瞬间」写一次 brightness，重新挂载触发器
--   不会补当前状态，所以一旦被别的组件碰过就会留下黑灯；而且 pon0-los 丢光时
--   是常亮不是闪烁。这里统一由本守护按 ponctl 的状态自己驱动，行为可预期。

local nixio = require "nixio"
local fs = require "nixio.fs"

local L = "/sys/class/leds/"
local RED = "red:wan"			-- 孔A 红
local GREEN = "green:wan"		-- 孔A 绿
local ONLINE = "green:wan-online"	-- 孔B 绿

-- ---------- 读配置 ----------
local function uci_get(k, d)
	local f = io.popen("uci -q get ponled.main." .. k .. " 2>/dev/null")
	if not f then return d end
	local v = f:read("*l")
	f:close()
	if v == nil or v == "" then return d end
	return v
end

local mode      = uci_get("mode", "signal")
local aggregate = tonumber(uci_get("aggregate", "0")) or 0
local dev       = uci_get("netdev", "pon0")
local pattern   = uci_get("agg_pattern", "pppoe-")
local agg_min   = tonumber(uci_get("agg_min", "1024")) or 1024
local agg_fast  = tonumber(uci_get("agg_fast", "51200")) or 51200
local poll      = tonumber(uci_get("poll", "1000")) or 1000
local interval  = uci_get("interval", "50")
local sample    = tonumber(uci_get("sample", "500")) or 500
local slow_on   = tonumber(uci_get("slow_on", "400")) or 400
local slow_off  = tonumber(uci_get("slow_off", "400")) or 400
local fast_on   = tonumber(uci_get("fast_on", "100")) or 100
local fast_off  = tonumber(uci_get("fast_off", "100")) or 100

if mode ~= "traffic" and mode ~= "traffic_nosig" and mode ~= "traffic_green" then mode = "signal" end
local nosig = (mode == "traffic_nosig" or mode == "traffic_green")
local green_a = (mode == "traffic_green")
local traffic_mode = (mode == "traffic" or nosig)
if poll < 200 then poll = 200 end
if sample < 200 then sample = 200 end
if agg_fast <= agg_min then agg_fast = agg_min * 10 end

-- ---------- 底层 ----------
local function w(path, val)
	local fd = nixio.open(path, "w")
	if not fd then return false end
	fd:write(val)
	fd:close()
	return true
end

local function r(path)
	local f = io.open(path, "r")
	if not f then return nil end
	local v = f:read("*l")
	f:close()
	return v
end

local function read_u64(p)
	local f = io.open(p, "r")
	if not f then return nil end
	local v = f:read("*l")
	f:close()
	return tonumber(v)
end

local function sleep_ms(ms)
	if ms <= 0 then return end
	local s = math.floor(ms / 1000)
	nixio.nanosleep(s, math.floor((ms - s * 1000) * 1000000))
end

local function now_ms()
	local s, us = nixio.gettimeofday()
	return s * 1000 + math.floor(us / 1000)
end

local function log(msg)
	os.execute("logger -t ponledd '" .. msg .. "'")
end

-- ---------- PON 状态 ----------
-- 返回 optical(布尔/nil) registered(布尔/nil)；nil 表示这次没取到，保留上次结论
local function pon_state()
	local f = io.popen("/usr/sbin/ponctl status --json 2>/dev/null")
	if not f then return nil, nil end
	local s = f:read("*a")
	f:close()
	if not s or s == "" then return nil, nil end

	local optical
	local v = s:match('"optical_signal"%s*:%s*(%a+)')
	if v == "true" then optical = true
	elseif v == "false" then optical = false
	else
		local life = s:match('"lifecycle"%s*:%s*"([%w_%-]+)"')
		if life then optical = (life == "operational") end
	end

	local registered
	local st = s:match('"mpcp_state"%s*:%s*"([%w_%-]+)"')
	if st then
		registered = (st == "registered")
	else
		local lv = s:match('"llid_valid"%s*:%s*(%a+)')
		if lv then registered = (lv == "true") end
	end

	return optical, registered
end

-- ---------- 孔B：内核 netdev 触发器（模式二 · 单个接口）----------
local function cur_trig()
	local v = r(L .. ONLINE .. "/trigger") or ""
	return v:match("%[([^%]]+)%]") or v
end

local function iface_exists(d)
	if d == nil or d == "" then return false end
	return fs.access("/sys/class/net/" .. d) ~= nil
end

-- 逐项比对、只在不对时才写，避免每次轮询都重挂触发器把灯闪一下。
-- 接口不存在时（比如 pppoe 掉线重拨中）跳过 device_name，等它出现再写，
-- 否则内核返回 EINVAL 且触发器会留空。
local function apply_netdev()
	if cur_trig() ~= "netdev" then
		w(L .. ONLINE .. "/trigger", "netdev")
	end
	if iface_exists(dev) then
		if (r(L .. ONLINE .. "/device_name") or "") ~= dev then
			w(L .. ONLINE .. "/device_name", dev)
		end
	end
	if (r(L .. ONLINE .. "/tx") or "") ~= "1" then w(L .. ONLINE .. "/tx", "1") end
	if (r(L .. ONLINE .. "/rx") or "") ~= "1" then w(L .. ONLINE .. "/rx", "1") end
	if (r(L .. ONLINE .. "/link") or "") ~= "0" then w(L .. ONLINE .. "/link", "0") end
	if (r(L .. ONLINE .. "/interval") or "") ~= interval then
		w(L .. ONLINE .. "/interval", interval)
	end
end

-- ---------- 孔B：合计所有匹配接口（模式二 · 合计）----------
local function agg_sum()
	local rx, tx, n = 0, 0, 0
	local ok, iter = pcall(fs.dir, "/sys/class/net")
	if ok and iter then
		local plen = #pattern
		for name in iter do
			if plen == 0 or name:sub(1, plen) == pattern then
				local a = read_u64("/sys/class/net/" .. name .. "/statistics/rx_bytes")
				local b = read_u64("/sys/class/net/" .. name .. "/statistics/tx_bytes")
				if a then rx = rx + a; n = n + 1 end
				if b then tx = tx + b end
			end
		end
	end
	return rx, tx, n
end

-- ---------- 接管孔A ----------
w(L .. RED .. "/trigger", "none")
w(L .. GREEN .. "/trigger", "none")

local FD_R = nixio.open(L .. RED .. "/brightness", "w")
local FD_G = nixio.open(L .. GREEN .. "/brightness", "w")

local last_r, last_g, last_b = "-1", "-1", "-1"

local function ledA(rv, gv)
	if rv ~= last_r then
		if FD_R then FD_R:seek(0, "set"); FD_R:write(rv) end
		last_r = rv
	end
	if gv ~= last_g then
		if FD_G then FD_G:seek(0, "set"); FD_G:write(gv) end
		last_g = gv
	end
end

-- ---------- 孔B 初始化 ----------
local kernel_b = (traffic_mode and aggregate ~= 1)
local FD_B

if kernel_b then
	apply_netdev()
else
	w(L .. ONLINE .. "/trigger", "none")
	FD_B = nixio.open(L .. ONLINE .. "/brightness", "w")
end

local function ledB(v)
	if not FD_B then return end
	if v ~= last_b then
		FD_B:seek(0, "set"); FD_B:write(v)
		last_b = v
	end
end

-- ---------- 主循环 ----------
local optical, registered = true, false
local next_poll = 0
local next_sample = 0
local next_netdev = 0
local rate = 0
local s_rx, s_tx, s_t = nil, nil, 0
local last_optical, last_reg, last_zone

local tick = 250
if traffic_mode and aggregate == 1 then tick = 50 end

log(string.format("started: mode=%s agg=%d dev=%s pattern=%s poll=%d sample=%d tick=%d",
	mode, aggregate, dev, pattern, poll, sample, tick))

while true do
	local now = now_ms()

	-- 1. 光信号 / 注册状态刷新（模式三不检测光信号，连 ponctl 都不调）
	if now >= next_poll then
		if not nosig then
			local sig, reg = pon_state()
			if sig ~= nil then optical = sig end
			if reg ~= nil then registered = reg end

			if optical ~= last_optical then
				log(optical and "optical OK -> hole A green solid"
				             or "optical LOST -> hole A red solid")
				last_optical = optical
			end
			if mode == "signal" and registered ~= last_reg then
				log(registered and "registered -> hole B green"
				                or "not registered -> hole B off")
				last_reg = registered
			end
		end
		next_poll = now + poll
	end

	-- 2. 孔A：有光绿常亮 / 丢光红常亮；模式三常灭；模式四常绿（均不检测光信号）
	if mode == "traffic_nosig" then
		ledA("0", "0")
	elseif green_a then
		ledA("0", "1")
	elseif optical then
		ledA("0", "1")
	else
		ledA("1", "0")
	end

	-- 3. 孔B
	if mode == "signal" then
		ledB(registered and "1" or "0")

	elseif aggregate == 1 then
		if now >= next_sample then
			local rx, tx, n = agg_sum()
			-- 计数器归零（拨号重拨）时增量为负，这一帧作废
			if s_rx and rx >= s_rx and tx >= s_tx then
				local dt = (now - s_t) / 1000
				if dt > 0 then rate = ((rx - s_rx) + (tx - s_tx)) / dt end
			else
				rate = 0
			end
			s_rx, s_tx, s_t = rx, tx, now
			next_sample = now + sample

			local zone = (rate < agg_min) and "idle"
			          or (rate < agg_fast) and "slow" or "fast"
			if zone ~= last_zone then
				log(string.format("traffic %.0f B/s (%d iface) -> hole B %s",
					rate, n, zone))
				last_zone = zone
			end
		end

		if rate < agg_min then
			ledB("0")
		else
			local on_ms, off_ms
			if rate >= agg_fast then on_ms, off_ms = fast_on, fast_off
			else on_ms, off_ms = slow_on, slow_off end
			local cyc = on_ms + off_ms
			if cyc < 40 then cyc = 40 end
			ledB((now % cyc) < on_ms and "1" or "0")
		end

	else
		-- 模式二 · 单个接口：孔B 交内核触发器，这里只做看护。
		-- 5 秒一次（原 30 秒太慢，pppoe 掉线重拨后要等很久才恢复）。
		if now >= next_netdev then
			apply_netdev()
			next_netdev = now + 5000
		end
	end

	sleep_ms(tick)
end
