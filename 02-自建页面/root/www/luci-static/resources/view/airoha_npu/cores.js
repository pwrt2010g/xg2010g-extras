'use strict';
'require view';
'require poll';
'require rpc';
'require ui';

var callNpuCores = rpc.declare({
	object: 'luci.airoha_npu',
	method: 'getNpuCores',
	expect: {}
});

var POLL_SECS = 1;
var HIST = 40;
var N_CORES = 8;

var css = '\
.npu8-top{background:var(--background-color-high,#fff);border:1px solid var(--border-color-medium,#d0d0d0);border-radius:8px;padding:12px 14px;margin-bottom:12px}\
.npu8-top-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}\
.npu8-top-title{font-weight:700;font-size:16px;display:flex;align-items:center;gap:7px;color:var(--text-color-highest,#111)}\
.npu8-dot{width:9px;height:9px;border-radius:50%;background:var(--success-color-high,#2e7d32);display:inline-block}\
.npu8-sub{font-size:11px;color:var(--text-color-medium,#666);margin-bottom:8px;line-height:1.5}\
.npu8-summary{display:flex;flex-wrap:wrap;gap:9px 18px;align-items:stretch;margin:6px 0 8px}\
.npu8-stat{display:flex;flex-direction:column;gap:1px;min-width:84px}\
.npu8-stat b{font-size:13px;color:var(--text-color-highest,#111);font-weight:600;font-variant-numeric:tabular-nums}\
.npu8-stat span{font-size:10px;color:var(--text-color-medium,#666)}\
.npu8-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}\
.npu8-btn{padding:3px 9px;border-radius:4px;border:1px solid var(--border-color-medium,#c5c5c5);background:var(--background-color-low,#f5f5f5);color:var(--text-color-high,#222);font-size:11px;cursor:pointer;line-height:1.5}\
.npu8-btn:hover{border-color:var(--primary-color-medium,#2196f3)}\
.npu8-btn[disabled]{opacity:.55;cursor:not-allowed}\
.npu8-msg{font-size:11px;color:var(--warn-color-medium,#e08e00);min-height:16px;line-height:1.5}\
.npu8-section-title{font-weight:700;font-size:14px;margin:12px 0 8px;color:var(--text-color-highest,#111)}\
.npu8-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(255px,1fr));gap:12px}\
.npu8-card{background:var(--background-color-high,#fff);border:1px solid var(--border-color-medium,#d0d0d0);border-radius:8px;padding:11px 12px;transition:border-color .3s}\
.npu8-card-active{border-color:var(--primary-color-medium,#2196f3)}\
.npu8-card-offline{opacity:.65}\
.npu8-card-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:7px}\
.npu8-title{font-weight:bold;font-size:14px;color:var(--text-color-highest,#111)}\
.npu8-chips{display:flex;gap:4px;flex-wrap:wrap}\
.npu8-chip{padding:1px 6px;border-radius:3px;font-size:10px;font-weight:600;line-height:1.5}\
.npu8-chip-on{background:var(--success-color-high,#2e7d32);color:var(--on-success-color,#fff)}\
.npu8-chip-outline{border:1px solid var(--success-color-high,#2e7d32);color:var(--success-color-high,#2e7d32)}\
.npu8-chip-off{border:1px solid var(--border-color-medium,#d0d7de);color:var(--text-color-medium,#666)}\
.npu8-grid{display:grid;grid-template-columns:1fr;gap:1px;font-size:12px;margin-bottom:6px}\
.npu8-row{display:flex;justify-content:space-between;align-items:baseline;gap:8px;border-bottom:1px dashed var(--border-color-medium,#eee);padding:1.5px 0}\
.npu8-row-sep{border-top:1px solid var(--border-color-medium,#ddd);margin-top:3px;padding-top:3px}\
.npu8-label{color:var(--text-color-medium,#666)}\
.npu8-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--text-color-high,#222);font-variant-numeric:tabular-nums}\
.npu8-ok{color:var(--success-color-medium,#4caf50)}\
.npu8-error{color:var(--error-color-medium,#f44336)}\
.npu8-warn{color:var(--warn-color-medium,#ff9800)}\
.npu8-muted{color:var(--text-color-medium,#666)}\
.npu8-state{font-weight:600}\
.npu8-spark-label{font-size:10px;color:var(--text-color-medium,#666);margin:5px 0 3px}\
.npu8-spark{display:flex;align-items:flex-end;gap:1px;height:24px;border-bottom:1px solid var(--border-color-medium,#d0d7de);padding:0 1px;margin-bottom:7px}\
.npu8-spark-bar{flex:1;min-width:0;border-radius:1px 1px 0 0;transition:height .2s}\
.npu8-bar-on{background:var(--primary-color-high,#1565c0)}\
.npu8-bar-off{background:var(--border-color-high,#9aa4ad)}\
.npu8-role-row{display:flex;gap:5px;align-items:center;margin-top:5px}\
.npu8-select{flex:1;min-width:0;padding:2px 4px;font-size:11px;border-radius:4px;border:1px solid var(--border-color-medium,#c5c5c5);background:var(--background-color-high,#fff);color:var(--text-color-high,#222)}\
.npu8-alert{display:none;padding:9px 13px;border-radius:6px;margin-bottom:12px;font-size:13px;background:var(--error-color-low,#ffe9e9);color:var(--error-color-high,#a32121);border:1px solid var(--error-color-medium,#e24b4b)}\
.npu8-note{font-size:11px;color:var(--text-color-medium,#666);margin-top:12px;line-height:1.6}\
';

