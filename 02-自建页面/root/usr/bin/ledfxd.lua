#!/usr/bin/lua
-- ledfxd.lua — 主状态灯（red/green/blue/white:status）灯效守护进程
--
-- 用法: ledfxd.lua <mode> <speed> [mask]
--   mode  : rainbow | strobe | fade | hue | hue85 | hue25 | hue50 | hue75 | hue100
--         | breath | fire | night | solid | off
--     breath            呼吸：指定颜色的整体亮度缓慢起伏（0→满→0）
--     breathhue         全色呼吸：亮度起伏的同时色相走完一整圈
--                       （亮度下限压到 20%，否则暗到看不见颜色就没有"全色"的意义了）
--     fire              火焰：橙红黄三路随机抖动，模拟火苗
--     night             夜间：指定颜色的低亮度缓慢呼吸，上限约 15%
--                       （纯静态的常亮用不上快中慢，所以做成极慢的暗光呼吸，
--                         跟 breath 的区别是亮度天花板低得多、周期长得多）
--     rainbow / strobe  15 色轮转、爆闪
--     fade              15 色亮度交叉淡化
--     hue               色相扫描 · 无白（饱和 100%，白灯关闭）
--     hue85             色相扫描 · 饱和度 85%（白灯承担约 15% 亮度）
--     hue25 / hue50 / hue75 / hue100
--                       色相扫描 · 饱和度 100% + 白灯额外恒定 25% / 50% / 75% / 100%
--     solid             单色长亮   off 关灯
--   speed : fast | mid | slow
--   mask  : solid 模式下的 15 色掩码 1..15（bit0=R bit1=G bit2=B bit3=W）
--
-- 只操作 4 个 *:status 灯，不碰 PON / WAN / LAN 网口灯。
-- 调光靠 nixio.nanosleep 做 240Hz 软 PWM（内核 HZ=100，ledtrig-timer 只能到 50Hz
-- 且只有 3 级亮度，做不出平滑渐变，所以这里全部用用户态软 PWM）。

local nixio = require "nixio"

local LED_PATH = {
	R = "/sys/class/leds/red:status/brightness",
	G = "/sys/class/leds/green:status/brightness",
	B = "/sys/class/leds/blue:status/brightness",
	W = "/sys/class/leds/white:status/brightness",
}
local TRIG_PATH = {
	R = "/sys/class/leds/red:status/trigger",
	G = "/sys/class/leds/green:status/trigger",
	B = "/sys/class/leds/blue:status/trigger",
	W = "/sys/class/leds/white:status/trigger",
}
local ORDER = { "R", "G", "B", "W" }

-- 软 PWM 参数：周期 4200us ≈ 238Hz，远高于人眼闪烁融合频率
local PWM_PERIOD_US = 4200
local LEVELS = 20
local LEVEL_MAX = LEVELS

-- 15 种可辨识颜色（去掉全灭），按视觉上的彩虹顺序排列
local COLORS = {
	{ m = 0x1, n = "红" },
	{ m = 0x3, n = "黄" },
	{ m = 0x2, n = "绿" },
	{ m = 0x6, n = "青" },
	{ m = 0x4, n = "蓝" },
	{ m = 0x5, n = "紫" },
	{ m = 0x8, n = "白" },
	{ m = 0xB, n = "暖白" },
	{ m = 0xE, n = "冰蓝白" },
	{ m = 0xC, n = "冰蓝" },
	{ m = 0x7, n = "三色白" },
	{ m = 0xF, n = "全亮" },
	{ m = 0xD, n = "薰衣草白" },
	{ m = 0xA, n = "绿白" },
	{ m = 0x9, n = "粉白" },
}

local function sleep_ms(ms)
	if ms <= 0 then return end
	local s = math.floor(ms / 1000)
	local us = math.floor((ms - s * 1000) * 1000)
	nixio.nanosleep(s, us * 1000)
end

local function sleep_us(us)
	if us <= 0 then return end
	local s = math.floor(us / 1000000)
	nixio.nanosleep(s, (us - s * 1000000) * 1000)
end

local function write_file(path, val)
	local fd = nixio.open(path, "w")
	if not fd then return false end
	fd:write(val)
	fd:close()
	return true
