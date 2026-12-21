'use strict';
'require view';
'require rpc';
'require ui';

var callGetBoot = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'getOverclockBoot',
	expect: {}
});

var callSetBoot = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'setOverclockBoot',
	params: [ 'enable', 'freq_mhz' ],
	expect: {}
});

var callClearGuard = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'clearOcBootGuard',
	expect: {}
});

var callSetGovernor = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'setGovernor',
	params: [ 'governor' ],
	expect: {}
});

var callSetMaxFreq = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'setMaxFreq',
	params: [ 'freq' ],
	expect: {}
});

// 可选目标主频（原厂 1200 + 超频 8 档 1250–1600）。步进只能是 50 MHz：>=1000 MHz 时
// 走 posdiv=0，pcw = MHz / 50 且为整数除法，1225 / 1275 这类 25 步进会被截断到低一档，
// 实测 PLL 校验直接失败。保留 1200：选它等于开着开关但不超频（原厂频率）。
var FREQS = [ 1200, 1250, 1300, 1350, 1400, 1450, 1500, 1550, 1600 ];

function num(v, def) {
	var n = parseInt(v, 10);
	return isNaN(n) ? def : n;
}

// 状态表的单元格用「标题 -> 节点」的方式建好，后面 paint() 只改 textContent，
// 不重建 DOM，切换开关时页面不会闪。
function row(title) {
	var v = E('span', {});
	var r = E('div', {
		'style': 'display:flex;padding:7px 0;border-top:1px solid var(--border-color-medium,#eee);font-size:13px'
	}, [
		E('span', { 'style': 'flex:0 0 190px;color:var(--text-color-medium,#888)' }, _(title)),
		v
	]);
	return { el: r, val: v };
}

