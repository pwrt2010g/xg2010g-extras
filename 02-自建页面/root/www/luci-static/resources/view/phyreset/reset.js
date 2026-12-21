'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callGetPorts = rpc.declare({
	object: 'luci.phyreset',
	method: 'getPorts',
	expect: {}
});

var callReloadPort = rpc.declare({
	object: 'luci.phyreset',
	method: 'reloadPort',
	params: [ 'port' ],
	expect: {}
});

var callClearCounters = rpc.declare({
	object: 'luci.phyreset',
	method: 'clearCounters',
	params: [ 'port' ],
	expect: {}
});

var PORT_NAMES = [ 'lan1', 'lan2', 'lan3', 'lan4' ];
var RECONNECT_WAIT_MS = 60000;
var NO_DOWN_WAIT_MS = 15000;

function speedText(p) {
	if (!p || Number(p.carrier) !== 1 || p.oper !== 'up')
		return '—';
	var n = Number(p.speed);
	if (!(n > 0))
		return '—';
	if (n >= 1000) {
		var g = n / 1000;
		return (g % 1 === 0 ? String(g) : g.toFixed(1)) + ' Gb/s';
	}
	return n + ' Mb/s';
}

function linkState(p) {
	if (!p || !p.exists)
		return { cls: 'danger', txt: '接口不存在' };
	if (p.oper === 'up' && Number(p.carrier) === 1)
		return { cls: 'success', txt: 'UP' };
	return { cls: 'warning', txt: 'DOWN' };
}

function nowText() {
	var d = new Date();
	function z(n) { return (n < 10 ? '0' : '') + n; }
	return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
}