end

function bitat(mask, idx)
	return math.floor(mask / math.pow(2, idx)) % 2
end

-- brightness 句柄常开复用：sysfs 支持 seek(0) 后重写，实测 5.9us/次，
-- 比每次 open+write+close（25us/次）快 4 倍多。PWM 每秒要写几百次，
-- 这个差别直接决定 CPU 占用（fade 模式 5% → 1%）。
local FD = {}

local function open_leds()
	for _, k in ipairs(ORDER) do
		if not FD[k] then
			FD[k] = nixio.open(LED_PATH[k], "w")
		end
	end
end

-- 让 4 个灯脱离任何 trigger，交给本进程控制
local function grab()
	for _, k in ipairs(ORDER) do
		write_file(TRIG_PATH[k], "none")
	end
	open_leds()
end

local function setled(k, on)
	local fd = FD[k]
	if not fd then
		fd = nixio.open(LED_PATH[k], "w")
		FD[k] = fd
	end
	if fd then
		fd:seek(0, "set")
		fd:write(on and "1" or "0")
	end
end

-- 直接开关，不做调光
local function setmask(mask)
	for i, k in ipairs(ORDER) do
		setled(k, bitat(mask, i - 1) == 1)
	end
end

-- 一个 PWM 周期：lv 表里每路的亮度等级 0..LEVELS
local function pwm_cycle(lv)
	local events = {}
	for _, k in ipairs(ORDER) do
		local level = lv[k] or 0
		if level >= LEVEL_MAX then
			setled(k, true)
		elseif level <= 0 then
			setled(k, false)
		else
			setled(k, true)
			local on_us = math.floor(level * PWM_PERIOD_US / LEVELS)
			if on_us > 0 then
				table.insert(events, { t = on_us, k = k })
			else
				setled(k, false)
			end
		end
	end
	table.sort(events, function(a, b) return a.t < b.t end)
	local prev = 0
	for _, e in ipairs(events) do
		if e.t > prev then sleep_us(e.t - prev) end
		setled(e.k, false)
		prev = e.t
	end
	if PWM_PERIOD_US > prev then sleep_us(PWM_PERIOD_US - prev) end
end

-- 从颜色 a 交叉淡化到颜色 b，耗时 ms 毫秒
local function cross_fade(a, b, ms)
	local steps = math.max(1, math.floor(ms * 1000 / PWM_PERIOD_US))
	for s = 0, steps do
		local t = s / steps
		local lv = {}
		for i, k in ipairs(ORDER) do
			local va = bitat(a, i - 1)
			local vb = bitat(b, i - 1)
			if va == vb then
				lv[k] = va == 1 and LEVEL_MAX or 0
			elseif va == 0 then
				lv[k] = math.floor(t * LEVEL_MAX + 0.5)
			else
				lv[k] = math.floor((1 - t) * LEVEL_MAX + 0.5)
			end
		end
		pwm_cycle(lv)
	end
end

-- HSV 色相 -> RGB + 白灯分量
--   返回 r/g/b/w 均 0..1。先按满饱和算出 RGB，再把三路公共分量 mn 分给白灯，
--   这样总光通量恒为 1.0，只是把"白"从 RGB 混光里挪到独立白灯上。
local function hsv2rgbw(h, s)
	local c = s
	local m = 1 - s
	local hp = (h % 360) / 60
	local x = c * (1 - math.abs((hp % 2) - 1))
	local r, g, b
	if hp < 1 then      r, g, b = c, x, 0
	elseif hp < 2 then  r, g, b = x, c, 0
	elseif hp < 3 then  r, g, b = 0, c, x
	elseif hp < 4 then  r, g, b = 0, x, c
	elseif hp < 5 then  r, g, b = x, 0, c
	else                r, g, b = c, 0, x end
	r, g, b = r + m, g + m, b + m
	local mn = math.min(r, g, b)
	return r - mn, g - mn, b - mn, mn
end

