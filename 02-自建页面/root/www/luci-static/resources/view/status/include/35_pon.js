'use strict';
'require baseclass';
'require rpc';

var callSensors = rpc.declare({ object: 'luci.airoha_npu', method: 'getSensors', expect: {} });

/* 概览页 include 由 view/status/index.js 扫描本目录自动加载，新增文件无需注册。
   数据来自 luci.airoha_npu.getSensors；rpcd 侧有 3 秒采样窗口，
   同一轮里 10_system.js 与本文件先后调用只会真正采样一次。

   版式：左侧光模块 DDM 五项，右侧上/下行速率大字，底部 TCP/UDP 连接与卸载数。
   用 #wb-pon 作用域限定样式，避免影响同页其它卡片。 */

var PON_CSS = [
	'#wb-pon .row{display:flex;flex-wrap:wrap;align-items:center;gap:.4em 1.2em}',
	'#wb-pon .ddm{flex:1 1 10em;min-width:0}',
	'#wb-pon .ddm>div{display:flex;align-items:baseline;justify-content:space-between;',
	'gap:1em;padding:.62em 0;border-bottom:1px solid rgba(128,128,128,.18)}',
	'#wb-pon .ddm>div:last-child{border-bottom:0}',
	'#wb-pon .k{font-weight:600;white-space:nowrap}',
	'#wb-pon .v{font-variant-numeric:tabular-nums;white-space:nowrap}',
	'#wb-pon .spd{flex:0 0 auto;display:flex;flex-direction:column;justify-content:center;gap:1.05em}',
	'#wb-pon .spd>div{display:flex;align-items:baseline;white-space:nowrap}',
	'#wb-pon .sl{opacity:.6;margin-right:.4em;font-size:.9em}',
	'#wb-pon .sv{font-size:1.45em;font-weight:600;font-variant-numeric:tabular-nums}',
	'#wb-pon .su{opacity:.6;margin-left:.3em;font-size:.85em}',
	'#wb-pon .conn{display:flex;flex-wrap:wrap;gap:0 2em;margin-top:.25em}',
	'#wb-pon .conn>div{display:flex;align-items:baseline;gap:.5em;padding:.5em 0}',
	'#wb-pon .cl{opacity:.6;min-width:2.6em}',
	'#wb-pon .cn{font-size:1.2em;font-weight:600;font-variant-numeric:tabular-nums}',
	'#wb-pon .cu{opacity:.6;font-size:.9em}',
	'#wb-pon .ch{color:#12b05a;font-weight:600;font-size:1.05em}',
	'@media (max-width:375px){#wb-pon .spd{flex-direction:row;gap:0 1.2em;margin-top:.35em}',
	'#wb-pon .sv{font-size:1.25em}}'
].join('');

function fmtTemp(v) {
	var n = Number(v);
	return (v === null || v === undefined || v === '') ? 'N/A'
		: (isNaN(n) ? 'N/A' : n.toFixed(2) + ' \u00b0C');
}

function fmtText(v) {
	return (v === null || v === undefined || v === '') ? 'N/A' : String(v);
}

return baseclass.extend({
	title: _('PON \u5149\u6a21\u5757'),
	prev: null,

	load: function() {
		return L.resolveDefault(callSensors(), {});
	},

	render: function(sensors) {
		var s = sensors || {}, p = this.prev;

		/* 速率靠两次快照相减。若这一轮拿到的仍是上一轮那份（字节数没变），
		   沿用上次的值，免得每两跳闪一次 0.00。 */
		function rate(b, key) {
			if (b === null || b === undefined || isNaN(Number(b)))
				return 'N/A';
			var cur = Number(b);
			if (p && p.dev === s.wan_dev && p[key] !== null && cur >= p[key]) {
				var dt = (Date.now() - p.t) / 1000, db = cur - p[key];
				if (db > 0 && dt > 0)
					return (db / dt / 1048576).toFixed(2);
			}
			return (p && p[key + 'Rate'] != null) ? p[key + 'Rate'] : '0.00';
		}

		var rxRate = rate(s.wan_rx_bytes, 'rx');
		var txRate = rate(s.wan_tx_bytes, 'tx');

		var ddm = [
			[ '收光功率',   fmtText(s.pon_rx_power) ],
			[ '发光功率',   fmtText(s.pon_tx_power) ],
			[ '光模块温度', fmtTemp(s.pon_optics_temp) ],
			[ '偏置电流',   fmtText(s.pon_bias) ],
			[ '供电电压',   fmtText(s.pon_voltage) ]
		].map(function(it) {
			return E('div', {}, [
				E('span', { 'class': 'k' }, [ it[0] ]),
				E('span', { 'class': 'v' }, [ it[1] ])
			]);
		});

		function bigRate(label, val) {
			return E('div', {}, [
				E('span', { 'class': 'sl' }, [ label ]),
				E('span', { 'class': 'sv' }, [ val ]),
				E('span', { 'class': 'su' }, [ 'MiB/s' ])
			]);
		}

		function ctLine(label, all, hw) {
			var n = (all === null || all === undefined || isNaN(Number(all))) ? '\u2014' : String(all);
			var h = (hw === null || hw === undefined || isNaN(Number(hw))) ? '\u2014' : String(hw);
			return E('div', {}, [
				E('span', { 'class': 'cl' }, [ label ]),
				E('span', { 'class': 'cn' }, [ n ]),
				E('span', { 'class': 'cu' }, [ '卸载' ]),
				E('span', { 'class': 'ch' }, [ h ])
			]);
		}

		this.prev = {
			t: Date.now(),
			dev: s.wan_dev,
			rx: s.wan_rx_bytes,
			tx: s.wan_tx_bytes,
			rxRate: rxRate,
			txRate: txRate
		};

		/* 外层 cbi-section + h3 由主题渲染成标题条，与其它卡片观感一致 */
		return E('div', { 'class': 'cbi-section', 'id': 'wb-pon' }, [
			E('style', { 'type': 'text/css' }, [ PON_CSS ]),
			E('h3', {}, [ 'PON' ]),
			E('div', { 'class': 'cbi-section-node' }, [
				E('div', { 'class': 'row' }, [
					E('div', { 'class': 'ddm' }, ddm),
					E('div', { 'class': 'spd' }, [
						bigRate('上行', txRate),
						bigRate('下行', rxRate)
					])
				]),
				E('div', { 'class': 'conn' }, [
					ctLine('TCP', s.ct_tcp, s.ct_tcp_hw),
					ctLine('UDP', s.ct_udp, s.ct_udp_hw)
				])
			])
		]);
	}
});