return view.extend({
	load: function() {
		return callGetPorts().then(function(res) {
			return { ports: (res && res.ports) || [] };
		});
	},

	render: function(data) {
		var dataMap = {};
		(data.ports || []).forEach(function(p) { dataMap[p.name] = p; });

		var rows = {};
		var busy = {};
		var watch = {};
		var clearing = {};
		var clearingAll = false;

		var lastLine = E('span', { class: 'cbi-value-description' }, '尚未执行复位。');

		function isUp(p) {
			return p && p.oper === 'up' && Number(p.carrier) === 1;
		}

		function anyResetActive() {
			return PORT_NAMES.some(function(n) {
				return !!(busy[n] || watch[n]);
			});
		}

		function syncClearAll() {
			if (!clearAllBtn)
				return;
			var anyClearing = PORT_NAMES.some(function(n) { return !!clearing[n]; });
			clearAllBtn.disabled = clearingAll || anyClearing || anyResetActive();
			clearAllBtn.textContent = clearingAll ? '清零中…' : '全部清零';
		}

		function updateRow(name) {
			var r = rows[name];
			if (!r)
				return;
			var p = dataMap[name] || { name: name, exists: false, cc: 0 };
			var st = linkState(p);
			var w = watch[name];
			var isClearing = !!clearing[name] || clearingAll;

			if (busy[name]) {
				st = { cls: 'notice', txt: '提交中…' };
			}
			else if (w) {
				var now = Date.now();
				if (now < w.startAt)
					st = { cls: 'notice', txt: '即将复位…' };
				else if (!w.sawDown)
					st = { cls: 'notice', txt: '复位中…' };
				else if (!isUp(p))
					st = { cls: 'notice', txt: '重连中…' };
			}

			r.pill.className = 'label ' + st.cls;
			r.pill.textContent = st.txt;
			r.phy.textContent = p.phy ? (p.phy + ' · ' + p.driver) : (p.driver || '—');
			r.speed.textContent = speedText(p);
			r.cc.textContent = String(p.cc != null ? p.cc : 0);
			var ccRaw = Number(p.cc_raw);
			var ccBase = Number(p.cc_base) || 0;
			if (isFinite(ccRaw)) {
				r.cc.title = ccBase > 0
					? '内核原始计数 ' + ccRaw + '，已减去清零基线 ' + ccBase
					: '内核原始计数 ' + ccRaw;
			}
			r.btn.disabled = !!busy[name] || !!w || isClearing;
			r.btn.textContent = (busy[name] || w) ? '复位中…' : '复位';
			r.clr.disabled = !!busy[name] || !!w || !!clearing[name] || clearingAll || !p.exists;
			r.clr.textContent = (!!clearing[name] || clearingAll) ? '清零中…' : '清零';
		}

		function refresh() {
			return callGetPorts().then(function(res) {
				var list = (res && res.ports) || [];
				var now = Date.now();

				list.forEach(function(p) {
					dataMap[p.name] = p;
					var w = watch[p.name];
					if (w && !busy[p.name]) {
						var down = !isUp(p);
						var ccNow = Number(p.cc) || 0;
						/* 断链瞬间可能正好轮询失败（例如本机经该口访问），
						   所以 carrier_changes 有变化也算已执行复位 */
						if (now >= w.startAt && (down || ccNow !== w.ccBefore))
							w.sawDown = true;

						if (w.sawDown && !down) {
							delete watch[p.name];
							var dcc = Number(p.cc) - Number(w.ccBefore);
							lastLine.textContent = p.name + ' 复位完成：链路已恢复 UP ' + speedText(p)
								+ '（' + nowText() + '，载波变化 +' + (dcc > 0 ? dcc : 0) + ' 次）';
							ui.addNotification(null, E('p', {},
								p.name + ' 复位完成，链路已恢复：UP ' + speedText(p)), 'success');
						}
						else if (now > w.until) {
							delete watch[p.name];
							lastLine.textContent = p.name + ' 复位后等待超时：当前仍未连接（' + nowText() + '）';
							ui.addNotification(null, E('p', {},
								p.name + ' 复位后 ' + Math.round(RECONNECT_WAIT_MS / 1000)
								+ ' 秒内未重新连接，请检查网线或对端设备'), 'warning');
						}
						else if (now >= w.startAt && !w.sawDown && now > w.startAt + NO_DOWN_WAIT_MS) {
							delete watch[p.name];
							lastLine.textContent = p.name + ' 复位后 ' + Math.round(NO_DOWN_WAIT_MS / 1000)
								+ ' 秒内未检测到断链或载波变化，可能未执行（' + nowText() + '）';
							ui.addNotification(null, E('p', {},
								p.name + ' 复位未检测到断链或载波变化，可能未执行，请重试'), 'warning');
						}
					}
					updateRow(p.name);
				});
				syncClearAll();
			}).catch(function() {
				/* 复位造成的短暂断网期间轮询失败属正常，静默等下一次 */
			});
		}

		function doReset(name, ev) {
			if (ev)
				ev.preventDefault();
			if (busy[name] || watch[name] || clearing[name] || clearingAll)
				return Promise.resolve();

			busy[name] = true;
			updateRow(name);
			syncClearAll();
			lastLine.textContent = '正在提交 ' + name + ' 复位请求…';

			return callReloadPort(name).then(function(res) {
				if (res && res.result === 'ok') {
					var delay = Number(res.delay) || 3;
					var now = Date.now();
					if (Number(res.was_carrier) === 1) {
						watch[name] = {
							until: now + delay * 1000 + RECONNECT_WAIT_MS,
							startAt: now + delay * 1000,
							sawDown: false,
							ccBefore: Number(res.cc_before) || 0
						};
						lastLine.textContent = name + ' 将在 ' + delay + ' 秒后开始复位（down → 2 秒 → up）…';
						ui.addNotification(null, E('p', {},
							name + ' 已提交：' + delay + ' 秒后开始复位；若本机经该口上网会短暂断线，链路恢复后页面自动刷新'),
							'info');
					}
					else {
						lastLine.textContent = name + ' 已提交复位（复位前该口未连接，当前保持未连接）';
						ui.addNotification(null, E('p', {},
							name + ' 已提交复位；复位前该口未连接，当前保持未连接'), 'info');
					}
				}
				else {
					var reason = (res && res.reason) || '未知错误';
					lastLine.textContent = name + ' 复位失败：' + reason;
					ui.addNotification(null, E('p', {}, '复位 ' + name + ' 失败：' + reason), 'danger');
				}
			}).catch(function() {
				/* 请求本身没拿到响应（极少见，后端已改成先返回再执行）；仍观察状态 */
				var now = Date.now();
				watch[name] = {
					until: now + RECONNECT_WAIT_MS + NO_DOWN_WAIT_MS,
					startAt: now,
					sawDown: false,
					ccBefore: dataMap[name] ? (Number(dataMap[name].cc) || 0) : 0
				};
				lastLine.textContent = name + ' 复位请求中断，正在确认状态…';
				ui.addNotification(null, E('p', {},
					'复位 ' + name + ' 的请求未收到响应，正在确认状态…'), 'warning');
			}).then(function() {
				delete busy[name];
				return refresh();
			});
		}

		function doClear(name, ev) {
			if (ev)
				ev.preventDefault();
			if (clearingAll || clearing[name] || busy[name] || watch[name])
				return Promise.resolve();
			if (name === 'all' && anyResetActive())
				return Promise.resolve();

			if (name === 'all')
				clearingAll = true;
			else
				clearing[name] = true;

			PORT_NAMES.forEach(updateRow);
			syncClearAll();
			lastLine.textContent = (name === 'all' ? '正在清零全部端口' : '正在清零 ' + name)
				+ ' 的载波变化次数…';

			return callClearCounters(name).then(function(res) {
				if (res && res.result === 'ok') {
					if (name === 'all') {
						var names = (res.ports || []).map(function(x) { return x.name; }).join('、');
						lastLine.textContent = '已清零全部端口（' + (names || 'lan1–lan4')
							+ '）的载波变化次数，显示从现在起重新计数（' + nowText() + '）';
					}
					else {
						lastLine.textContent = '已清零 ' + name + ' 的载波变化次数（内核原始计数 '
							+ res.cc_raw + '，显示从现在起重新计数，' + nowText() + '）';
					}
					ui.addNotification(null, E('p', {},
						'已清零 ' + (name === 'all' ? '全部端口' : name) + ' 的载波变化次数'), 'info');
				}
				else {
					var reason = (res && res.reason) || '未知错误';
					lastLine.textContent = '清零失败：' + reason;
					ui.addNotification(null, E('p', {}, '清零 ' + name + ' 失败：' + reason), 'danger');
				}
			}).catch(function() {
				lastLine.textContent = '清零请求失败，请重试';
				ui.addNotification(null, E('p', {}, '清零请求失败，请重试'), 'danger');
			}).then(function() {
				if (name === 'all')
					clearingAll = false;
				else
					delete clearing[name];
				return refresh();
			});
		}

		function makeRow(name) {
			var pill = E('span', { class: 'label warning' }, '—');
			var phy = E('td', { class: 'td' }, '—');
			var speed = E('td', { class: 'td' }, '—');
			var cc = E('td', { class: 'td', style: 'font-variant-numeric:tabular-nums' }, '0');
			var btn = E('button', {
				class: 'btn cbi-button cbi-button-action',
				style: 'min-width:84px',
				click: function(ev) { return doReset(name, ev); }
			}, '复位');
			var clr = E('button', {
				class: 'btn cbi-button cbi-button-neutral',
				style: 'min-width:72px',
				click: function(ev) { return doClear(name, ev); }
			}, '清零');

			rows[name] = { pill: pill, phy: phy, speed: speed, cc: cc, btn: btn, clr: clr };

			return E('tr', { class: 'tr' }, [
				E('td', { class: 'td' }, [ E('strong', {}, name) ]),
				phy,
				E('td', { class: 'td' }, [ pill ]),
				speed,
				cc,
				E('td', { class: 'td', style: 'white-space:nowrap' }, [ btn, ' ', clr ])
			]);
		}

		var table = E('table', { class: 'table' }, [
			E('tr', { class: 'tr table-titles' }, [
				E('th', { class: 'th' }, '接口'),
				E('th', { class: 'th' }, 'PHY / 驱动'),
				E('th', { class: 'th' }, '链路状态'),
				E('th', { class: 'th' }, '协商速率'),
				E('th', { class: 'th' }, '载波变化次数'),
				E('th', { class: 'th' }, '操作')
			])
		].concat(PORT_NAMES.map(makeRow)));

		var clearAllBtn = E('button', {
			class: 'btn cbi-button cbi-button-neutral',
			click: function(ev) { return doClear('all', ev); }
		}, '全部清零');

		PORT_NAMES.forEach(updateRow);
		syncClearAll();

		var container = E('div', { class: 'cbi-map' }, [
			E('h2', { name: 'content' }, '接口 PHY 复位'),
			E('div', { class: 'cbi-map-descr' },
				'对 LAN 口物理层做复位：ip link set <口> down → 等待 2 秒 → up，'
				+ '让 airoha_eth 重新挂载该口的 PHY / PCS 并重新协商链路，'
				+ '效果等同于拔插一次网线。用于端口掉线后卡在反复重协商、不自愈的情况。'),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, 'LAN 口（lan1–lan4）'),
				table,
				E('div', { style: 'margin-top:10px;display:flex;align-items:center;gap:12px;flex-wrap:wrap' }, [
					clearAllBtn,
					lastLine
				])
			]),

			E('fieldset', { class: 'cbi-section' }, [
				E('legend', {}, '说明'),
				E('ul', { style: 'margin:0;padding-left:20px;line-height:1.8' }, [
					E('li', {}, '只复位以太网物理层（PHY / PCS + 重新协商），不重启接口上的业务，'
						+ 'PPPoE、拨号、桥接、防火墙、Wi-Fi 都不会被重载。'),
					E('li', {}, '点击后后端立刻返回结果，约 3 秒后才开始执行复位（down → 2 秒 → up）；'
						+ '实测 lan1 复位后约 5～8 秒恢复 10G 链路。'),
					E('li', {}, 'lan1 / lan2 当前若已连接，复位期间该口会短暂断链；'
						+ '如果本机正通过该口访问 LuCI，页面会短暂失联，链路恢复后状态自动刷新，无需手动刷新页面。'),
					E('li', {}, '同一时间只允许一个复位任务；本页每 2 秒刷新状态，'
						+ '连接中的口复位后最多自动跟踪 60 秒。'),
					E('li', {}, 'lan4 为交换机内置 PHY（mt7530-mmio，无独立 phydev 节点），同样通过 down / up 复位。'),
					E('li', {}, '载波变化次数来自内核 /sys/class/net/<口>/carrier_changes（只读，驱动不提供清零接口）。'
						+ '“清零”是把当前计数记为本机基线，页面显示从此从 0 重新累计；内核原始计数不变，'
						+ '鼠标悬停数字可看原始值。复位进行中不能清零；重启后内核计数与基线同时归零。')
				])
			])
		]);

		poll.add(refresh, 2);

		return container;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