-- 色相角度 -> 4 路亮度等级表
--   s     饱和度
--   wfix  给白灯一个固定值（叠加式，总光通量会 > 1）；nil 表示用提取式结果
local function hue_levels(h, s, wfix)
	local r, g, b, w = hsv2rgbw(h, s)
	if wfix then w = wfix end
	return {
		R = math.floor(r * LEVELS + 0.5),
		G = math.floor(g * LEVELS + 0.5),
		B = math.floor(b * LEVELS + 0.5),
		W = math.floor(w * LEVELS + 0.5),
	}
end

-- 六个色相扫描档位的配方。按"白灯参与度"从 0 到 100% 递增排列，
-- 和面板下拉框里的 ④⑤⑥⑦⑧⑨ 顺序一致。
local HUE_MODES = {
	hue    = { s = 1.0,  wfix = nil   },  -- 无白：S=1 时公共分量天然为 0
	hue85  = { s = 0.85, wfix = nil   },  -- 饱和度 85%：白灯承担约 15%
	hue25  = { s = 1.0,  wfix = 0.25  },  -- 饱和 100% + 白灯额外 25%（叠加）
	hue50  = { s = 1.0,  wfix = 0.5   },  -- 饱和 100% + 白灯额外 50%
	hue75  = { s = 1.0,  wfix = 0.75  },  -- 饱和 100% + 白灯额外 75%
	hue100 = { s = 1.0,  wfix = 1.0   },  -- 饱和 100% + 白灯全亮（几乎白光淹没色彩）
}

local SPEED = {
	rainbow = { fast = 150,  mid = 400,  slow = 1000  },  -- 每色停留 ms
	strobe  = { fast = 12,   mid = 5,    slow = 2     },  -- 闪烁频率 Hz
	fade    = { fast = 300,  mid = 800,  slow = 2000  },  -- 每次过渡 ms
	hue     = { fast = 4000, mid = 8000, slow = 20000 },  -- 整轮 0°→360° ms
	hue85   = { fast = 4000, mid = 8000, slow = 20000 },
	hue25   = { fast = 4000, mid = 8000, slow = 20000 },
	hue50   = { fast = 4000, mid = 8000, slow = 20000 },
	hue75   = { fast = 4000, mid = 8000, slow = 20000 },
	hue100  = { fast = 4000, mid = 8000, slow = 20000 },
	breath  = { fast = 2000, mid = 4000, slow = 8000 },  -- 一个完整呼吸周期 ms
	fire    = { fast = 60,   mid = 150,  slow = 400  },  -- 换一次随机目标的间隔 ms
	night   = { fast = 8000, mid = 16000, slow = 30000 },  -- 暗光呼吸周期 ms
	breathhue = { fast = 4000, mid = 8000, slow = 20000 },  -- 一呼一吸走完一圈色环
}

-- 夜间档的亮度天花板：3/20 ≈ 15%，看得见但不刺眼
local NIGHT_LEVEL = 3
-- 全色呼吸的亮度下限，避免暗到看不出颜色
local BREATH_HUE_FLOOR = 0.2

local mode = arg[1] or "off"
local spd = arg[2] or "mid"
local argmask = tonumber(arg[3] or "0") or 0
if argmask < 0 then argmask = 0 end
if argmask > 15 then argmask = 15 end

-- 速度值兜底：mode 或 speed 传了非法值时退回中间档，避免 sleep(nil) 崩掉
local fallback = {
	rainbow = 400, strobe = 5, fade = 800,
	hue = 8000, hue85 = 8000, hue25 = 8000, hue50 = 8000, hue75 = 8000, hue100 = 8000,
	breath = 4000, fire = 150, night = 16000, breathhue = 8000,
}
local v = nil
if SPEED[mode] then v = SPEED[mode][spd] end
if v == nil then v = fallback[mode] or 400 end

grab()

if mode == "rainbow" then
	while true do
		for _, c in ipairs(COLORS) do
			setmask(c.m)
			sleep_ms(v)
		end
	end

elseif mode == "strobe" then
	-- 每个颜色闪 3 下再换下一个颜色
	local half = 1000 / v / 2
	while true do
		for _, c in ipairs(COLORS) do
			for i = 1, 3 do
				setmask(c.m)
				sleep_ms(half)
				setmask(0)
				sleep_ms(half)
			end
		end
	end

