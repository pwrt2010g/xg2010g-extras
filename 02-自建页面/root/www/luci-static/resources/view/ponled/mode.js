'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callGetStatus = rpc.declare({
	object: 'luci.ponled',
	method: 'getStatus',
	expect: {}
});

var callListDevices = rpc.declare({
	object: 'luci.ponled',
	method: 'listDevices',
	expect: {}
});

var callSetConfig = rpc.declare({
	object: 'luci.ponled',
	method: 'setConfig',
	params: [ 'mode', 'aggregate', 'netdev' ],
	expect: {}
});

function fmtRate(b) {
	b = Number(b) || 0;
	if (b < 1024) return b + ' B/s';
	if (b < 1048576) return (b / 1024).toFixed(1) + ' KB/s';
	return (b / 1048576).toFixed(2) + ' MB/s';
}

function kindLabel(k) {
	return (k === 'pppoe') ? '拨号会话' : (k === 'pon' ? 'PON 口' : '其他');
}

return view.extend({
	load: function() {
		return Promise.all([ callGetStatus(), callListDevices() ]);
	},

	render: function(data) {
		var st = data[0] || {};
		var dv = data[1] || {};
		var devices = dv.devices || [];
		var agg = dv.aggregate || { pattern: 'pppoe-', count: 0, rx: 0, tx: 0, names: [] };

		/* ---------- 状态 ---------- */
		var pillOpt = E('span', { class: 'label ' + (st.optical ? 'success' : 'danger') },
			st.optical ? '光信号：正常' : '光信号：丢失');
		var pillReg = E('span', { class: 'label ' + (st.registered ? 'success' : 'warning') },
			st.registered ? '已注册' : '未注册');
		var pillRun = E('span', { class: 'label ' + (st.running ? 'success' : 'danger') },
			st.running ? '服务运行中' : '服务未运行');
		var pillEn = E('span', { class: 'label ' + (st.enabled ? 'success' : 'warning') },
			st.enabled ? '开机自启' : '未设自启');
		var pillTrg = E('span', { class: 'label notice' },
			'孔B 触发器：' + (st.trigger || '-') + (st.device_name ? '（' + st.device_name + '）' : ''));

		/* ---------- 控件 ---------- */
		var modeSel = E('select', { class: 'cbi-input-select' }, [
			E('option', { value: 'signal' }, '模式一（出厂默认）· 光信号 + 注册状态'),
			E('option', { value: 'traffic' }, '模式二 · 孔B 跟随流量闪烁'),
			E('option', { value: 'traffic_nosig' }, '模式三 · 孔B 跟随流量闪烁，孔A 不亮（不检测光信号）'),
			E('option', { value: 'traffic_green' }, '模式四 · 孔B 跟随流量闪烁，孔A 绿常亮（不检测光信号）')
		]);
		modeSel.value = (st.mode === 'traffic' || st.mode === 'traffic_nosig' || st.mode === 'traffic_green') ? st.mode : 'signal';

		var bindSel = E('select', { class: 'cbi-input-select' }, [
			E('option', { value: '0' }, '单个接口（下面填写）'),
			E('option', { value: '1' }, '合计所有拨号口（自动发现）')
		]);
		bindSel.value = (st.aggregate === '1') ? '1' : '0';

		var devInput = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			value: st.netdev || 'pon0',
			placeholder: 'pon0.816 / pppoe-wan'
		});

		var modeHint = E('div', { class: 'cbi-value-description' });
		var devHint = E('div', { class: 'cbi-value-description' });
		var aggBox = E('div', { class: 'cbi-value-description', style: 'margin-top:6px' });

		/* ---------- 设备表 ---------- */
		var devRows = devices.map(function(d) {
			var total = (Number(d.rx) || 0) + (Number(d.tx) || 0);
			return E('tr', { class: 'tr' }, [
				E('td', { class: 'td' }, [ E('code', {}, d.name) ]),
				E('td', { class: 'td' }, kindLabel(d.kind)),
				E('td', { class: 'td' }, [
					E('span', { class: 'label ' + (d.up ? 'success' : 'warning') }, d.up ? 'UP' : 'DOWN')
				]),
				E('td', { class: 'td' }, [
					E('span', { class: 'label ' + (total > 1024 ? 'success' : 'notice') },
						'↓ ' + fmtRate(d.rx) + '　↑ ' + fmtRate(d.tx))
				]),
				E('td', { class: 'td' }, [
					E('button', {
						class: 'btn cbi-button cbi-button-action',
						click: function(ev) {
							ev.preventDefault();
							devInput.value = d.name;
							syncUI();
						}
					}, '使用')
				])
			]);
		});

		var devTable = devices.length
			? E('table', { class: 'table' }, [
				E('tr', { class: 'tr table-titles' }, [
					E('th', { class: 'th' }, '接口'),
					E('th', { class: 'th' }, '类型'),
					E('th', { class: 'th' }, '状态'),
					E('th', { class: 'th' }, '实时速率（1 秒采样）'),
					E('th', { class: 'th' }, '')
				])
			].concat(devRows))
			: E('p', { class: 'cbi-value-description' }, '没有检测到 PON / 拨号接口。');

		/* ---------- 联动 ---------- */
		function syncUI() {
			var traffic = (modeSel.value === 'traffic' || modeSel.value === 'traffic_nosig' || modeSel.value === 'traffic_green');
			var nosig = (modeSel.value === 'traffic_nosig');
			var green = (modeSel.value === 'traffic_green');
			var all = (bindSel.value === '1');

			bindSel.disabled = !traffic;
			devInput.disabled = (!traffic || all);
			aggBox.style.display = (traffic && all) ? '' : 'none';

			modeHint.innerHTML = green
				? '孔A 绿常亮（不检测光信号）；孔B 与模式二完全一致，跟随流量闪烁。'
				: nosig
					? '孔A 不亮（也不检测光信号）；孔B 与模式二完全一致，跟随流量闪烁。'
					: traffic
						? '孔A 仍看光信号；孔B 改为跟随流量。'
						: '孔A 看光信号（插光纤绿常亮 / 不插红常亮）；孔B 看 PON 注册状态（已注册绿 / 未注册灭）。';

			devHint.innerHTML = !traffic
				? '模式一不需要接口。'
				: (all
					? '合计模式由守护进程读取所有匹配接口求和，多拨任意一路有流量都会闪。'
					: '可用 pppoe-wan（最准）或 pon0.816 等。pon0 含共享介质背景流量，孔B 可能常亮不灭。');

			if (traffic && all) {
				var names = (agg.names && agg.names.length)
					? agg.names.join(' / ')
					: '无';
				aggBox.innerHTML = '匹配前缀 <code>' + (agg.pattern || '') + '</code>，检测到 '
					+ (agg.count || 0) + ' 个：' + names
					+ '<br>合计此刻 ↓ ' + fmtRate(agg.rx) + '　↑ ' + fmtRate(agg.tx);
			}
		}

		modeSel.addEventListener('change', syncUI);
		bindSel.addEventListener('change', syncUI);
		devInput.addEventListener('input', syncUI);

		/* ---------- 动作 ---------- */
		function refreshStatus() {
			return callGetStatus().then(function(s) {
				if (!s) return;
				pillOpt.className = 'label ' + (s.optical ? 'success' : 'danger');
				pillOpt.textContent = s.optical ? '光信号：正常' : '光信号：丢失';
				pillReg.className = 'label ' + (s.registered ? 'success' : 'warning');
				pillReg.textContent = s.registered ? '已注册' : '未注册';
				pillRun.className = 'label ' + (s.running ? 'success' : 'danger');
				pillRun.textContent = s.running ? '服务运行中' : '服务未运行';
				pillTrg.textContent = '孔B 触发器：' + (s.trigger || '-')
					+ (s.device_name ? '（' + s.device_name + '）' : '');
			});
		}

		function doSave(ev) {
			if (ev) ev.preventDefault();

			var traffic = (modeSel.value === 'traffic' || modeSel.value === 'traffic_nosig' || modeSel.value === 'traffic_green');
			var payload = {
				mode: modeSel.value,
				aggregate: traffic ? bindSel.value : '0',
				netdev: (devInput.value || '').trim()
			};

			if (traffic && payload.aggregate === '0') {
				if (!payload.netdev) {
					ui.addNotification(null, E('p', {}, '请填写要绑定的接口'), 'danger');
					return Promise.resolve();
				}
			}

			return callSetConfig(payload.mode, payload.aggregate, payload.netdev)
				.then(function(res) {
					if (res && res.result === 'ok') {
						if (traffic && payload.aggregate === '0'
						    && payload.netdev === 'pon0')
							ui.addNotification(null, E('p', {},
								'已保存。注意 pon0 含共享介质背景流量，孔B 可能常亮不灭；'
								+ '要真实流量请改用 pppoe-wan 或 pon0.xxx'), 'warning');
						else
							ui.addNotification(null, E('p', {}, '已保存并生效'), 'success');
					}
					else {
						ui.addNotification(null, E('p', {},
							'保存失败：' + ((res && res.reason) || '未知错误')), 'danger');
					}
					return refreshStatus();
				})
				.catch(function(e) {
					ui.addNotification(null, E('p', {}, '保存失败：' + e), 'danger');
				});
		}

		function doReset(ev) {
			if (ev) ev.preventDefault();
			modeSel.value = 'signal';
			bindSel.value = '0';
			devInput.value = 'pon0';
			syncUI();
			return doSave();
		}

		/* ---------- 布局 ---------- */
		var container = E('div', { class: 'cbi-map' }, [
			E('h2', { name: 'content' }, 'PON 口灯模式'),
			E('div', { class: 'cbi-map-descr' },
				'设置 PON 口旁两个灯孔的行为。守护进程 ponledd.lua 开机自启，重启后自动恢复。'),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, '当前状态'),
				E('div', {}, [ pillOpt, ' ', pillReg, ' ', pillRun, ' ', pillEn, ' ', pillTrg ])
			]),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, '灯模式'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '模式'),
					E('div', { class: 'cbi-value-field' }, [ modeSel, modeHint ])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '孔B 绑定方式'),
					E('div', { class: 'cbi-value-field' }, [ bindSel ])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '孔B 绑定接口'),
					E('div', { class: 'cbi-value-field' }, [ devInput, devHint, aggBox ])
				])
			]),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, '检测到的接口（1 秒实时采样）'),
				devTable
			]),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, '灯语'),
				E('table', { class: 'table' }, [
					E('tr', { class: 'tr table-titles' }, [
						E('th', { class: 'th' }, '模式'),
						E('th', { class: 'th' }, '孔A（wan 双色）'),
						E('th', { class: 'th' }, '孔B（wan-online 单绿）')
					]),
					E('tr', { class: 'tr' }, [
						E('td', { class: 'td' }, '模式一（默认）'),
						E('td', { class: 'td' }, '插光纤 → 绿常亮；不插 / 断纤 → 红常亮'),
						E('td', { class: 'td' }, '已注册 → 绿常亮；未注册 → 灭')
					]),
					E('tr', { class: 'tr' }, [
						E('td', { class: 'td' }, '模式二'),
						E('td', { class: 'td' }, '同上（与模式一一致）'),
						E('td', { class: 'td' }, '有流量 → 闪（<1KB/s 灭；>50KB/s 快闪）')
					]),
					E('tr', { class: 'tr' }, [
						E('td', { class: 'td' }, '模式三'),
						E('td', { class: 'td' }, '灭（不亮，也不检测光信号）'),
						E('td', { class: 'td' }, '同模式二：有流量 → 闪（<1KB/s 灭；>50KB/s 快闪）')
					]),
					E('tr', { class: 'tr' }, [
						E('td', { class: 'td' }, '模式四'),
						E('td', { class: 'td' }, '绿常亮（不检测光信号）'),
						E('td', { class: 'td' }, '同模式二：有流量 → 闪（<1KB/s 灭；>50KB/s 快闪）')
					])
				])
			]),

			E('div', { class: 'cbi-page-actions' }, [
				E('button', {
					class: 'btn cbi-button cbi-button-save',
					click: doSave
				}, '保存并应用'),
				' ',
				E('button', {
					class: 'btn cbi-button cbi-button-reset',
					click: doReset
				}, '重置为出厂默认')
			])
		]);

		syncUI();
		poll.add(refreshStatus, 5);

		return container;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
