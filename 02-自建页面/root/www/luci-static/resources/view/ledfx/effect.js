'use strict';
'require view';
'require rpc';
'require ui';

var callGetStatus = rpc.declare({
	object: 'luci.ledfx',
	method: 'getStatus',
	expect: {}
});

var callSetEffect = rpc.declare({
	object: 'luci.ledfx',
	method: 'setEffect',
	params: [ 'mode', 'speed', 'color' ],
	expect: {}
});

// 15 种可辨识颜色：bit0=R bit1=G bit2=B bit3=W
var COLORS = [
	{ v: 1,  n: '红',       c: '#E24B4A' },
	{ v: 3,  n: '黄',       c: '#EF9F27' },
	{ v: 2,  n: '绿',       c: '#639922' },
	{ v: 6,  n: '青',       c: '#1D9E75' },
	{ v: 4,  n: '蓝',       c: '#378ADD' },
	{ v: 5,  n: '紫',       c: '#7F77DD' },
	{ v: 8,  n: '白',       c: '#F1EFE8' },
	{ v: 11, n: '暖白',     c: '#FAC775' },
	{ v: 14, n: '冰蓝白',   c: '#9FE1CB' },
	{ v: 12, n: '冰蓝',     c: '#B5D4F4' },
	{ v: 7,  n: '三色白',   c: '#D3D1C7' },
	{ v: 15, n: '全亮',     c: '#FFFFFF' },
	{ v: 13, n: '薰衣草白', c: '#ED93B1' },
	{ v: 10, n: '绿白',     c: '#C0DD97' },
	{ v: 9,  n: '粉白',     c: '#F4C0D1' }
];