elseif mode == "fade" then
	while true do
		for i = 1, #COLORS do
			local a = COLORS[i].m
			local b = COLORS[(i % #COLORS) + 1].m
			cross_fade(a, b, v)
		end
	end

elseif HUE_MODES[mode] then
	-- 色相扫描：0°→360° 连续走，一个 PWM 周期前进一小步
	local cfg = HUE_MODES[mode]
	local steps = math.max(1, math.floor(v * 1000 / PWM_PERIOD_US))
	local i = 0
	while true do
		local h = ((i % steps) / steps) * 360
		pwm_cycle(hue_levels(h, cfg.s, cfg.wfix))
		i = i + 1
	end

elseif mode == "breath" then
	-- 整体亮度走一条余弦曲线：0 → 满 → 0，两端变化最慢，最像呼吸
	local steps = math.max(2, math.floor(v * 1000 / PWM_PERIOD_US))
	local i = 0
	while true do
		local t = (i % steps) / steps
		local k = (1 - math.cos(2 * math.pi * t)) / 2
		local lv = {}
		for j, kk in ipairs(ORDER) do
			lv[kk] = (bitat(argmask, j - 1) == 1) and math.floor(k * LEVELS + 0.5) or 0
		end
		pwm_cycle(lv)
		i = i + 1
	end

elseif mode == "breathhue" then
	-- 亮度走余弦，色相同时线性扫过 360°，一个周期下来颜色转一圈。
	-- 亮度乘在色相结果上，所以暗处颜色变淡但不消失。
	local steps = math.max(2, math.floor(v * 1000 / PWM_PERIOD_US))
	local i = 0
	while true do
		local t = (i % steps) / steps
		local k = (1 - math.cos(2 * math.pi * t)) / 2
		local amp = BREATH_HUE_FLOOR + (1 - BREATH_HUE_FLOOR) * k
		local lv = hue_levels(t * 360, 1.0, nil)
		for _, kk in ipairs(ORDER) do
			lv[kk] = math.floor(lv[kk] * amp + 0.5)
		end
		pwm_cycle(lv)
		i = i + 1
	end

elseif mode == "fire" then
	-- 火苗：给 R/G/B/W 各设一个随机目标，当前值一阶跟随过去。
	-- 直接跳变会像坏掉的霓虹灯，跟随系数 0.25 让它有"窜动"的粘滞感。
	math.randomseed(os.time() + math.floor(v))
	local cur = { R = LEVELS, G = LEVELS * 0.4, B = 0, W = 0 }
	local tgt = { R = LEVELS, G = LEVELS * 0.4, B = 0, W = 0 }
	local hold = math.max(1, math.floor(v * 1000 / PWM_PERIOD_US))
	local i = 0
	while true do
		if (i % hold) == 0 then
			tgt.R = LEVELS * (0.65 + math.random() * 0.35)
			tgt.G = LEVELS * (0.15 + math.random() * 0.35)
			tgt.B = LEVELS * (math.random() * 0.08)
			tgt.W = LEVELS * (math.random() * 0.12)
		end
		local lv = {}
		for _, kk in ipairs(ORDER) do
			cur[kk] = cur[kk] + (tgt[kk] - cur[kk]) * 0.25
			lv[kk] = math.floor(cur[kk] + 0.5)
		end
		pwm_cycle(lv)
		i = i + 1
	end

elseif mode == "night" then
	-- 低亮度缓慢呼吸：曲线和 breath 一样，但天花板压到 NIGHT_LEVEL（约 15%）。
	-- 周期拉到 8/16/30 秒，是"待机时若有若无"的观感，不是明显的一呼一吸。
	local steps = math.max(2, math.floor(v * 1000 / PWM_PERIOD_US))
	local i = 0
	while true do
		local t = (i % steps) / steps
		local k = (1 - math.cos(2 * math.pi * t)) / 2
		local lv = {}
		for j, kk in ipairs(ORDER) do
			lv[kk] = (bitat(argmask, j - 1) == 1) and math.floor(k * NIGHT_LEVEL + 0.5) or 0
		end
		pwm_cycle(lv)
		i = i + 1
	end

elseif mode == "solid" then
	setmask(argmask)
	while true do sleep_ms(5000) end

else
	setmask(0)
	while true do sleep_ms(5000) end
end