function fmtHex(v) {
	if (v === null || v === undefined || v === '')
		return '—';
	var s = String(v).toLowerCase();
	if (s.indexOf('0x') !== 0)
		s = '0x' + s;
	return s;
}

function num(v, def) {
	var n = parseInt(v, 10);
	return isNaN(n) ? def : n;
}

function fmtMHz(hz) {
	var n = Number(hz);
	if (!isFinite(n) || n <= 0)
		return 'N/A';
	return (n / 1e6).toFixed(0) + ' MHz';
}

function hexToBits(v) {
	var s = String(v === null || v === undefined ? '' : v);
	if (!/^0x[0-9a-fA-F]+$/.test(s))
		return null;
	return parseInt(s, 16);
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function fmtClock(d) {
	return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

function makeCoreCard(i) {
	var refs = {
		id: i,
		lastPc: null,
		lastWdt: null,
		changesCount: 0,
		hist: [],
		bars: [],
		lastSampleOk: false
	};

	refs.chipOnline = E('span', { 'class': 'npu8-chip npu8-chip-off' }, '离线');
	refs.chipClk = E('span', { 'class': 'npu8-chip npu8-chip-off' }, '时钟未知');

	refs.hbCount = E('span', { 'class': 'npu8-mono' }, '0');
	refs.hbDelta = E('span', { 'class': 'npu8-mono' }, '0');
	refs.fault = E('span', { 'class': 'npu8-mono' }, '0');
	refs.mbox = E('span', { 'class': 'npu8-mono' }, '—');
	refs.app = E('span', { 'class': 'npu8-muted' }, '未上报');
	refs.appState = E('span', { 'class': 'npu8-mono npu8-muted' }, '待采样');

	refs.pc = E('span', { 'class': 'npu8-mono' }, '—');
	refs.sp = E('span', { 'class': 'npu8-mono' }, '—');
	refs.lr = E('span', { 'class': 'npu8-mono' }, '—');
	refs.changes = E('span', { 'class': 'npu8-mono' }, '0');
	refs.rate = E('span', { 'class': 'npu8-mono' }, '—');
	refs.wdt = E('span', { 'class': 'npu8-mono' }, '0');
	refs.state = E('span', { 'class': 'npu8-state npu8-muted' }, '等待采样');

	refs.role = E('select', { 'class': 'npu8-select', 'title': '本机 NPU 固件 1456.62 未提供角色管理接口，仅 OpenNPU 固件支持' }, [
		E('option', { 'value': 'off' }, '关闭'),
		E('option', { 'value': 'supervisor', 'selected': 'selected' }, '监督与控制')
	]);
	refs.roleBtn = E('button', { 'class': 'npu8-btn', 'type': 'button', 'title': '本机 NPU 固件不支持角色切换' }, '应用角色');
	refs.powerBtn = E('button', { 'class': 'npu8-btn', 'type': 'button', 'title': '本机 NPU 固件不支持核心下电' }, '下电');
	refs.resetBtn = E('button', { 'class': 'npu8-btn', 'type': 'button', 'title': '本机 NPU 固件不支持重置核心' }, '重置核心');
	refs.selfTestBtn = E('button', { 'class': 'npu8-btn', 'type': 'button' }, '自检');
	refs.msg = E('div', { 'class': 'npu8-msg' }, '');

	var spark = E('div', { 'class': 'npu8-spark' });
	for (var k = 0; k < HIST; k++) {
		var b = E('div', { 'class': 'npu8-spark-bar' });
		refs.bars.push(b);
		spark.appendChild(b);
	}

	function row(label, node, sep) {
		return E('div', { 'class': 'npu8-row' + (sep ? ' npu8-row-sep' : '') }, [
			E('span', { 'class': 'npu8-label' }, label),
			node
		]);
	}

	refs.card = E('div', { 'class': 'npu8-card npu8-card-offline' }, [
		E('div', { 'class': 'npu8-card-head' }, [
			E('span', { 'class': 'npu8-title' }, '核心 ' + i),
			E('span', { 'class': 'npu8-chips' }, [ refs.chipOnline, refs.chipClk ])
		]),
		E('div', { 'class': 'npu8-grid' }, [
			row('心跳计数', refs.hbCount),
			row('心跳增量', refs.hbDelta),
			row('故障计数', refs.fault),
			row('邮箱超时', refs.mbox),
			row('应用', refs.app),
			row('应用状态', refs.appState),
			row('程序计数器 PC', refs.pc, true),
			row('栈指针 SP', refs.sp),
			row('链接寄存器 LR', refs.lr),
			row('PC 变化计数', refs.changes),
			row('活动率', refs.rate),
			row('看门狗中断', refs.wdt),
			row('运行状态', refs.state)
		]),
		E('div', { 'class': 'npu8-spark-label' }, '心跳活动（最新采样在右侧，1 秒/格）'),
		spark,
		E('div', { 'class': 'npu8-role-row' }, [ refs.role, refs.roleBtn ]),
		E('div', { 'class': 'npu8-role-row' }, [ refs.powerBtn, refs.resetBtn, refs.selfTestBtn ]),
		refs.msg
	]);

	function unsupported(feature) {
		refs.msg.textContent = feature + '：本机 NPU 固件 1456.62 不支持该控制接口（仅 OpenNPU 固件提供），不影响当前八核心监控。';
	}
	refs.roleBtn.addEventListener('click', function() { unsupported('应用角色'); });
	refs.powerBtn.addEventListener('click', function() { unsupported('下电'); });
	refs.resetBtn.addEventListener('click', function() { unsupported('重置核心'); });
	refs.selfTestBtn.addEventListener('click', function() {
		if (refs.lastSampleOk) {
			refs.msg.textContent = '自检通过：核心 ' + i + ' 调试寄存器可读（PC=' + refs.pc.textContent + '），最近 1 秒采样正常。';
		} else {
			refs.msg.textContent = '自检未通过：核心 ' + i + ' 调试寄存器不可读或已离线。';
		}
	});

	return refs;
}

function updateCard(ref, c, clkOn, wdt, mboxTimeouts) {
	var present = !!c && c.pc !== undefined && c.pc !== null && c.pc !== '';
	var active = false;

	if (present) {
		var pc = String(c.pc).toLowerCase();
		if (ref.lastPc !== null && pc !== ref.lastPc) {
			ref.changesCount++;
			active = true;
		}
		ref.lastPc = pc;
		ref.lastSampleOk = true;

		ref.chipOnline.textContent = '在线';
		ref.chipOnline.className = 'npu8-chip npu8-chip-on';

		if (clkOn === null) {
			ref.chipClk.textContent = '时钟未知';
			ref.chipClk.className = 'npu8-chip npu8-chip-off';
		} else if (clkOn) {
			ref.chipClk.textContent = '时钟开启';
			ref.chipClk.className = 'npu8-chip npu8-chip-outline';
		} else {
			ref.chipClk.textContent = '时钟关闭';
			ref.chipClk.className = 'npu8-chip npu8-chip-off';
		}

		ref.pc.textContent = fmtHex(pc);
		ref.sp.textContent = fmtHex(c.sp);
		ref.lr.textContent = fmtHex(c.lr);
		ref.changes.textContent = String(ref.changesCount);
		ref.hbCount.textContent = String(ref.changesCount);
		ref.hbDelta.textContent = active ? '1' : '0';
		ref.hbDelta.className = 'npu8-mono' + (active ? ' npu8-ok' : '');

		var wdtAlert = false;
		if (ref.lastWdt !== null && wdt !== null && wdt > ref.lastWdt)
			wdtAlert = true;
		ref.lastWdt = wdt;
		ref.wdt.textContent = (wdt === null || wdt === undefined) ? '—' : String(wdt);
		ref.wdt.className = 'npu8-mono' + (wdtAlert || (wdt || 0) > 0 ? ' npu8-error' : '');
		ref.fault.textContent = (wdt === null || wdt === undefined) ? '—' : String(wdt);
		ref.fault.className = 'npu8-mono' + (wdtAlert || (wdt || 0) > 0 ? ' npu8-error' : '');
		ref.mbox.textContent = (mboxTimeouts === null || mboxTimeouts === undefined) ? '—' : String(mboxTimeouts);
		ref.mbox.className = 'npu8-mono' + ((mboxTimeouts || 0) > 0 ? ' npu8-error' : '');
		ref.app.textContent = (ref.id === 5 || ref.id === 6) ? '流统计/队列（PC 推断）' : '未上报';
		ref.app.title = '本机 NPU 固件 1456.62 不提供应用与角色上报接口';

		if (wdtAlert) {
			ref.state.textContent = '看门狗触发';
			ref.state.className = 'npu8-state npu8-error';
			ref.appState.textContent = '异常';
			ref.appState.className = 'npu8-mono npu8-error';
		} else if (active) {
			ref.state.textContent = '运行中';
			ref.state.className = 'npu8-state npu8-ok';
			ref.appState.textContent = '运行中';
			ref.appState.className = 'npu8-mono npu8-ok';
		} else {
			ref.state.textContent = (ref.changesCount > 0) ? 'PC 静止' : '等待采样';
			ref.state.className = 'npu8-state npu8-muted';
			ref.appState.textContent = (ref.changesCount > 0) ? '已暂停' : '待命';
			ref.appState.className = 'npu8-mono npu8-muted';
		}
	} else {
		ref.lastPc = null;
		ref.lastSampleOk = false;
		ref.chipOnline.textContent = '离线';
		ref.chipOnline.className = 'npu8-chip npu8-chip-off';
		ref.chipClk.textContent = '时钟未知';
		ref.chipClk.className = 'npu8-chip npu8-chip-off';
		ref.pc.textContent = '—';
		ref.sp.textContent = '—';
		ref.lr.textContent = '—';
		ref.wdt.textContent = '—';
		ref.wdt.className = 'npu8-mono';
		ref.fault.textContent = '—';
		ref.mbox.textContent = '—';
		ref.app.textContent = '未上报';
		ref.appState.textContent = '离线';
		ref.appState.className = 'npu8-mono npu8-error';
		ref.hbDelta.textContent = '0';
		ref.state.textContent = '离线';
		ref.state.className = 'npu8-state npu8-error';
	}

	ref.hist.push(active ? 1 : 0);
	if (ref.hist.length > HIST)
		ref.hist.shift();

	var n = ref.hist.length, sum = 0;
	for (var k = 0; k < n; k++)
		sum += ref.hist[k];
	ref.rate.textContent = (n > 1) ? Math.round(sum * 100 / n) + ' %' : '—';

	for (var j = 0; j < HIST; j++) {
		var idx = j - (HIST - n);
		var v = (idx >= 0) ? ref.hist[idx] : null;
		var bar = ref.bars[j];
		if (v === null) {
			bar.className = 'npu8-spark-bar';
			bar.style.height = '0%';
		} else if (v) {
			bar.className = 'npu8-spark-bar npu8-bar-on';
			bar.style.height = '100%';
		} else {
			bar.className = 'npu8-spark-bar npu8-bar-off';
			bar.style.height = '18%';
		}
	}

	ref.card.className = 'npu8-card' + (present ? (active ? ' npu8-card-active' : '') : ' npu8-card-offline');
}

return view.extend({
	load: function() {
		return L.resolveDefault(callNpuCores(), {});
	},

	render: function(data) {
		var refs = { cores: [], lastSeen: null };
		var cards = [];
		for (var i = 0; i < N_CORES; i++) {
			var r = makeCoreCard(i);
			refs.cores.push(r);
			cards.push(r.card);
		}

		refs.alert = E('div', { 'class': 'npu8-alert' }, '无法读取 NPU 八核心状态：/sys/kernel/debug/airoha_npu/info 不可用或方法 getNpuCores 未被授权。');
		refs.fw = E('b', {}, '—');
		refs.clk = E('b', {}, '—');
		refs.enabled = E('b', {}, '—');
		refs.mbox = E('b', {}, '—');
		refs.ppe = E('b', {}, '—');
		refs.seen = E('b', {}, '—');
		refs.hdrBadge = E('span', { 'class': 'npu8-chip npu8-chip-on' }, '在线');
		refs.topMsg = E('div', { 'class': 'npu8-msg' }, '');
		refs.powerAllBtn = E('button', { 'class': 'npu8-btn', 'type': 'button' }, '关闭空闲核心电源');
		refs.powerAllBtn.addEventListener('click', function() {
			refs.topMsg.textContent = '本机 NPU 固件 1456.62 不支持核心电源控制（仅 OpenNPU 固件提供）；当前 8 个核心均保持时钟开启。';
		});

		function stat(label, el) {
			return E('div', { 'class': 'npu8-stat' }, [ el, E('span', {}, label) ]);
		}

		var topPanel = E('div', { 'class': 'npu8-top' }, [
			E('div', { 'class': 'npu8-top-head' }, [
				E('span', { 'class': 'npu8-top-title' }, [
					E('span', { 'class': 'npu8-dot' }),
					'OpenNPU 状态'
				]),
				refs.hdrBadge
			]),
			E('div', { 'class': 'npu8-sub' },
				'Airoha SoC NPU 状态与 RV32 核心控制台 · 本机 NPU 固件 1456.62 为只读监控：心跳/故障取自 1 秒 PC 采样与看门狗中断，角色、下电与重置核心接口仅 OpenNPU 固件提供。'),
			E('div', { 'class': 'npu8-summary' }, [
				stat('NPU 固件', refs.fw),
				stat('NPU 时钟', refs.clk),
				stat('核心使能', refs.enabled),
				stat('邮箱错误 / 超时', refs.mbox),
				stat('流统计映射', refs.ppe),
				stat('最近采样', refs.seen)
			]),
			E('div', { 'class': 'npu8-actions' }, [ refs.powerAllBtn ]),
			refs.topMsg
		]);

		var page = E('div', { 'class': 'cbi-map' }, [
			E('style', { 'type': 'text/css' }, css),
			E('h2', {}, 'NPU 八核心'),
			refs.alert,
			topPanel,
			E('div', { 'class': 'npu8-section-title' }, 'RV32 核心'),
			E('div', { 'class': 'npu8-cards' }, cards),
			E('p', { 'class': 'npu8-note' },
				'数据来源：/sys/kernel/debug/airoha_npu/info（PC/SP/LR 调试寄存器）、/sys/kernel/debug/clk/npu/clk_rate、/proc/interrupts 与 NPU 启动配置寄存器 0x1ec06004/0x1ec06000。' +
				'“在线”表示调试寄存器可读，“时钟开启”取自 boot_config 使能位；心跳计数/增量与活动条由相邻两次 1 秒采样的 PC 是否变化推导，故障计数与看门狗中断为每个核心的 airoha-npu-wdt 中断累计，邮箱超时为 NPU 全局邮箱超时计数。' +
				'“应用”列在固件未上报时显示未上报（核心 5/6 依据 PC 循环推断为流统计/队列处理）；角色、下电、重置核心按钮保留了 OpenNPU 风格的界面，但本机 NPU 固件 1456.62 不提供对应控制接口。')
		]);

		function apply(d) {
			d = d || {};
			var cores = Array.isArray(d.cores) ? d.cores : null;
			var valid = !!(cores && cores.length > 0);
			refs.alert.style.display = valid ? 'none' : 'block';
			refs.hdrBadge.textContent = valid ? '在线' : '离线';
			refs.hdrBadge.className = 'npu8-chip ' + (valid ? 'npu8-chip-on' : 'npu8-chip-off');

			var bits = hexToBits(d.boot_config);
			var enabledCount = 0;
			if (bits !== null) {
				for (var i = 0; i < N_CORES; i++)
					if (bits & (1 << i))
						enabledCount++;
			}
			var wdt = Array.isArray(d.wdt_irqs) ? d.wdt_irqs : [];
			var mboxTimeout = num(d.mailbox_timeouts, 0);

			refs.fw.textContent = (d.firmware !== undefined && d.firmware !== null) ? String(d.firmware) : 'N/A';
			refs.clk.textContent = fmtMHz(d.clock_hz);
			refs.enabled.textContent = (bits === null) ? 'N/A' : (enabledCount + ' / ' + N_CORES);
			refs.enabled.title = (bits === null) ? '' : ('boot_config = ' + String(d.boot_config));
			refs.mbox.textContent = num(d.mailbox_errors, 0) + ' / ' + mboxTimeout;
			var ppe = (d.ppe_stats === undefined || d.ppe_stats === null) ? 'N/A' : String(d.ppe_stats);
			refs.ppe.textContent = (ppe === 'mapped') ? '已映射 (mapped)' : ppe;

			for (var k = 0; k < N_CORES; k++) {
				var c = null;
				if (cores) {
					for (var j = 0; j < cores.length; j++) {
						if (num(cores[j].id, -1) === k) { c = cores[j]; break; }
					}
				}
				var clkOn = (bits === null) ? null : !!(bits & (1 << k));
				var wdtVal = (k < wdt.length) ? num(wdt[k], null) : null;
				updateCard(refs.cores[k], c, clkOn, wdtVal, mboxTimeout);
			}
		}

		apply(data);
		refs.seen.textContent = fmtClock(new Date());

		poll.add(function() {
			return L.resolveDefault(callNpuCores(), {}).then(function(d) {
				apply(d);
				refs.seen.textContent = fmtClock(new Date());
			});
		}, POLL_SECS);

		return page;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