var SPEED_TEXT = {
	rainbow: { fast: '每色停留 150 ms，整轮约 2.3 s', mid: '每色停留 400 ms，整轮约 6 s', slow: '每色停留 1000 ms，整轮约 15 s' },
	strobe:  { fast: '12 Hz，每色闪 3 下',            mid: '5 Hz，每色闪 3 下',          slow: '2 Hz，每色闪 3 下' },
	fade:    { fast: '每次过渡 0.3 s，整轮约 4.5 s',  mid: '每次过渡 0.8 s，整轮约 12 s', slow: '每次过渡 2 s，整轮约 30 s' },
	hue:     { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	hue85:   { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	hue25:   { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	hue50:   { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	hue75:   { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	hue100:  { fast: '整轮 4 s，0°→360° 连续扫描',   mid: '整轮 8 s，0°→360° 连续扫描',  slow: '整轮 20 s，0°→360° 连续扫描' },
	breath:  { fast: '一呼一吸 2 s', mid: '一呼一吸 4 s', slow: '一呼一吸 8 s' },
	breathhue: { fast: '一呼一吸 4 s，同时转完一圈色环', mid: '一呼一吸 8 s，同时转完一圈色环', slow: '一呼一吸 20 s，同时转完一圈色环' },
	fire:    { fast: '火苗快速窜动', mid: '火苗中速窜动', slow: '火苗缓慢窜动' },
	night:   { fast: '暗光一呼一吸 8 s', mid: '暗光一呼一吸 16 s', slow: '暗光一呼一吸 30 s' }
};

var SCENE_NAME = {
	rainbow: '彩虹', strobe: '爆闪', fade: '渐变',
	hue: '渐变无白', hue85: '渐变饱和度85%',
	hue25: '渐变饱和度100%白25%', hue50: '渐变饱和度100%白50%', hue75: '渐变饱和度100%白75%',
	hue100: '渐变饱和度100%白100%',
	breath: '呼吸', breathhue: '呼吸 · 全部颜色', fire: '火焰', night: '夜间',
	off: '关灯'
};

// 六种色相扫描的区别：白灯怎么参与
var SCENE_DESC = {
	hue:   '饱和度 100%，白灯关闭，颜色最浓、亮度最低',
	hue85: '饱和度 85%，白灯承担约 15% 亮度，更亮但略发白',
	hue25: '饱和度 100%，白灯额外恒定 25%，稍亮、轻微发白',
	hue50: '饱和度 100%，白灯额外恒定 50%，明显发白',
	hue75: '饱和度 100%，白灯额外恒定 75%，很亮、接近白光',
	hue100: '饱和度 100%，白灯全程满亮，白光基本盖过色相',
	breath: '整体亮度走余弦曲线起伏，两端最慢，最像呼吸',
	breathhue: '亮度起伏的同时色相走完一整圈，亮度下限 20%，暗处也看得出颜色',
	fire:   '橙红为主、黄绿跳动，随机窜动的火苗',
	night:  '亮度上限压到约 15% 的极慢呼吸，若有若无，不刺眼'
};

// 下拉框里的序号，和 circled() 生成的带圈数字一一对应。
// 顺序：①②③ 彩虹/爆闪/渐变 → ④⑤⑥⑦⑧⑨ 六色相扫描 → ⑩ 火焰 → ⑪ 夜间
//       → ⑫..㉖ 15 色单色呼吸 → ㉗ 呼吸全部颜色
//       → ㉘..㊧ 15 色长亮 → ㊨ 关灯
var SCENE_IDX = {
	rainbow: 0, strobe: 1, fade: 2,
	hue: 3, hue85: 4, hue25: 5, hue50: 6, hue75: 7, hue100: 8,
	fire: 9, night: 10, breathhue: 26
};
var BREATH_BASE = 11;   // 15 种单色呼吸从第 12 项开始
var SOLID_BASE = 27;    // 15 色长亮从第 28 项开始
var WHITE_IDX = 42;     // 白常亮单独提一个入口，放在关灯前面
var OFF_IDX = 43;       // 关灯是第 44 项

var HUE_SPECTRUM = 'conic-gradient(#E24B4A,#EF9F27,#639922,#1D9E75,#378ADD,#7F77DD,#E24B4A)';

// 带圈数字 ①..⑳ 在 U+2460..U+2473（只到 20），
// 21 以后要用 CJK 兼容区的 ㉑..㊿（U+3251 起），否则会跳到 ⑴ ⑵ 那种括号数字。
function circled(i) {
	return String.fromCharCode(i < 20 ? (0x2460 + i) : (0x3251 + i - 20));
}

function colorOf(v) {
	for (var i = 0; i < COLORS.length; i++) if (COLORS[i].v === parseInt(v)) return COLORS[i];
	return null;
}

var HUE_ORDER = [ 'hue', 'hue85', 'hue25', 'hue50', 'hue75', 'hue100' ];

// 需要速度的：轮转/爆闪/淡化/色相扫描/呼吸/火焰/夜间。
// 只有单色长亮和关灯是纯静态，速度对它们没意义。
function isDynamic(m) {
	return (m === 'rainbow' || m === 'strobe' || m === 'fade' || isHue(m) ||
		m === 'breath' || m === 'breathhue' || m === 'fire' || m === 'night');
}

function isHue(m) {
	return HUE_ORDER.indexOf(m) >= 0;
}

return view.extend({
	load: function () {
		return L.resolveDefault(callGetStatus(), { mode: 'off', speed: 'mid', color: '3' });
	},

	render: function (s) {
		var mode = s.mode || 'off';
		var speed = s.speed || 'mid';
		var color = s.color || '3';
		// 下拉框的 value 不一定等于 mode：solid / breath / night 都要带上颜色后缀，
		// 否则 sel.value 匹配不到任何 option，会变成空串，后面 SPEED_TEXT[''] 直接崩。
		var sceneVal;
		if (mode === 'solid') sceneVal = 'solid:' + color;
		else if (mode === 'breath' || mode === 'night') sceneVal = mode + ':' + color;
		else sceneVal = mode;

		var opts = [
			E('option', { value: 'rainbow' }, circled(0) + ' 彩虹 · 15 色依次轮转'),
			E('option', { value: 'strobe' }, circled(1) + ' 爆闪 · 15 色高频爆闪'),
			E('option', { value: 'fade' }, circled(2) + ' 渐变 · 亮度平滑过渡')
		];
		// ④⑤⑥⑦⑧⑨：六种色相扫描，按白灯参与度递增
		[ 'hue', 'hue85', 'hue25', 'hue50', 'hue75', 'hue100' ].forEach(function (m) {
			opts.push(E('option', { value: m },
				circled(SCENE_IDX[m]) + ' ' + SCENE_NAME[m] + ' · 色相 0°→360° 扫描'));
		});
		// ⑩ 火焰 · ⑪ 夜间
		opts.push(E('option', { value: 'fire' }, circled(9) + ' 火焰 · 橙红火苗窜动'));
		opts.push(E('option', { value: 'night:11' }, circled(10) + ' 夜间 · 暖白微光常亮'));
		// ⑫..㉖：15 种单色呼吸
		for (var i2 = 0; i2 < COLORS.length; i2++) {
			opts.push(E('option', { value: 'breath:' + COLORS[i2].v },
				circled(BREATH_BASE + i2) + ' 呼吸 · ' + COLORS[i2].n + '光缓慢起伏'));
		}
		// ㉗ 呼吸全部颜色
		opts.push(E('option', { value: 'breathhue' },
			circled(SCENE_IDX.breathhue) + ' 呼吸 · 全部颜色轮转起伏'));
		// ㉘..㊧：15 种单色长亮
		for (var i = 0; i < COLORS.length; i++) {
			opts.push(E('option', { value: 'solid:' + COLORS[i].v },
				circled(SOLID_BASE + i) + ' ' + COLORS[i].n + ' · 长亮'));
		}
		// ㊨ 白常亮：和 15 色里的"白"是同一种灯效，单提出来方便直接选
		opts.push(E('option', { value: 'white' }, circled(WHITE_IDX) + ' 白常亮'));
		opts.push(E('option', { value: 'off' }, circled(OFF_IDX) + ' 关灯'));

		var sel = E('select', { 'class': 'cbi-input-select', 'style': 'width:100%;max-width:440px' }, opts);

		// 兜底：uci 里可能存着当前页面不认识的 mode（比如升级前留下的旧值、
		// 或者 color 不在 15 色里导致 'breath:99' 拼不出来）。匹配不到就退回第一项。
		// 注意 option 元素要用 DOM 的 .value，不能写 .attrs.value ——
		// LuCI 的 E() 返回的是真实 DOM 节点，它没有 attrs 这个自定义属性。
		var vals = opts.map(function (o) { return o.value; });
		if (vals.indexOf(sceneVal) < 0) sceneVal = vals[0];
		sel.value = sceneVal;

		var dot = E('span', {
			'style': 'display:inline-block;width:14px;height:14px;border-radius:50%;' +
				'border:1px solid var(--border-color-medium,#d0d0d0);vertical-align:-2px'
		});
		var nameEl = E('span', { 'style': 'font-weight:600' });
		var descEl = E('span', { 'style': 'font-size:12px;color:var(--text-color-medium,#666)' });

		var radios = [];
		var speedRow = E('div', { 'style': 'display:flex;gap:8px;max-width:440px' });
		var SPEEDS = [ [ 'fast', '快' ], [ 'mid', '中' ], [ 'slow', '慢' ] ];
		SPEEDS.forEach(function (sp) {
			var r = E('input', { type: 'radio', name: 'ledfx_speed', value: sp[0] });
			r.checked = (sp[0] === speed);
			radios.push(r);
			speedRow.appendChild(E('label', {
				'style': 'flex:1;display:flex;align-items:center;justify-content:center;gap:6px;' +
					'padding:8px 0;border:1px solid var(--border-color-medium,#d0d0d0);border-radius:6px;cursor:pointer'
			}, [ r, E('span', {}, sp[1]) ]));
		});

		function curSpeed() {
			for (var i = 0; i < radios.length; i++) if (radios[i].checked) return radios[i].value;
			return 'mid';
		}

		function setSpeedEnabled(on) {
			radios.forEach(function (r) {
				r.disabled = !on;
				r.parentNode.style.opacity = on ? '1' : '.45';
			});
		}

		// 任何未知 mode 都不能让 refresh 抛异常，否则整页白屏
		function speedDesc(m) {
			var t = SPEED_TEXT[m];
			return (t && t[curSpeed()]) ? t[curSpeed()] : '';
		}

		function refresh() {
			var v = sel.value || '';
			var m, c, idx = null;
			if (v === 'off') { m = 'off'; c = color; }
			else if (v.indexOf('solid:') === 0) { m = 'solid'; c = v.slice(6); }
			else if (v === 'white') { m = 'solid'; c = '8'; idx = WHITE_IDX; }
			else if (v.indexOf('breath:') === 0) { m = 'breath'; c = v.slice(7); }
			else if (v.indexOf('night:') === 0) { m = 'night'; c = v.slice(6); }
			else { m = v; c = color; }

			var dyn = isDynamic(m);
			setSpeedEnabled(dyn);

			if (m === 'solid') {
				var co = colorOf(c);
				dot.style.background = co ? co.c : '#2C2C2A';
				nameEl.textContent = circled(idx !== null ? idx : (SOLID_BASE + COLORS.indexOf(co))) +
					' ' + (co ? co.n : '单色') + ' · 长亮';
				descEl.textContent = '4 路常亮组合，速度对该场景无意义';
			} else if (m === 'off') {
				dot.style.background = '#2C2C2A';
				nameEl.textContent = circled(OFF_IDX) + ' 关灯';
				descEl.textContent = '4 路全部熄灭，速度对该场景无意义';
			} else if (m === 'breath') {
				var bc = colorOf(c);
				dot.style.background = bc ? bc.c : '#888780';
				var bi = COLORS.indexOf(bc);
				nameEl.textContent = circled(bi >= 0 ? BREATH_BASE + bi : BREATH_BASE) +
					' 呼吸 · ' + (bc ? bc.n : '单色') + '光缓慢起伏';
				descEl.textContent = SCENE_DESC[m] + ' · ' + speedDesc(m);
			} else if (m === 'breathhue') {
				dot.style.background = HUE_SPECTRUM;
				nameEl.textContent = circled(SCENE_IDX.breathhue) + ' ' + SCENE_NAME[m];
				descEl.textContent = SCENE_DESC[m] + ' · ' + speedDesc(m);
			} else if (m === 'fire' || m === 'night') {
				var cc = colorOf(c);
				dot.style.background = (m === 'fire') ? '#D85A30' : (cc ? cc.c : '#888780');
				nameEl.textContent = circled(SCENE_IDX[m]) + ' ' + SCENE_NAME[m] +
					((m !== 'fire' && cc) ? ' · ' + cc.n : '');
				descEl.textContent = SCENE_DESC[m] + ' · ' + speedDesc(m);
			} else if (isHue(m)) {
				dot.style.background = HUE_SPECTRUM;
				nameEl.textContent = circled(SCENE_IDX[m]) + ' ' + SCENE_NAME[m];
				descEl.textContent = SCENE_DESC[m] + ' · ' + speedDesc(m);
			} else {
				// 走到这里说明是 ①②③ 这类固定编号的场景；万一 m 完全不认识，
				// 也要能正常渲染并提示，绝对不能让整个页面抛异常
				var ui = (SCENE_IDX[m] !== undefined) ? SCENE_IDX[m] : 0;
				var un = SCENE_NAME[m] || (m ? m : '未知');
				dot.style.background = (m === 'fade') ? '#7F77DD' : (m === 'strobe' ? '#F1EFE8' : '#E24B4A');
				nameEl.textContent = circled(ui) + ' ' + un + (SCENE_NAME[m] ? '' : '（未知灯效）');
				descEl.textContent = speedDesc(m);
			}
			return { m: m, c: c };
		}

		function commit() {
			var st = refresh();
			sel.disabled = true;
			return callSetEffect(st.m, curSpeed(), st.c).then(function (r) {
				if (r && r.error) {
					ui.addNotification(null, E('p', {}, _('Error: %s').format(r.error)), 'error');
				}
			}).catch(function (e) {
				ui.addNotification(null, E('p', {}, _('Could not apply the effect: %s').format(e.message)), 'error');
			}).then(function () {
				sel.disabled = false;
			});
		}

		sel.addEventListener('change', commit);
		radios.forEach(function (r) { r.addEventListener('change', commit); });

		refresh();

		return E('div', {}, [
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('LED 灯效控制器')),
				E('p', {}, _('控制机身主状态灯（红 / 绿 / 蓝 / 白）。PON 与 LAN 网口灯不受影响。')),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('灯效场景')),
					E('div', { 'class': 'cbi-value-field' }, sel)
				]),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('速度')),
					E('div', { 'class': 'cbi-value-field' }, speedRow)
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('当前状态')),
				E('div', { 'style': 'display:flex;align-items:center;gap:10px;margin-bottom:6px' },
					[ dot, nameEl, descEl ]),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#666)' },
					_('设置保存在 /etc/config/ledfx，开机由守护进程自动恢复。'))
			])
		]);
	}
});