return view.extend({
	load: function () {
		return L.resolveDefault(callGetBoot(), {});
	},

	render: function (s) {
		s = s || {};

		var result = E('div', {
			'style': 'display:none;padding:9px 13px;border-radius:6px;margin-bottom:14px;font-size:13px'
		});

		function showResult(msg, kind) {
			var bg = { ok: '#eafaf1', warn: '#fff2ee', err: '#ffe9e9', busy: '#e8f8fb' }[kind] || '#eafaf1';
			var fg = { ok: '#1a7a52', warn: '#a33a1f', err: '#a32121', busy: '#0d6b7d' }[kind] || '#1a7a52';
			var bd = { ok: '#2dce89', warn: '#fb6340', err: '#e24b4b', busy: '#11cdef' }[kind] || '#2dce89';
			result.style.display = 'block';
			result.style.background = bg;
			result.style.color = fg;
			result.style.border = '1px solid ' + bd;
			result.textContent = msg;
		}

		// ---- 开关 ----
		var cb = E('input', { 'type': 'checkbox', 'style': 'position:absolute;opacity:0;width:0;height:0' });
		var knob = E('span', {
			'style': 'position:absolute;width:18px;height:18px;left:3px;top:3px;background:#fff;' +
				'border-radius:50%;transition:transform .18s'
		});
		var slider = E('span', {
			'style': 'position:absolute;top:0;left:0;right:0;bottom:0;border-radius:24px;' +
				'background:#8898aa;transition:background .18s'
		}, [ knob ]);
		var swBox = E('label', {
			'style': 'position:relative;display:inline-block;width:46px;height:24px;' +
				'vertical-align:middle;cursor:pointer'
		}, [ cb, slider ]);
		var badge = E('span', {
			'style': 'display:inline-block;padding:2px 10px;border-radius:11px;font-size:12px;color:#fff'
		});
		var swHint = E('span', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' });

		// ---- 目标主频下拉 ----
		var curTarget = num(s.target_mhz, 1200);
		var freqList = FREQS.slice();
		if (freqList.indexOf(curTarget) < 0) freqList.unshift(curTarget);
		var stockMhz = num(s.stock_mhz, 1200);
		var freqSel = E('select', {
			'class': 'cbi-input-select',
			'style': 'width:auto;min-width:220px'
		}, freqList.map(function (f) {
			return E('option', { value: String(f) },
				f === stockMhz ? f + ' MHz（原厂）' : f + ' MHz');
		}));
		freqSel.value = String(curTarget);

		// ---- 调频策略下拉 ----
		var curGov = (s.governor || '').trim();
		var govList = (s.avail_governors || '').trim().split(/\s+/).filter(Boolean);
		if (!govList.length) govList = [ 'performance', 'ondemand', 'conservative', 'powersave', 'userspace' ];
		if (curGov && govList.indexOf(curGov) < 0) govList.unshift(curGov);
		var govSel = E('select', {
			'class': 'cbi-input-select',
			'style': 'width:auto;min-width:220px'
		}, govList.map(function (g) {
			return E('option', { value: g }, g);
		}));
		govSel.value = curGov || govList[0];
		var govHint = E('span', {
			'style': 'display:block;margin-top:4px;font-size:12px;color:var(--text-color-medium,#888)'
		});

		// ---- 最高频率下拉（超频关闭时的 cpufreq 上限） ----
		var curMax = num(s.max_freq, 1200000);
		var maxList = (s.avail_freqs || '').trim().split(/\s+/).filter(Boolean)
			.map(function (f) { return parseInt(f, 10); })
			.filter(function (f) { return f > 0; })
			.sort(function (a, b) { return a - b; });
		if (!maxList.length) {
			for (var mf = 500000; mf <= 1200000; mf += 50000)
				maxList.push(mf);
		}
		if (curMax > 0 && maxList.indexOf(curMax) < 0) {
			maxList.push(curMax);
			maxList.sort(function (a, b) { return a - b; });
		}
		var maxSel = E('select', {
			'class': 'cbi-input-select',
			'style': 'width:auto;min-width:220px'
		}, maxList.map(function (f) {
			return E('option', { value: String(f) },
				f === stockMhz * 1000 ? (f / 1000) + ' MHz（原厂上限）' : (f / 1000) + ' MHz');
		}));
		maxSel.value = String(curMax > 0 ? curMax : (maxList.length ? maxList[maxList.length - 1] : 1200000));
		var maxHint = E('span', {
			'style': 'display:block;margin-top:4px;font-size:12px;color:var(--text-color-medium,#888)'
		});

		// ---- 状态表 ----
		var rLink = row('开机启动项');
		var rRun  = row('守护进程');
		var rPll  = row('当前实际主频');
		var rGov  = row('调频策略');
		var rTemp = row('CPU 温度');
		var rTrip = row('温度回落阈值');
		var rFlag = row('残留禁用标志');
		var rBc   = row('开机循环计数');
		var rFile = row('脚本文件');

		var rows = [ rLink, rRun, rPll, rGov, rTemp, rTrip, rFlag, rBc, rFile ];
		var table = E('div', {});
		rows.forEach(function (r) { table.appendChild(r.el); });

		function paintPolicy(on) {
			govSel.disabled = on || busyFlag;
			maxSel.disabled = on || busyFlag;
			govHint.textContent = on
				? _('超频开启时固定 performance（调频切换会让 BL31 把 PLL 拉回 1200 MHz）')
				: _('立即生效并写入 /etc/airoha-oc.conf（GOVERNOR），开机自动恢复');
			maxHint.textContent = on
				? _('超频开启时固定 1200 MHz（由超频脚本接管，关闭后才能设上限）')
				: _('超频关闭时的 CPU 最高频率上限，立即生效并写入 /etc/airoha-oc.conf（MAX_FREQ），开机自动恢复');
		}

		function paint(d) {
			d = d || {};
			var on = (d.enabled === true);
			var pll = num(d.pll_mhz, 0);
			var target = num(d.target_mhz, 1200);
			var stock = num(d.stock_mhz, 1200);

			cb.checked = on;
			freqSel.value = String(target);
			if (d.governor) {
				if (govList.indexOf(d.governor) < 0) {
					govList.push(d.governor);
					govSel.appendChild(E('option', { value: d.governor }, d.governor));
				}
				govSel.value = d.governor;
			}
			if (d.max_freq) {
				var mfk = parseInt(d.max_freq, 10);
				if (mfk > 0) {
					if (maxList.indexOf(mfk) < 0) {
						maxList.push(mfk);
						maxSel.appendChild(E('option', { value: String(mfk) }, (mfk / 1000) + ' MHz'));
					}
					maxSel.value = String(mfk);
				}
			}
			paintPolicy(on);
			slider.style.background = on ? '#2dce89' : '#8898aa';
			knob.style.transform = on ? 'translateX(22px)' : 'translateX(0)';
			badge.textContent = on ? _('已开启') : _('已关闭');
			badge.style.background = on ? '#2dce89' : '#8898aa';
			swHint.textContent = on
				? _('当场生效 + 开机自动超到 %s MHz').format(target)
				: _('当前与原厂一致，%s MHz').format(stock);

			rLink.val.textContent = d.link
				? '/etc/rc.d/' + d.link
				: _('无（下次开机不再超频）');
			rRun.val.textContent = d.running
				? _('运行中 · PID %s').format(num(d.pid, 0))
				: _('未运行');
			rPll.val.textContent = pll > 0
				? pll + ' MHz（原厂 ' + stock + ' MHz）'
				: _('读取失败');
			rGov.val.textContent = d.governor || 'unknown';
			rTemp.val.textContent = num(d.temp, 0) + ' °C';
			rTrip.val.textContent = '≥ ' + num(d.trip_high, 95) + ' °C 回落 / ≤ ' +
				num(d.trip_low, 90) + ' °C 恢复';
			if (d.flag) {
				rFlag.val.textContent = _('存在 · /etc/airoha-oc.disabled（超频会被跳过）');
				rFlag.val.style.color = '#e24b4b';
			} else {
				rFlag.val.textContent = _('无');
				rFlag.val.style.color = '';
			}
			rBc.val.textContent = num(d.bootcount, 0) + ' / ' + _('阈值') + ' ' + num(d.max_boots, 10);
			rFile.val.textContent = (d.installed && d.guard)
				? '/usr/bin/airoha-oc-guard.sh · 存在'
				: _('缺失');

			return on;
		}

		var busyFlag = false;
		paint(s);

		// want = 开关目标，freq = 目标主频。两者一起提交，后端一次做完再回读。
		function apply(want, freq) {
			if (busyFlag) return;
			busyFlag = true;
			cb.disabled = true;
			freqSel.disabled = true;
			govSel.disabled = true;
			maxSel.disabled = true;
			showResult(want
				? _('正在应用：清残留标志 → 建启动项 → 当场施加超频 → 回读校验（约 5-10 秒）…')
				: _('正在关闭：摘启动项 → 停守护进程 → 降回原厂 %s MHz…').format(num(s.stock_mhz, 1200)),
				'busy');

			callSetBoot(want ? '1' : '0', String(freq)).then(function (r) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				if (!r || r.result === 'error' || r.error) {
					paint(s);
					showResult(_('操作失败：%s').format((r && r.error) || _('未知错误')), 'err');
					return;
				}
				s = r;
				var nowOn = paint(r);
				var pll = num(r.pll_mhz, 0);
				var tgt = num(r.target_mhz, 1200);
				if (want && !nowOn) {
					showResult(_('已执行，但开机启动项没挂上，请检查 /etc/init.d/airoha-overclock'), 'err');
				} else if (want) {
					if (pll >= tgt - 50) {
						showResult(_('已开启：现在就是 %s MHz（寄存器校验通过），开机也会自动施加').format(pll), 'ok');
					} else {
						showResult(_('已开启，但当前主频 %s MHz 未达 %s MHz，守护进程稍后会自动补上').format(pll, tgt), 'warn');
					}
				} else {
					showResult(_('已关闭：开机不再超频，调频策略 %s，最高频率 %s MHz，当前主频 %s MHz（原厂 %s MHz），脚本文件保留').format(
						r.governor || '—', num(r.max_freq, 0) / 1000, pll, num(r.stock_mhz, 1200)), 'warn');
				}
			}).catch(function (e) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				paint(s);
				showResult(_('调用失败：%s').format(e.message), 'err');
			});
		}

		cb.addEventListener('change', function () {
			if (busyFlag) { cb.checked = !cb.checked; return; }
			apply(cb.checked, num(freqSel.value, 1200));
		});

		freqSel.addEventListener('change', function () {
			if (busyFlag) { paint(s); return; }
			apply(cb.checked, num(freqSel.value, 1200));
		});

		govSel.addEventListener('change', function () {
			if (busyFlag) { paint(s); return; }
			var gov = govSel.value;
			busyFlag = true;
			cb.disabled = true;
			freqSel.disabled = true;
			govSel.disabled = true;
			maxSel.disabled = true;
			showResult(_('正在切换调频策略为 %s…').format(gov), 'busy');

			callSetGovernor(gov).then(function (r) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				if (!r || r.error || r.result === 'error') {
					paint(s);
					showResult(_('切换调频策略失败：%s').format((r && r.error) || _('未知错误')), 'err');
					return;
				}
				return callGetBoot().then(function (st) {
					s = st || {};
					paint(s);
					showResult(_('调频策略已切换为 %s（立即生效并已保存，开机自动恢复）').format(s.governor || gov), 'ok');
				});
			}).catch(function (e) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				paint(s);
				showResult(_('调用失败：%s').format(e.message), 'err');
			});
		});

		maxSel.addEventListener('change', function () {
			if (busyFlag) { paint(s); return; }
			var freq = num(maxSel.value, 1200000);
			busyFlag = true;
			cb.disabled = true;
			freqSel.disabled = true;
			govSel.disabled = true;
			maxSel.disabled = true;
			showResult(_('正在设置最高频率为 %s MHz…').format(freq / 1000), 'busy');

			callSetMaxFreq(freq).then(function (r) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				if (!r || r.error || r.result === 'error') {
					paint(s);
					showResult(_('设置最高频率失败：%s').format((r && r.error) || _('未知错误')), 'err');
					return;
				}
				return callGetBoot().then(function (st) {
					s = st || {};
					paint(s);
					showResult(_('最高频率已设为 %s MHz（立即生效并已保存，开机自动恢复）').format(
						num(s.max_freq, freq) / 1000), 'ok');
				});
			}).catch(function (e) {
				busyFlag = false;
				cb.disabled = false;
				freqSel.disabled = false;
				paint(s);
				showResult(_('调用失败：%s').format(e.message), 'err');
			});
		});

		// ---- 清空开机失败计数 ----
		var btnClear = E('button', {
			'class': 'cbi-button cbi-button-apply',
			'style': 'margin-top:12px'
		}, _('清空开机失败计数'));

		btnClear.addEventListener('click', function () {
			if (busyFlag) return;
			busyFlag = true;
			btnClear.disabled = true;
			showResult(_('正在清空开机失败计数与禁用标志…'), 'busy');
			callClearGuard().then(function (r) {
				busyFlag = false;
				btnClear.disabled = false;
				if (!r || r.result === 'error' || r.error) {
					showResult(_('清空失败：%s').format((r && r.error) || _('未知错误')), 'err');
					return;
				}
				s = r;
				paint(r);
				showResult(_('已清空：开机计数归零，禁用标志 %s，当前 %s MHz').format(
					r.flag ? _('仍在') : _('已清除'), num(r.pll_mhz, 0)), 'ok');
			}).catch(function (e) {
				busyFlag = false;
				btnClear.disabled = false;
				showResult(_('调用失败：%s').format(e.message), 'err');
			});
		});

		return E('div', {}, [
			result,

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('开机自动超频 %s MHz').format(num(s.target_mhz, 1200))),
				E('p', {}, _('控制 /etc/init.d/airoha-overclock 是否开机自启。打开后当场就超到目标主频，不用等重启，以后每次开机也自动施加。关闭则立刻回到原厂主频，脚本文件保留。')),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('开机自动超频')),
					E('div', { 'class': 'cbi-value-field' }, [ swBox, badge, swHint ])
				]),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('开机目标主频')),
					E('div', { 'class': 'cbi-value-field' }, [
						freqSel,
						E('span', { 'style': 'display:block;margin-top:4px;font-size:12px;color:var(--text-color-medium,#888)' },
							_('原厂 %s MHz · 步进 50 MHz · 写入 /etc/airoha-oc.conf').format(num(s.stock_mhz, 1200)))
					])
				]),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('调频策略')),
					E('div', { 'class': 'cbi-value-field' }, [
						govSel,
						govHint
					])
				]),

				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('最高频率')),
					E('div', { 'class': 'cbi-value-field' }, [
						maxSel,
						maxHint
					])
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('当前状态')),
				E('p', {}, _('下面每一项都是开关动作执行完之后重新回读的结果。')),
				table,
				E('div', { 'style': 'margin-top:14px;border-top:1px solid var(--border-color-medium,#eee);padding-top:12px' }, [
					btnClear,
					E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888);margin:8px 0 0' },
						_('连续快速重启（未稳定运行满 10 分钟）达到 %s 次后，脚本会自己写入禁用标志并永久跳过超频。这个按钮把计数和禁用标志一并清掉，不用再手动删文件。').format(num(s.max_boots, 10)))
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('开关打开时会做什么')),
				E('div', { 'style': 'font-size:13px;line-height:1.9' }, [
					E('div', {}, '1. ' + _('清掉残留的 /etc/airoha-oc.disabled 与 /etc/airoha-oc.bootcount')),
					E('div', {}, '2. ' + _('建回开机启动链接 /etc/rc.d/S99airoha-overclock')),
					E('div', {}, '3. ' + _('当场施加超频，立刻上到目标主频，不用等下次开机')),
					E('div', {}, '4. ' + _('起温度守护进程，温度过高自动回落、降回后自动恢复')),
					E('div', {}, '5. ' + _('重新读 PLL 寄存器校验，确认真的到了目标主频才报成功'))
				]),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' },
					_('第 1 步是「关久了再打开不生效」的唯一根源：禁用标志只要存在，apply 就会直接跳过超频，启动项挂得再好也没用。')),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' },
					_('1400 MHz 以上发热会明显增加，超过 %s °C 守护进程会自动回落，降到 %s °C 以下再恢复。').format(
						num(s.trip_high, 95), num(s.trip_low, 90))),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' },
					_('1200 MHz 即原厂频率，选它等于开着开关但不超频。')),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' },
					_('超频开启期间调频策略固定为 performance、最高频率固定 1200 MHz：本机 PLL 由超频脚本直接编程，任何调频切换都会让 BL31 把 PLL 拉回自己的表（最高 1200 MHz）。关闭超频后才能调整这两项。'))
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('开关关闭时会做什么')),
				E('div', { 'style': 'font-size:13px;line-height:1.9' }, [
					E('div', {}, '1. ' + _('删除开机启动链接，下次开机不再超频')),
					E('div', {}, '2. ' + _('停止温度守护进程')),
					E('div', {}, '3. ' + _('把主频拉回原厂 %s MHz，并恢复已保存的调频策略与最高频率上限').format(num(s.stock_mhz, 1200))),
					E('div', {}, '4. ' + _('脚本本身不动，再打开立刻恢复'))
				]),
				E('p', { 'style': 'font-size:12px;color:var(--text-color-medium,#888)' },
					_('调频策略与最高频率来自内核 cpufreq（当前 OPP 为 500–1200 MHz 共 15 档）；选择后立即生效并写入 /etc/airoha-oc.conf（GOVERNOR=… / MAX_FREQ=…），超频关闭时开机由 qacore-fix 恢复。'))
			])
		]);
	}
});
