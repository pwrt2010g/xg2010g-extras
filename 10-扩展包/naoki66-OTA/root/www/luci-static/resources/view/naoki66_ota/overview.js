'require rpc';'require ui';'require view';'require naoki66_ota.local-upgrade as localUpgrade';'require naoki66_ota.reboot-countdown as rebootCountdown';var CLIENT_BUILD='2026-11-27.01';var LINES=[{id:'direct',label:'直链（GitHub）',url:'https://github.com/'},{id:'g-blfrp',label:'g.blfrp.cn',url:'https://g.blfrp.cn/'},{id:'gh-acmsz',label:'gh.acmsz.top',url:'https://gh.acmsz.top/'},{id:'z321-777',label:'777.z321.cc.cd',url:'https://777.z321.cc.cd/'},{id:'kdns',label:'xsadwsd.kdns.fr',url:'https://xsadwsd.kdns.fr/'},{id:'keleyaa',label:'ghp.keleyaa.com',url:'https://ghp.keleyaa.com/'},{id:'gv-uy',label:'gh.jjj.gv.uy',url:'https://gh.jjj.gv.uy/'},{id:'z321',label:'g.z321.cc.cd',url:'https://g.z321.cc.cd/'},{id:'yylx',label:'git.yylx.win',url:'https://git.yylx.win/'},{id:'gh-proxy',label:'gh-proxy.com',url:'https://gh-proxy.com/'},{id:'ghproxy-net',label:'ghproxy.net',url:'https://ghproxy.net/'},{id:'chenc',label:'github.chenc.dev',url:'https://github.chenc.dev/'},{id:'ghfast',label:'ghfast.top',url:'https://ghfast.top/'}];var LINE_KEY='naoki66-ota-line';var LINE_NOTE='共 %s 条线路：延迟从低到高排列，超时排最后，默认选中第一条；可拖动滑块查看全部。';var STYLE=`
/* keep in sync with notice.js NOTICE_STYLE */
.naoki66-ota {
 width: 100%;
 min-width: 0;
 --ota-accent: var(--primary, #5e72e4);
 --ota-danger: var(--danger, #f5365c);
 --ota-success: var(--success, #2dce89);
 --ota-border: var(--border-color, #dee2e6);
 --ota-inset: var(--section-inset, 1.25rem);
 --ota-gap: var(--field-gap, 1rem);
 --ota-surface: var(--surface-color, #fff);
}
.naoki66-ota .ota-body {
 display: flex;
 flex-direction: column;
 gap: var(--section-gap, 1rem);
 min-width: 0;
}
.naoki66-ota .ota-card {
 position: relative;
 box-sizing: border-box;
 width: 100%;
 min-width: 0;
 max-width: 100%;
 padding: var(--ota-inset);
 border-radius: var(--radius-card, .75rem);
 background-color: var(--ota-surface);
 box-shadow: var(--section-shadow, 0 0 .5rem rgba(0, 0, 0, .12));
 overflow-wrap: anywhere;
 word-break: break-word;
}
.naoki66-ota .ota-status {
 --ota-accent: var(--primary, #5e72e4);
 display: flex;
 flex-direction: column;
 gap: var(--ota-gap);
 overflow: hidden;
 border-left: .25rem solid var(--ota-accent);
 border-inline-start: .25rem solid var(--ota-accent);
 background-color: var(--ota-surface);
 background-image: linear-gradient(180deg,
  color-mix(in srgb, var(--ota-accent) 7%, var(--ota-surface)) 0,
  var(--ota-surface) 70%);
}
.naoki66-ota .ota-status.is-current { --ota-accent: var(--ota-success); }
.naoki66-ota .ota-status.is-error { --ota-accent: var(--ota-danger); }
.naoki66-ota .ota-status.is-idle { --ota-accent: var(--border-emphasis, #8898aa); }
/* First paint, before the background check returns: the neutral primary accent
 * (same as the default) so the card does not flash the error/idle colours. */
.naoki66-ota .ota-status.is-loading { --ota-accent: var(--primary, #5e72e4); }
.naoki66-ota .ota-pill {
 align-self: flex-start;
 max-width: 100%;
 padding: .125rem .625rem;
 border-radius: var(--radius-pill, 999px);
 background-color: var(--surface-muted, #f6f9fc);
 background-color: color-mix(in srgb, var(--ota-accent) 14%, transparent);
 color: var(--text-strong, #32325d);
 color: color-mix(in srgb, var(--ota-accent) 72%, var(--text-strong, #32325d));
 font-size: .75rem;
 font-weight: 600;
 letter-spacing: .02em;
 line-height: 1.6;
 white-space: normal;
 overflow-wrap: anywhere;
}
.naoki66-ota .ota-headline {
 margin: 0;
 padding: 0;
 color: var(--text-strong, #32325d);
 font-size: 1.25rem;
 font-weight: 600;
 line-height: 1.4;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.naoki66-ota .ota-sub {
 margin: 0;
 color: var(--text-color, #525f7f);
 font-size: .875rem;
 line-height: 1.6;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.naoki66-ota .ota-actions {
 justify-content: flex-start;
 padding: 0;
 gap: var(--control-gap, .5rem);
}
.naoki66-ota .ota-local-actions {
 display: flex;
 flex-wrap: wrap;
 margin-block-start: .875rem;
}
.naoki66-ota .ota-actions > .btn {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 min-height: 2.75rem;
 max-width: 100%;
 white-space: normal;
 text-align: center;
 text-decoration: none;
 overflow-wrap: anywhere;
}
.naoki66-ota .ota-card-title {
 margin: 0 0 .875rem;
 padding: 0;
 color: var(--text-strong, #32325d);
 font-size: .9375rem;
 font-weight: 600;
 line-height: 1.5;
}
.naoki66-ota .ota-facts {
 display: grid;
 grid-template-columns: minmax(5.5rem, 9rem) minmax(0, 1fr);
 gap: .625rem var(--ota-gap);
 margin: 0;
}
.naoki66-ota .ota-facts dt {
 margin: 0;
 color: var(--muted-text, #626f80);
 font-size: .8125rem;
 font-weight: 500;
 line-height: 1.6;
 overflow-wrap: anywhere;
}
.naoki66-ota .ota-facts dd {
 margin: 0;
 min-width: 0;
 color: var(--text-strong, #32325d);
 font-size: .875rem;
 line-height: 1.6;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.naoki66-ota .ota-mono {
 font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
 font-size: .8125rem;
 word-break: break-all;
 overflow-wrap: anywhere;
}
.naoki66-ota .ota-pre {
 box-sizing: border-box;
 max-height: 20rem;
 overflow-y: auto;
 font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
 margin: 0;
 padding: .75rem 1rem;
 background-color: var(--surface-inset, #f4f5f7);
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.7;
 white-space: pre-wrap;
 overflow-wrap: anywhere;
 word-break: break-word;
 border: 0;
 border-radius: var(--radius-control, .375rem);
}
.naoki66-ota .ota-descr {
 display: flex;
 align-items: baseline;
 justify-content: space-between;
 gap: 1rem;
}
.naoki66-ota .ota-descr-text { min-width: 0; }
.naoki66-ota .ota-build {
 flex: none;
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 line-height: 1.6;
 white-space: nowrap;
}
.naoki66-ota .ota-check-inline {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 min-height: 2.25rem;
 margin-left: .625rem;
 margin-inline-start: .625rem;
 padding: 0 .625rem;
 font-size: .75rem;
 line-height: 1.4;
 white-space: nowrap;
 vertical-align: middle;
}
.ota-modal .ota-lines {
 margin: .75rem 0 .25rem;
 padding: .75rem .75rem .5rem;
 overflow-x: auto;
 background-color: var(--surface-inset, #f4f5f7);
 border-radius: var(--radius-control, .375rem);
}
.ota-modal .ota-lines-head {
 display: flex;
 align-items: center;
 justify-content: flex-start;
 gap: .75rem;
 margin-bottom: .25rem;
}
.ota-modal .ota-lines-title {
 margin-right: auto;
 margin-inline-end: auto;
 color: var(--text-strong, #32325d);
 font-size: .8125rem;
 font-weight: 600;
}
.ota-modal .ota-line-auto {
 margin-inline-start: .375rem;
 padding: 0 .25rem;
 border: 1px solid currentColor;
 border-radius: .25rem;
 font-size: .75rem;
 font-weight: 600;
 white-space: nowrap;
}
/* Always-visible download-line list. The viewport is exactly six rows tall
 * (6 × 2.25rem, no gap, 1px separators folded into the row box) so it never
 * clips a row in half while the remaining mirrors stay reachable by wheel or
 * the thin styled scrollbar. Row ORDER is owned by _applyOrder(), not CSS. */
.ota-modal .ota-line-list {
 max-height: 13.5rem;
 overflow-y: auto;
 overscroll-behavior: contain;
 border: 1px solid var(--ota-border);
 border-radius: var(--radius-control, .375rem);
 background-color: var(--ota-surface);
 scrollbar-width: thin;
 scrollbar-color: color-mix(in srgb, var(--muted-text, #626f80) 45%, transparent) transparent;
}
.ota-modal .ota-line-list::-webkit-scrollbar {
 width: .5rem;
}
.ota-modal .ota-line-list::-webkit-scrollbar-thumb {
 border-radius: 999px;
 background-color: color-mix(in srgb, var(--muted-text, #626f80) 45%, transparent);
}
.ota-modal .ota-line-list::-webkit-scrollbar-track {
 background-color: transparent;
}
/* 2.25rem doubles as the minimum touch target, so the six-row viewport is
 * also the accessible one. The separator lives inside the box (border-bottom
 * on a border-box row) to keep the arithmetic exact. */
.ota-modal .ota-line {
 display: flex;
 align-items: center;
 gap: .5rem;
 box-sizing: border-box;
 min-height: 2.25rem;
 padding: 0 .625rem;
 border-bottom: 1px solid var(--border-muted, #e9ecef);
 background-color: transparent;
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.4;
 white-space: nowrap;
 cursor: pointer;
}
.ota-modal .ota-line:last-child { border-bottom: 0; }
.ota-modal .ota-line:hover {
 background-color: color-mix(in srgb, var(--primary, #5e72e4) 6%, transparent);
}
.ota-modal .ota-line.is-selected {
 background-color: color-mix(in srgb, var(--primary, #5e72e4) 10%, transparent);
 box-shadow: inset .1875rem 0 0 var(--primary, #5e72e4);
}
.ota-modal .ota-line:focus-visible {
 outline: 2px solid var(--primary, #5e72e4);
 outline-offset: -2px;
}
.ota-modal .ota-line.is-dead .ota-line-label,
.ota-modal .ota-line.is-dead .ota-line-rank {
 color: var(--muted-text, #626f80);
}
.ota-modal .ota-line-rank {
 flex: none;
 min-width: 1.25rem;
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 font-variant-numeric: tabular-nums;
 text-align: right;
 text-align: end;
}
/* Row one is the line auto mode will use, so its rank is tinted like the
 * latency pill instead of shouting with a second badge. */
.ota-modal .ota-line.is-best .ota-line-rank {
 color: color-mix(in srgb, var(--success, #2dce89) 72%, var(--text-strong, #32325d));
 font-weight: 600;
}
.ota-modal .ota-line-label {
 display: inline-flex;
 align-items: center;
 gap: .375rem;
 flex: 1 1 auto;
 min-width: 0;
 overflow: hidden;
 text-overflow: ellipsis;
}
.ota-modal .ota-line > .ota-lat { flex: none; }
.ota-modal .ota-lat {
 display: inline-flex;
 align-items: center;
 gap: .25rem;
 padding: .0625rem .5rem;
 border-radius: var(--radius-pill, 999px);
 background-color: var(--surface-active, #e4e9ee);
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 line-height: 1.6;
 white-space: nowrap;
}
.ota-modal .ota-lat::before {
 content: '';
 width: .375rem;
 height: .375rem;
 border-radius: 50%;
 background-color: currentColor;
}
.ota-modal .ota-lat.is-fast {
 background-color: var(--surface-active, #e4e9ee);
 background-color: color-mix(in srgb, var(--success, #2dce89) 14%, transparent);
 color: var(--text-strong, #32325d);
 color: color-mix(in srgb, var(--success, #2dce89) 72%, var(--text-strong, #32325d));
}
.ota-modal .ota-lat.is-mid {
 background-color: var(--surface-active, #e4e9ee);
 background-color: color-mix(in srgb, var(--warning, #fb6340) 14%, transparent);
 color: var(--text-strong, #32325d);
 color: color-mix(in srgb, var(--warning, #fb6340) 78%, var(--text-strong, #32325d));
}
.ota-modal .ota-lat.is-slow {
 background-color: var(--surface-active, #e4e9ee);
 background-color: color-mix(in srgb, var(--danger, #f5365c) 12%, transparent);
 color: var(--text-strong, #32325d);
 color: color-mix(in srgb, var(--danger, #f5365c) 78%, var(--text-strong, #32325d));
}
.ota-modal .ota-mirror-note {
 margin: .5rem 0 0;
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 line-height: 1.6;
 white-space: normal;
}
.ota-callout {
 --callout-accent: var(--primary, #5e72e4);
 box-sizing: border-box;
 min-width: 0;
 max-width: 100%;
 padding: .75rem 1rem;
 border-left: .2rem solid var(--callout-accent);
 border-inline-start: .2rem solid var(--callout-accent);
 border-radius: var(--radius-control, .375rem);
 background-color: var(--surface-inset, #f4f5f7);
 background-color: color-mix(in srgb, var(--callout-accent) 9%, var(--surface-color, #fff));
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.65;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.ota-callout.ota-callout--warning { --callout-accent: var(--warning, #fb6340); }
.ota-callout.ota-callout--danger { --callout-accent: var(--danger, #f5365c); }
.ota-callout > strong {
 display: block;
 margin-bottom: .25rem;
 color: var(--text-strong, #32325d);
 font-weight: 600;
}
.ota-callout > strong.ota-callout-title {
 display: flex;
 align-items: center;
 gap: .375rem;
}
.ota-callout-title .ota-icon {
 width: 1.05em;
 height: 1.05em;
 color: var(--callout-accent, currentColor);
}
.ota-callout.ota-callout--danger > strong,
.ota-callout.ota-callout--danger > p { color: var(--danger, #f5365c); }
.ota-callout > p { margin: 0; }
.ota-modal {
 display: flex;
 flex-direction: column;
 gap: var(--field-gap, 1rem);
 min-width: 0;
 max-width: 100%;
}
.ota-modal > * { min-width: 0; max-width: 100%; }
/* Explicit glyph + heading at the top of a dialog body. LuCI draws the modal
 * title itself from a plain string, so the icon rides on this row instead of
 * trying to decorate the framework's title node. */
.ota-modal .ota-modal-head {
 display: flex;
 align-items: center;
 gap: .5rem;
 margin: 0;
 color: var(--text-strong, #32325d);
 font-size: 1rem;
 font-weight: 600;
 line-height: 1.4;
}
.ota-modal .ota-modal-head .ota-icon {
 width: 1.35em;
 height: 1.35em;
 color: var(--primary, #5e72e4);
}
.ota-modal .ota-lede {
 margin: 0;
 color: var(--text-color, #525f7f);
 font-size: .875rem;
 line-height: 1.65;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.ota-modal .ota-check {
 display: flex;
 align-items: center;
 gap: .5rem;
 margin: 0;
 color: var(--text-strong, #32325d);
 font-weight: 600;
 line-height: 1.5;
 cursor: pointer;
}
.ota-modal .ota-check input { flex: none; margin: 0; }
.ota-modal .ota-note {
 margin: 0;
 padding-left: .75rem;
 padding-inline-start: .75rem;
 border-left: 2px solid var(--border-muted, #e9ecef);
 border-inline-start: 2px solid var(--border-muted, #e9ecef);
 color: var(--muted-text, #626f80);
 font-size: .8125rem;
 line-height: 1.65;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.ota-modal .ota-modal-actions {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 justify-content: flex-end;
 gap: var(--action-gap, .75rem);
 padding-top: var(--control-gap, .5rem);
}
.ota-modal .ota-modal-actions .btn {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 min-height: 2.75rem;
 max-width: 100%;
 white-space: normal;
 text-align: center;
 text-decoration: none;
 overflow-wrap: anywhere;
}
.ota-modal .ota-modal-actions .btn:not(.cbi-button) {
 color: var(--text-strong, #32325d);
 background-color: var(--surface-muted, #f6f9fc);
 border: 1px solid var(--border-color, #dee2e6);
}
.ota-modal .ota-progress-head {
 display: flex;
 flex-wrap: wrap;
 align-items: baseline;
 justify-content: space-between;
 gap: .25rem 1rem;
 min-width: 0;
}
.ota-modal .ota-percent {
 color: var(--primary, #5e72e4);
 font-size: 1.75rem;
 font-weight: 600;
 line-height: 1.1;
 font-variant-numeric: tabular-nums;
}
.ota-modal .ota-bytes {
 color: var(--muted-text, #626f80);
 font-size: .8125rem;
 font-variant-numeric: tabular-nums;
 overflow-wrap: anywhere;
}
.ota-modal .ota-bar {
 position: relative;
 width: 100%;
 height: .5rem;
 border-radius: var(--radius-pill, 999px);
 background-color: var(--progress-bg, #e9ecef);
 overflow: hidden;
}
.ota-modal .ota-bar > span {
 display: block;
 width: 0;
 height: 100%;
 border-radius: inherit;
 background-color: var(--progress-fill, var(--primary, #5e72e4));
 transition: width .3s ease;
}
.ota-modal .ota-progress-detail {
 margin: 0;
 color: var(--text-color, #525f7f);
 font-size: .875rem;
 line-height: 1.6;
 overflow-wrap: anywhere;
}
.ota-modal .ota-wait {
 margin: .75rem 0 0;
 color: var(--text-strong, #32325d);
 font-size: .875rem;
 font-weight: 600;
 line-height: 1.6;
}
.ota-modal .ota-countdown {
 margin: .25rem 0 0;
 color: var(--muted-text, #626f80);
 font-size: .8125rem;
 line-height: 1.6;
}
.ota-modal.ota-local-flashing { gap: .75rem; }
.ota-local-flashing .ota-flash-summary {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 justify-content: space-between;
 gap: .5rem 1rem;
 padding: .875rem 1rem;
 border: 1px solid var(--border-color, #dee2e6);
 border-radius: var(--radius-control, .5rem);
 background-color: var(--surface-inset, transparent);
}
.ota-local-flashing .ota-wait {
 display: flex;
 align-items: baseline;
 gap: .625rem;
 flex: 1 1 14rem;
 min-width: 0;
 margin: 0;
 overflow-wrap: anywhere;
}
.ota-local-flashing .ota-wait::before {
 content: '';
 flex: 0 0 .45rem;
 height: .45rem;
 align-self: center;
 border-radius: 50%;
 background-color: var(--primary, #5e72e4);
 box-shadow: 0 0 0 .1875rem color-mix(in srgb, var(--primary, #5e72e4) 20%, transparent);
}
.ota-local-flashing .ota-countdown {
 box-sizing: border-box;
 max-width: 100%;
 margin: 0;
 padding: .25rem .625rem;
 border-radius: var(--radius-pill, 999px);
 background-color: color-mix(in srgb, var(--primary, #5e72e4) 14%, transparent);
 color: var(--text-color, inherit);
 font-variant-numeric: tabular-nums;
 overflow-wrap: anywhere;
}
.ota-local-flashing .ota-callout {
 margin: 0;
 padding: .5rem .75rem;
 background-color: color-mix(in srgb, var(--callout-accent) 12%, transparent);
}
.ota-local-flashing .ota-flash-footer {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 justify-content: space-between;
 gap: .25rem .75rem;
}
.ota-local-flashing .ota-flash-links { display: flex; flex-wrap: wrap; gap: 0 .75rem; }
.ota-local-flashing .ota-flash-links a {
 display: inline-flex;
 align-items: center;
 min-height: 2.75rem;
 color: var(--link-color, revert);
 text-decoration: underline;
 text-underline-offset: .16em;
}
.ota-local-flashing .ota-flash-links a:focus-visible {
 outline: 2px solid currentColor;
 outline-offset: 2px;
}
.ota-modal .ota-callout > p.ota-err-msg { color: var(--text-color, #525f7f); }
.ota-modal .ota-callout > p.ota-err-detail {
 margin-top: .375rem;
 color: var(--muted-text, #626f80);
 font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
 font-size: .75rem;
 line-height: 1.5;
 overflow-wrap: anywhere;
 word-break: break-word;
}
/* Donation block, rendered at the bottom of the version card. Responsive by
 * construction: the text and the QR tiles sit side by side only while the
 * card is wide enough, and wrap to a stacked column on narrow screens.
 * flex-wrap plus min-width:0 on the text is what makes that safe -- the old
 * always-row layout overflowed because the text could not shrink below its
 * longest word.
 * PROTECTED: these rules belong to the donation block -- do not remove or
 * weaken them. See the DONATION NOTICE above _renderDonate(). */
.naoki66-ota .ota-donate {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 gap: 1rem 1.5rem;
 margin-top: 1rem;
 padding-top: 1rem;
 border-top: 1px solid var(--border-muted, #e9ecef);
}
/* Two sentences, on purpose: the copy is split at the ❤️ so a wide card never
 * renders it as one ~85-character line, and line breaking is balanced so a
 * narrower card cannot leave a two-glyph remnant on the last line. */
.naoki66-ota .ota-donate-text {
 display: flex;
 flex-direction: column;
 gap: .125rem;
 /* Grow into the leftover space, but never shrink below a readable column
  * (that floor is what forces the wrap to a stacked layout on phones). */
 flex: 1 1 18rem;
 min-width: 0;
 margin: 0;
 color: var(--muted-text, #626f80);
 font-size: .8125rem;
 line-height: 1.7;
 overflow-wrap: anywhere;
 word-break: break-word;
 text-wrap: pretty;
}
@supports (text-wrap: balance) {
 .naoki66-ota .ota-donate-text p { text-wrap: balance; }
}
.naoki66-ota .ota-donate-text p {
 margin: 0;
}
.naoki66-ota .ota-donate-qr {
 display: flex;
 flex-wrap: wrap;
 /* Sized by its two 7.5rem tiles; allowed to shrink (not flex:none) so the
  * pair drops to its own wrapped row instead of pushing the text out. */
 flex: 0 1 auto;
 align-items: center;
 gap: .75rem;
 margin-inline-start: auto;
}
@media (max-width: 560px) {
 .naoki66-ota .ota-donate-qr { margin-inline-start: 0; }
}
.naoki66-ota .ota-qr {
 display: flex;
 flex-direction: column;
 align-items: center;
 gap: .375rem;
 min-width: 0;
}
/* Spell out the click affordance next to the tiles; the frames themselves only
 * recolour their border on hover, which reads as decoration. The circled plus
 * is the conventional "zoom in" mark and stays monochrome in both themes. */
.naoki66-ota .ota-qr-hint {
 display: inline-flex;
 align-items: center;
 gap: .3125rem;
 align-self: center;
 max-width: 100%;
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 font-weight: 500;
 line-height: 1.4;
 white-space: nowrap;
}
.naoki66-ota .ota-qr-hint::before {
 content: '+';
 display: inline-flex;
 flex: none;
 align-items: center;
 justify-content: center;
 width: .9375rem;
 height: .9375rem;
 border: 1px solid currentColor;
 border-radius: 50%;
 font-size: .75rem;
 font-weight: 500;
 line-height: 1;
}
.naoki66-ota .ota-qr-frame {
 /* This frame is a <button>, and the Argon theme fixes EVERY bare button
  * at height: 2.5rem with line-height: 1.5rem -- the QR image then spills
  * out of the locked box and paints over the next card. Re-assert the box
  * here; the higher specificity wins over the theme's bare "button" rule. */
 box-sizing: border-box;
 display: block;
 width: 7.5rem;
 max-width: 100%;
 height: auto;
 min-height: 0;
 padding: .375rem;
 margin: 0;
 line-height: 0;
 cursor: zoom-in;
 background-color: #fff;
 border: 1px solid var(--border-color, #dee2e6);
 border-radius: var(--radius-control, .375rem);
 transition: border-color .15s ease, box-shadow .15s ease;
}
.naoki66-ota .ota-qr-frame:hover,
.naoki66-ota .ota-qr-frame:focus-visible {
 border-color: color-mix(in srgb, var(--primary, #5e72e4) 55%, var(--border-color, #dee2e6));
 box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary, #5e72e4) 18%, transparent);
}
.naoki66-ota .ota-qr-frame img {
 display: block;
 width: 100%;
 height: auto;
 /* QRs are square: reserving the box avoids layout shift while the image
  * is still loading on slow mobile connections. */
 aspect-ratio: 1 / 1;
 border-radius: .25rem;
}
.naoki66-ota .ota-qr-label {
 display: inline-flex;
 align-items: center;
 gap: .3125rem;
 color: var(--text-strong, #32325d);
 font-size: .75rem;
 font-weight: 600;
 line-height: 1.4;
 white-space: nowrap;
}
.naoki66-ota .ota-qr-label::before {
 content: '';
 flex: none;
 width: .5rem;
 height: .5rem;
 border-radius: 50%;
 background-color: var(--qr-dot, #1677ff);
}
.naoki66-ota .ota-qr--alipay { --qr-dot: #1677ff; }
.naoki66-ota .ota-qr--wechat { --qr-dot: #07c160; }
.ota-modal.ota-qr-modal img {
 box-sizing: border-box;
 display: block;
 width: min(20rem, 72vw);
 height: auto;
 margin: 0 auto;
 padding: .5rem;
 background-color: #fff;
 border-radius: var(--radius-control, .375rem);
 cursor: zoom-out;
}
.ota-modal.ota-qr-modal .button-row {
 justify-content: center;
 margin: .75rem 0 0;
}
@media screen and (max-width: 600px) {
 .naoki66-ota .ota-headline { font-size: 1.125rem; }
 .naoki66-ota .ota-descr { flex-wrap: wrap; }
 .naoki66-ota .ota-build { margin-left: auto; margin-inline-start: auto; }
 .naoki66-ota .ota-facts { grid-template-columns: minmax(0, 1fr); gap: .125rem; }
 .naoki66-ota .ota-facts dd { margin-bottom: .625rem; }
 .naoki66-ota .ota-facts dd:last-child { margin-bottom: 0; }
 .naoki66-ota .ota-actions > .btn { flex: 1 1 100%; }
 .ota-modal .ota-modal-actions .btn { flex: 1 1 100%; }
 .ota-modal .ota-versions { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: no-preference) {
 @keyframes ota-rise {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
 }
 .naoki66-ota .ota-card { animation: ota-rise .28s ease both; }
 .naoki66-ota .ota-body > .ota-card:nth-child(2) { animation-delay: .05s; }
 .naoki66-ota .ota-body > .ota-card:nth-child(3) { animation-delay: .1s; }
}
/* ── Icons ────────────────────────────────────────────────────────────────
 * Stroked 1.5-unit glyphs in a 24x24 box, drawn with stroke=currentColor so
 * they inherit whatever colour the container sets. Buttons cannot carry an
 * inline icon node: the check button rewrites its own textContent and the
 * local-upload button hands its firstChild to ui.uploadFile(), so button
 * glyphs come from a ::before mask instead and survive those rewrites. */
.naoki66-ota .ota-icon {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 flex: none;
 width: 1.15em;
 height: 1.15em;
 color: var(--ota-accent, var(--primary, #5e72e4));
}
.naoki66-ota .ota-icon svg {
 width: 100%;
 height: 100%;
 display: block;
 fill: none;
 stroke: currentColor;
 stroke-width: 1.7;
 stroke-linecap: round;
 stroke-linejoin: round;
}
.naoki66-ota .ota-page-title {
 display: flex;
 align-items: center;
 gap: .5rem;
}
.naoki66-ota .ota-page-title .ota-icon { width: 1.3em; height: 1.3em; }
.naoki66-ota .ota-card-title {
 display: flex;
 align-items: center;
 gap: .5rem;
}
.naoki66-ota .ota-card-title .ota-icon { color: var(--ota-accent); }
.naoki66-ota .ota-pill {
 display: inline-flex;
 align-items: center;
 gap: .375rem;
}
.naoki66-ota .ota-pill .ota-icon { width: 1em; height: 1em; color: currentColor; }
/* Button glyphs: mask-based so a textContent rewrite cannot drop them. */
.naoki66-ota .ota-btn-ico {
 position: relative;
 padding-inline-start: 2.25rem;
}
.naoki66-ota .ota-btn-ico::before {
 content: "";
 position: absolute;
 inset-inline-start: .75rem;
 top: 50%;
 width: 1.05em;
 height: 1.05em;
 transform: translateY(-50%);
 background-color: currentColor;
 -webkit-mask-repeat: no-repeat;
 mask-repeat: no-repeat;
 -webkit-mask-position: center;
 mask-position: center;
 -webkit-mask-size: contain;
 mask-size: contain;
 pointer-events: none;
}
.naoki66-ota .ota-btn-ico--download::before {
 -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v12M7 11l5 5 5-5M4 20h16'/%3E%3C/svg%3E");
 mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v12M7 11l5 5 5-5M4 20h16'/%3E%3C/svg%3E");
}
.naoki66-ota .ota-btn-ico--refresh::before {
 -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7'/%3E%3C/svg%3E");
 mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7'/%3E%3C/svg%3E");
}
.naoki66-ota .ota-btn-ico--external::before {
 -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'/%3E%3C/svg%3E");
 mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'/%3E%3C/svg%3E");
}
.naoki66-ota .ota-btn-ico--upload::before {
 -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 20V8M7 12l5-5 5 5M4 4h16'/%3E%3C/svg%3E");
 mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 20V8M7 12l5-5 5 5M4 4h16'/%3E%3C/svg%3E");
}
/* Facts become a two-column label/value grid with a soft divider, so the
 * version block reads as a spec sheet instead of a run of loose lines.
 * gap is zeroed: the row dividers are the dt/dd bottom borders, which must
 * butt against each other (the old .625rem row gap would break the lines). */
.naoki66-ota .ota-facts {
 border: 1px solid var(--ota-border);
 border-radius: var(--radius-sm, .5rem);
 overflow: hidden;
 gap: 0;
}
.naoki66-ota .ota-facts dt {
 align-self: stretch;
 display: flex;
 align-items: center;
 gap: .375rem;
 padding: .5rem .75rem;
 background-color: var(--surface-muted, #f6f9fc);
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 border-bottom: 1px solid var(--ota-border);
}
.naoki66-ota .ota-facts dt .ota-icon {
 width: .95em;
 height: .95em;
 color: var(--ota-accent);
 opacity: .85;
}
.naoki66-ota .ota-facts dd {
 display: flex;
 align-items: center;
 gap: .5rem;
 padding: .5rem .75rem;
 margin: 0;
 border-bottom: 1px solid var(--ota-border);
 min-width: 0;
}
.naoki66-ota .ota-facts dt:last-of-type,
.naoki66-ota .ota-facts dd:last-of-type { border-bottom: 0; }
@media (max-width: 640px) {
 .naoki66-ota .ota-facts dt { border-bottom: 0; padding-bottom: 0; background-color: transparent; }
 .naoki66-ota .ota-facts dd { padding-top: .125rem; }
}
`;var ICONS={upgrade:'<path d="M7 17a4 4 0 0 1 .8-7.9 5.5 5.5 0 0 1 10.6 1.5A3.6 3.6 0 0 1 18 17"/><path d="M12 11v7M9.5 15.5 12 18l2.5-2.5"/>',current:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.6"/>',available:'<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',alert:'<path d="M12 4 2.8 19.2h18.4L12 4z"/><path d="M12 10v4M12 17h.01"/>',unknown:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9.4a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2 1-1.2 1.9M12 17h.01"/>',local:'<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19"/><path d="M12 11v6M9.5 14.5 12 17l2.5-2.5"/>',info:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 11v5M12 8h.01"/>',notes:'<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19"/><path d="M9 12h7M9 16h5"/>',chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',download:'<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 20h14"/>',refresh:'<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',flash:'<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',image:'<path d="M12 3 3 7.5v9L12 21l9-4.5v-9L12 3z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',size:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path d="M9 9h6v6H9z"/>',calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',shield:'<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3z"/><path d="M9.5 12l1.8 1.8L15 10"/>'};function otaIcon(name){var el=E('span',{'class':'ota-icon','aria-hidden':'true'});el.innerHTML='<svg viewBox="0 0 24 24" focusable="false">'+(ICONS[name]||ICONS.info)+'</svg>';return el;}
function otaModalHead(name,text){return E('div',{'class':'ota-modal-head'},[otaIcon(name),text]);}
var callStatus=rpc.declare({object:'luci.naoki66_ota',method:'status',params:['force']});var callCachedStatus=rpc.declare({object:'luci.naoki66_ota',method:'cached_status'});var callDownload=rpc.declare({object:'luci.naoki66_ota',method:'download',params:['mirror','name','wipe']});var callMirrors=rpc.declare({object:'luci.naoki66_ota',method:'mirrors'});var callDownloadStatus=rpc.declare({object:'luci.naoki66_ota',method:'download_status'});var callCancel=rpc.declare({object:'luci.naoki66_ota',method:'cancel'});var callUpgrade=rpc.declare({object:'luci.naoki66_ota',method:'upgrade',params:['keep_config']});function formatSize(bytes){if(!bytes)
return'-';return(bytes/1048576).toFixed(1)+' MiB';}
function canAnimate(){try{if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)
return false;return typeof document.createElement('div').animate==='function';}
catch(e){return false;}}
function formatTime(value){if(!value)
return'-';try{return new Date(value).toLocaleString();}
catch(e){return value;}}
var STATUS_LOOKS=[2000,3000,4000,5000,6000,8000,10000,12000,16000];var LOAD_TIMEOUT=1500;function callout(kind,title,text){var body=[];var modifier=kind?' ota-callout--'+kind:'';if(title)
body.push(E('strong',{'class':'ota-callout-title'},[otaIcon(kind==='warning'?'alert':'info'),title]));if(text)
body.push(E('p',{},text));return E('div',{'class':'ota-callout'+modifier},body);}
function wipeWarning(forced){return forced?callout('danger',_('已选择强制保留当前配置'),_('当前配置与目标固件不兼容、兼容性无法确认或发布方要求重置，你选择了强制保留。升级后可能出现配置不兼容甚至无法启动，请先备份。')):callout('danger',_('本次更新不能保留配置'),_('当前配置与目标固件不兼容、兼容性无法确认或发布方要求重置。默认不保留配置，升级后网络、Wi-Fi、密码等设置将恢复默认，请先备份。'));}
return view.extend({load:function(){var pending=callCachedStatus().catch(function(){return null;});return Promise.race([pending,new Promise(function(resolve){window.setTimeout(function(){resolve(null);},LOAD_TIMEOUT);})]);},render:function(res){this._data=res||null;this._loading=false;this._checking=false;this._testing=false;this._lineData=null;this._lineRowsEl=null;this._latEls={};this._rankEls={};this._lineEls={};this._autoBadgeEls={};this._line='direct';this._lineMode='auto';this._autoPick=null;this._lineTestState='pending';this._statusRetry=0;try{var saved=window.localStorage.getItem(LINE_KEY);for(var i=0;i<LINES.length;i++)
if(LINES[i].id===saved)
this._line=saved;}
catch(e){}
this._bodyEl=E('div',{'class':'ota-body'});this._renderStatus();this._testLines();this.refreshStatus();return E('div',{'class':'cbi-map naoki66-ota'},[E('style',{},STYLE),E('h2',{'class':'ota-page-title'},[otaIcon('upgrade'),_('在线升级')]),E('div',{'class':'cbi-map-descr ota-descr'},[E('span',{'class':'ota-descr-text'},[_('从固件发布页获取与当前设备匹配的最新镜像，下载并校验后使用 sysupgrade 升级。'),' ',_('升级过程中请不要断电。')]),E('span',{'class':'ota-build'},_('前端脚本版本 %s').format(CLIENT_BUILD))]),E('div',{'class':'ota-body'},[this._bodyEl,E('section',{'class':'ota-card'},[E('h3',{'class':'ota-card-title'},[otaIcon('local'),_('本地升级')]),E('p',{'class':'ota-sub'},_('从电脑上传本地固件，校验通过后再确认刷写。')),E('div',{'class':'ota-actions ota-local-actions'},localUpgrade.renderButton())])])]);},refreshStatus:function(){var self=this;return callCachedStatus().then(function(res){var data=res||{};self._takeSelfLines(data.self_lines);if(data.pending===true){self._data=data;self._renderStatus();self._scheduleStatusRetry();return;}
self._statusRetry=0;self._data=data;self._renderStatus();}).catch(function(err){var had=self._data&&self._data.ok;var msg='';try{msg=err?((err.message!=null)?''+err.message:''+err):'';}
catch(e){}
if(had)
return;self._data={ok:false,error:msg?_('检查更新失败：%s').format(msg):_('检查更新失败，请检查网络后重试')};self._renderStatus();});},_scheduleStatusRetry:function(){var self=this;var n=this._statusRetry||0;var delay=STATUS_LOOKS[n];if(delay==null)
return;this._statusRetry=n+1;window.setTimeout(function(){if(self._bodyEl&&self._bodyEl.isConnected)
self.refreshStatus();},delay);},_renderStatus:function(){var self=this;var data=this._data||{};var cur=data.current||{};var latest=data.latest||null;var canUpgrade=data.ok&&data.enabled!==false&&latest&&data.update;var state='';var pill,headline,sub,pillIcon='unknown';while(this._bodyEl.firstChild)
this._bodyEl.removeChild(this._bodyEl.firstChild);if(!data.checked_at&&!data.latest&&!data.error&&data.enabled!==false){state='is-idle';pill=_('尚未检查');headline=_('暂无检查结果');sub=_('可点「检查更新」立即查询；后台检查完成后本页会自动更新。');}
else if(!data.ok){state='is-error';pillIcon='alert';pill=_('检查失败');headline=_('无法检查更新');sub=data.error||_('未知错误');}
else if(data.enabled===false){state='is-idle';pill=_('已禁用');headline=_('在线升级已禁用');sub=_('在 /etc/config/naoki66-ota 中将 enabled 设为 1 后重新检查。');}
else if(!latest){state='is-idle';pillIcon='unknown';pill=_('无匹配镜像');headline=_('发布页没有匹配当前设备的镜像');sub=_('设备：%s').format(cur.board||cur.model||'?');}
else if(canUpgrade){pillIcon='available';pill=_('可升级');headline=_('发现新固件');sub=_('当前 %s，最新 %s').format(cur.revision||_('未知版本'),latest.version||'?');}
else{state='is-current';pillIcon='current';pill=_('已是最新');headline=_('当前已是最新固件');sub=_('当前版本 %s').format(cur.revision||_('未知版本'));}
var statusNodes=[E('span',{'class':'ota-pill'},[otaIcon(pillIcon),pill]),E('h3',{'class':'ota-headline'},headline),E('p',{'class':'ota-sub'},sub)];if(data.warning)
statusNodes.push(callout('warning',_('检查提示'),data.warning+(data.stale?_('（以上为上次检查结果）'):'')));if(canUpgrade&&latest.wipe===true)
statusNodes.push(wipeWarning());if(latest&&!latest.sha256)
statusNodes.push(callout('warning',_('将跳过固件校验'),_('发布页没有提供 SHA256，升级前无法验证固件完整性。建议确认发布页后再继续。')));var actions=[];if(canUpgrade)
actions.push(E('button',{'class':'btn cbi-button cbi-button-positive ota-btn-ico ota-btn-ico--download','click':ui.createHandlerFn(this,'handleDownload')},_('下载并升级')));if(data.release_url)
actions.push(E('a',{'class':'btn cbi-button ota-btn-ico ota-btn-ico--external','href':data.release_url,'target':'_blank','rel':'noopener noreferrer'},_('打开发布页')));if(actions.length)
statusNodes.push(E('div',{'class':'cbi-page-actions ota-actions'},actions));this._bodyEl.appendChild(E('div',{'class':'ota-card ota-status '+state,'role':'status','aria-live':'polite'},statusNodes));var facts=E('dl',{'class':'ota-facts'});function fact(label,value,mono,iconName){facts.appendChild(E('dt',{},[otaIcon(iconName||'info'),E('span',{},label)]));facts.appendChild(E('dd',{},mono?E('span',{'class':'ota-mono'},value):value));}
fact(_('设备'),cur.model||cur.board||'-',false,'chip');fact(_('当前版本'),cur.revision||(data.ok?_('未知（本地构建或版本号未写入）'):'-'),true,'info');if(latest){fact(_('最新版本'),latest.version||'-',true,'available');fact(_('镜像'),latest.name||'-',true,'image');fact(_('大小'),formatSize(latest.size),false,'size');fact(_('发布时间'),formatTime(latest.published_at),false,'calendar');fact('SHA256',latest.sha256||_('未提供，将跳过校验（不推荐）'),!!latest.sha256,'shield');}
var checkedText='-';if(data.checked_at){checkedText=formatTime(new Date(data.checked_at*1000).toISOString());if(data.pending===true)
checkedText+=' '+_('（缓存 · 后台更新中）');else if(data.backoff===true)
checkedText+=' '+_('（缓存 · 上次检查失败）');else if(data.from_persist===true)
checkedText+=' '+_('（持久缓存）');else if(data.cached===true)
checkedText+=' '+_('（缓存）');}
facts.appendChild(E('dt',{},[otaIcon('clock'),E('span',{},_('检查时间'))]));this._checkBtn=E('button',{'class':'btn cbi-button cbi-button-action ota-check-inline ota-btn-ico ota-btn-ico--refresh','disabled':this._checking?'disabled':null,'click':ui.createHandlerFn(this,'handleCheck')},this._checking?_('正在检查…'):_('检查更新'));facts.appendChild(E('dd',{},[E('span',{'class':'ota-checked-text'},checkedText),this._checkBtn]));this._bodyEl.appendChild(E('div',{'class':'ota-card'},[E('h3',{'class':'ota-card-title'},[otaIcon('info'),_('版本信息')]),facts,this._renderDonate()]));if(latest&&latest.notes){var notes=latest.notes;if(notes.length>4000)
notes=notes.substr(0,4000)+'…';this._bodyEl.appendChild(E('div',{'class':'ota-card ota-release'},[E('h3',{'class':'ota-card-title'},[otaIcon('notes'),_('发布说明')]),E('pre',{'class':'ota-pre'},notes)]));}},_renderDonate:function(){var self=this;var qr=function(cls,src,label){return E('div',{'class':'ota-qr '+cls},[E('button',{'class':'ota-qr-frame','type':'button','title':_('点击放大'),'aria-label':_('放大查看%s收款码').format(label),'click':function(){self._showQr(src,label);}},E('img',{'src':L.resource(src),'alt':label+_('收款码'),'width':'400','height':'400'})),E('span',{'class':'ota-qr-label'},label)]);};return E('div',{'class':'ota-donate'},[E('div',{'class':'ota-donate-qr'},[qr('ota-qr--alipay','view/naoki66_ota/sponsor-alipay.png',_('支付宝')),qr('ota-qr--wechat','view/naoki66_ota/sponsor-wechat.png',_('微信')),E('span',{'class':'ota-qr-hint'},_('点击放大'))]),E('div',{'class':'ota-donate-text'},[E('p',{},_('本固件开源、免费、无广告，所有功能均由作者pwrt2010g在业余时间开发维护。如果你觉得它让设备更好用，欢迎打赏支持，金额随意，')),E('p',{},_('❤️ 你的支持是作者持续适配新设备、维护更新的最大动力🙏。'))])]);},_showQr:function(src,label){ui.showModal(_('打赏支持（%s）').format(label),E('div',{'class':'ota-modal ota-qr-modal'},[E('img',{'src':L.resource(src),'alt':label+_('收款码'),'title':_('点击关闭'),'click':function(){ui.hideModal();}}),E('div',{'class':'button-row ota-qr-close'},[E('button',{'type':'button','class':'btn cbi-button','click':function(){ui.hideModal();}},_('关闭'))])]));},_mergeLines:function(list){var added=[];var known={};LINES.forEach(function(l){known[l.id]=true;});(list||[]).forEach(function(m){if(!m||!m.id||known[m.id])
return;known[m.id]=true;var line={id:m.id,label:m.label||m.id,url:m.url||''};LINES.push(line);added.push(line);});return added;},_takeSelfLines:function(list){var added=this._mergeLines(list);if(!added.length)
return added;if(this._lineRowsEl){var self=this;added.forEach(function(line){self._createLineRow(line);});}
if(this._lineCountEl)
this._lineCountEl.textContent=_(LINE_NOTE).format(LINES.length);return added;},_createLineRow:function(line){var self=this;var lat=E('span',{'class':'ota-lat'},_('测速中…'));var rank=E('span',{'class':'ota-line-rank'},'');var badge=E('span',{'class':'ota-line-auto'},_('自动'));badge.style.display='none';this._latEls[line.id]=lat;this._rankEls[line.id]=rank;this._autoBadgeEls[line.id]=badge;var el=this._lineEls[line.id]=E('div',{'class':'ota-line','data-line':line.id,'title':line.url||'','tabindex':'-1','role':'option','aria-selected':'false','click':function(){self._selectLine(line.id);},'keydown':function(ev){self._lineKeydown(ev);}},[rank,E('span',{'class':'ota-line-label'},[line.label,badge]),lat]);if(this._lineRowsEl)
this._lineRowsEl.appendChild(el);return el;},_renderLinePicker:function(){var self=this;var list=this._lineRowsEl=E('div',{'class':'ota-line-list','role':'listbox','aria-labelledby':'ota-lines-title'});this._latEls={};this._rankEls={};this._lineEls={};this._autoBadgeEls={};LINES.forEach(function(line){self._createLineRow(line);});this._applyOrder();this._applyLatency();return E('div',{'class':'ota-lines'},[E('div',{'class':'ota-lines-head'},[E('span',{'class':'ota-lines-title','id':'ota-lines-title'},_('下载线路')),self._testBtn=E('button',{'class':'btn cbi-button ota-test-btn','click':function(){self._testLines();}},_('重新测速')),self._restoreBtn=E('button',{'class':'btn cbi-button ota-auto-btn','disabled':'disabled','click':function(){self._restoreAuto();}},_('恢复自动'))]),list,self._lineCountEl=E('p',{'class':'ota-mirror-note'},_(LINE_NOTE).format(LINES.length)),self._lineNoteEl=E('p',{'class':'ota-mirror-note','aria-live':'polite'})]);},_orderedLines:function(){var data=this._lineData||{};var alive=[];var dead=[];LINES.forEach(function(line,idx){var d=data[line.id];var ok=!!d&&d.ok!==false&&typeof d.ms==='number'&&d.ms>=0;if(ok)
alive.push({line:line,idx:idx,ms:d.ms});else
dead.push({line:line,idx:idx});});if(!alive.length)
return LINES.slice();alive.sort(function(a,b){return(a.ms-b.ms)||(a.idx-b.idx);});return alive.concat(dead).map(function(e){return e.line;});},_applyOrder:function(){var self=this;var list=this._lineRowsEl;if(!list)
return;var animate=canAnimate();var rows=[];var before={};this._orderedLines().forEach(function(line){var el=self._lineEls?self._lineEls[line.id]:null;if(!el)
return;rows.push(el);if(animate)
before[line.id]=el.getBoundingClientRect().top;});var best=this._lineTestState==='ok'&&!!this._autoPick&&this._autoPick.ms>=0;rows.forEach(function(el,i){var id=el.getAttribute('data-line');var rank=self._rankEls?self._rankEls[id]:null;list.appendChild(el);el.classList.remove('is-best');if(i===0&&best)
el.classList.add('is-best');if(rank)
rank.textContent=''+(i+1);});if(!animate)
return;rows.forEach(function(el){var dy=before[el.getAttribute('data-line')]-el.getBoundingClientRect().top;if(!dy)
return;try{el.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:200,easing:'cubic-bezier(.2,.7,.3,1)'});}
catch(e){}});},_lineKeydown:function(ev){var rows=this._lineRowsEl?this._lineRowsEl.querySelectorAll('.ota-line'):[];var idx=Array.prototype.indexOf.call(rows,ev.currentTarget);var k=ev.key;var to=-1;if(idx<0)
return;if(k==='Enter'||k===' '||k==='Spacebar'){ev.preventDefault();this._selectLine(rows[idx].getAttribute('data-line'));return;}
if(k==='ArrowDown'||k==='Down')to=(idx+1)%rows.length;else if(k==='ArrowUp'||k==='Up')to=(idx-1+rows.length)%rows.length;else if(k==='Home')to=0;else if(k==='End')to=rows.length-1;else return;ev.preventDefault();if(rows[to]&&rows[to].focus)
rows[to].focus();},_selectLine:function(id){this._lineMode='manual';this._manualHint=null;try{window.localStorage.setItem(LINE_KEY,id);}
catch(e){}
if(this._restoreBtn)
this._restoreBtn.disabled=false;this._setLine(id);},_setLine:function(id,opts){var self=this;this._line=id;LINES.forEach(function(line){var el=self._lineEls?self._lineEls[line.id]:null;var on=line.id===id;var badge=self._autoBadgeEls?self._autoBadgeEls[line.id]:null;if(el){el.classList.toggle('is-selected',on);el.setAttribute('aria-selected',on?'true':'false');el.setAttribute('tabindex',on?'0':'-1');}
if(badge)
badge.style.display=(on&&self._lineMode==='auto')?'':'none';});if(!(opts&&opts.silent))
this._updateLineNote();},_updateLineNote:function(){if(!this._lineNoteEl)
return;var label=this._lineLabel(this._line);var pick=this._autoPick;var d=(this._lineData||{})[this._line];var text;if(this._lineMode==='manual'){if(this._manualHint)
text=_('检测到延迟更低的线路 %s（%s ms），点「恢复自动」切换').format(this._lineLabel(this._manualHint.id),this._manualHint.ms);else{text=_('当前将使用：%s（手动选择）').format(label);if(this._lineTestState==='ok'&&(!d||d.ms<0||d.ok===false))
text+=_('；该线路本次测速超时，建议切换');}}
else if(!pick||this._testing)
text=_('正在测速，暂用：%s').format(label);else if(pick.quality==='failed')
text=_('线路测速失败，暂用直链（GitHub）；点「重新测速」重试');else if(pick.quality==='none')
text=_('所有线路均超时，暂用直链（GitHub）；建议检查网络或稍后重试');else if(pick.quality==='slow')
text=_('已自动选择延迟最低的线路：%s（%s ms，延迟偏高，下载可能较慢）').format(this._lineLabel(pick.id),pick.ms);else if(pick.count===1)
text=_('仅 %s 可用，已自动选择（%s ms）').format(this._lineLabel(pick.id),pick.ms);else
text=_('已自动选择延迟最低的线路：%s（%s ms）').format(this._lineLabel(pick.id),pick.ms);this._lineNoteEl.textContent=text;},_lineLabel:function(id){for(var i=0;i<LINES.length;i++)
if(LINES[i].id===id)
return LINES[i].label;return id;},_pickFastestLine:function(){var data=this._lineData||{};var usable=[];if(this._lineTestState==='failed')
return{id:'direct',ms:-1,quality:'failed',count:0};LINES.forEach(function(line){var d=data[line.id];if(!d||d.ok===false||typeof d.ms!=='number'||d.ms<0)
return;usable.push({id:line.id,ms:d.ms});});if(!usable.length)
return{id:'direct',ms:-1,quality:'none',count:0};var pick=usable.slice().sort(function(a,b){return a.ms-b.ms;})[0];return{id:pick.id,ms:pick.ms,count:usable.length,quality:pick.ms>2000?'slow':'good'};},_applyAutoPick:function(){var pick=this._autoPick;var id=this._line;if(pick)
id=(pick.quality==='good'||pick.quality==='slow')?pick.id:'direct';this._lineMode='auto';this._manualHint=null;if(this._restoreBtn)
this._restoreBtn.disabled=true;if(this._lineRowsEl)
this._lineRowsEl.scrollTop=0;this._setLine(id,{silent:true});this._updateLineNote();},_restoreAuto:function(){this._applyAutoPick();},_linePickerOpen:function(){return!!(this._lineRowsEl&&document.body.contains(this._lineRowsEl)&&document.body.classList.contains('modal-overlay-active'));},_finishTest:function(){if(!this._linePickerOpen())
return;if(this._lineMode==='auto'){this._applyAutoPick();return;}
var pick=this._autoPick;var d=(this._lineData||{})[this._line];var cur=(d&&d.ok!==false&&typeof d.ms==='number')?d.ms:-1;this._manualHint=(pick&&pick.ms>=0&&pick.id!==this._line&&(cur<0||pick.ms<cur))?pick:null;this._updateLineNote();},_applyLatency:function(){var self=this;if(!this._latEls)
return;LINES.forEach(function(line){var el=self._latEls[line.id];var row=self._lineEls?self._lineEls[line.id]:null;if(!el)
return;if(self._testing){el.className='ota-lat';el.textContent=_('测速中…');if(row)
row.classList.remove('is-dead');return;}
var d=self._lineData?self._lineData[line.id]:null;var ms=d?d.ms:null;var dead=!d||d.ok===false||typeof ms!=='number'||ms<0;if(row)
row.classList.toggle('is-dead',dead);if(typeof ms!=='number'){el.className='ota-lat';el.textContent=self._lineTestState==='failed'?_('测速失败'):'—';}
else if(ms<0){el.className='ota-lat is-slow';el.textContent=_('超时');}
else{el.className='ota-lat '+
(ms<400?'is-fast':ms<900?'is-mid':'is-slow');el.textContent=_('%s ms').format(ms);}});},_testLines:function(){var self=this;if(this._testing)
return Promise.resolve();this._testing=true;this._lineTestState='pending';if(this._testBtn)
this._testBtn.disabled=true;this._applyLatency();this._updateLineNote();return callMirrors().then(function(res){var data={};self._takeSelfLines((res&&res.mirrors)||[]);((res&&res.mirrors)||[]).forEach(function(m){data[m.id]={ms:(typeof m.ms==='number')?m.ms:-1,ok:m.ok!==false};});self._lineData=data;self._lineTestState='ok';self._testing=false;self._autoPick=self._pickFastestLine();self._applyOrder();self._applyLatency();self._finishTest();}).catch(function(){self._lineData=null;self._lineTestState='failed';self._autoPick=self._pickFastestLine();self._testing=false;self._applyOrder();self._applyLatency();self._finishTest();}).then(function(){if(self._testBtn)
self._testBtn.disabled=false;});},handleCheck:function(){var self=this;if(this._checking)
return;if(this._lastForceAt&&(Date.now()-this._lastForceAt)<20000){ui.addNotification(null,E('p',{},_('刚刚已经检查过，请稍候再试。')),'info');return;}
this._checking=true;this._lastForceAt=Date.now();if(this._checkBtn){this._checkBtn.disabled=true;this._checkBtn.textContent=_('正在检查…');}
ui.showModal(_('检查更新'),E('div',{'class':'ota-modal'},[otaModalHead('refresh',_('检查更新')),E('p',{'class':'spinning'},_('正在获取发布信息…'))]));return callStatus(true).then(function(res){ui.hideModal();self._checking=false;self._data=res||{};self._renderStatus();if(self._checkBtn&&self._checkBtn.focus)
self._checkBtn.focus();if(res&&res.throttled===true)
ui.addNotification(null,E('p',{},_('刚刚已经检查过，请稍候再试。')),'info');}).catch(function(err){ui.hideModal();self._checking=false;self._renderStatus();if(self._checkBtn&&self._checkBtn.focus)
self._checkBtn.focus();ui.addNotification(null,E('p',{},_('检查更新失败：%s').format(err)),'error');});},handleDownload:function(){var self=this;var latest=(this._data||{}).latest||{};var wipe=latest.wipe===true;var checkbox=E('input',{'type':'checkbox'});checkbox.checked=!wipe;var keepNote=E('div',{'class':'ota-note'},wipe?_('强制保留会跳过发布方的重置要求，升级后可能出现配置不兼容甚至无法启动。额外路径和软件的保留范围以「额外保留」设置及固件支持为准，未覆盖的内容请另行备份。'):_('默认保存标准配置文件。额外路径和软件的保留范围以「额外保留」设置及固件支持为准，未覆盖的内容请另行备份。'));keepNote.style.display=(wipe||checkbox.checked)?'':'none';checkbox.addEventListener('change',function(){keepNote.style.display=(wipe||checkbox.checked)?'':'none';});this._lineMode='auto';this._manualHint=null;var nodes=[otaModalHead('upgrade',_('下载并升级')),E('p',{'class':'ota-lede'},_('将下载匹配当前设备的固件，校验通过后自动升级。升级期间请不要断电。')),E('p',{'class':'ota-lede'},[_('将升级到 %s').format(latest.version||'?'),' · ',_('镜像 %s').format(latest.name||'?'),' · ',_('大小 %s').format(formatSize(latest.size)),latest.sha256?'':' · '+_('无校验和，将跳过校验')]),this._renderLinePicker()];this._applyAutoPick();if(wipe)
nodes.push(wipeWarning());nodes.push(E('label',{'class':'ota-check'},[checkbox,E('span',{},wipe?_('强制保留当前配置'):_('保留当前配置'))]));nodes.push(keepNote);nodes.push(E('div',{'class':'right ota-modal-actions'},[E('button',{'class':'btn','click':ui.hideModal},_('取消')),E('button',{'class':'btn cbi-button cbi-button-positive','click':function(){return self.startDownload(checkbox.checked,wipe);}},_('开始下载'))]));ui.showModal(_('下载并升级'),E('div',{'class':'ota-modal'},nodes));},startDownload:function(keep,wipe){var self=this;if(this._starting)
return Promise.resolve();this._starting=true;ui.showModal(_('准备下载'),E('div',{'class':'ota-modal'},[otaModalHead('available',_('准备下载')),E('p',{'class':'spinning'},_('正在获取固件信息…'))]));return callDownload(this._line,((this._data||{}).latest||{}).name,wipe).then(function(res){self._starting=false;if(!res||!res.ok){ui.hideModal();ui.addNotification(null,E('p',{},(res&&res.error)||_('无法开始下载')),'error');return;}
ui.hideModal();self._showProgress(keep,wipe);}).catch(function(err){self._starting=false;ui.hideModal();ui.addNotification(null,E('p',{},_('无法开始下载：%s').format(err)),'error');});},_showProgress:function(keep,wipe){var self=this;var pctEl=E('strong',{'class':'ota-percent'},'0%');var bytesEl=E('span',{'class':'ota-bytes'},'-');var barFill=E('span',{'style':'width:0%'});var bar=E('div',{'class':'ota-bar','role':'progressbar','aria-label':_('固件下载进度'),'aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':'0'},barFill);var detail=E('p',{'class':'ota-progress-detail','aria-live':'polite'},_('正在连接发布服务器…'));var errText=E('p',{'class':'ota-err-msg'},'');var errDetail=E('p',{'class':'ota-err-detail'},'');var errBox=E('div',{'class':'ota-callout ota-callout--danger','aria-live':'assertive'},[E('strong',{},_('下载失败')),errText,errDetail]);errBox.style.display='none';var stop=function(){self._pollGen=(self._pollGen||0)+1;if(self._pollTimer){clearInterval(self._pollTimer);self._pollTimer=null;}};stop();var retryBtn=E('button',{'class':'btn cbi-button cbi-button-action','disabled':'disabled','click':function(){stop();retryBtn.disabled=true;errBox.style.display='none';switchBtn.style.display='none';errText.textContent='';errDetail.textContent='';detail.textContent=_('正在重新连接…');pctEl.textContent='0%';barFill.style.width='0%';bar.setAttribute('aria-valuenow','0');callCancel().then(function(){return self.startDownload(keep,wipe);}).catch(function(){ui.addNotification(null,E('p',{},_('取消请求发送失败，请检查设备连接，请重试或刷新页面。')),'error');});}},_('重试'));var switchBtn=E('button',{'class':'btn cbi-button','click':function(){stop();callCancel().then(function(){ui.hideModal();self.handleDownload();}).catch(function(){ui.addNotification(null,E('p',{},_('取消请求发送失败，请检查设备连接，请重试或刷新页面。')),'error');});}},_('换线路重试'));switchBtn.style.display='none';var cancelBtn=E('button',{'class':'btn','click':function(){stop();callCancel().then(function(){ui.hideModal();ui.addNotification(null,E('p',{},_('已发送取消请求，正在刷新状态。')),'info');self.refreshStatus();}).catch(function(){ui.addNotification(null,E('p',{},_('取消请求发送失败，请检查设备连接，请重试或刷新页面。')),'error');});}},_('取消'));var nodes=[otaModalHead('download',_('下载固件'))];if(wipe)
nodes.push(wipeWarning(keep));nodes.push(E('div',{'class':'ota-progress-head'},[pctEl,bytesEl]));nodes.push(bar);nodes.push(detail);nodes.push(errBox);nodes.push(E('div',{'class':'right ota-modal-actions'},[cancelBtn,retryBtn,switchBtn]));var progressRoot=E('div',{'class':'ota-modal','data-ota-progress':''},nodes);ui.showModal(_('下载固件'),progressRoot);var pollFailures=0;self._pollTimer=setInterval(function(){if(!document.body.contains(progressRoot)||!document.body.classList.contains('modal-overlay-active')){stop();return;}
var gen=self._pollGen;callDownloadStatus().then(function(st){if(gen!==self._pollGen)
return;pollFailures=0;st=st||{};if(st.state==='idle'||st.state==='cancelled'){stop();ui.hideModal();ui.addNotification(null,E('p',{},_('下载状态已丢失，可能已被其他页面取消，请重新下载。')),'error');return;}
var pct=st.percent||0;pctEl.textContent=pct+'%';bytesEl.textContent=_('%s / %s').format(formatSize(st.downloaded),formatSize(st.total));barFill.style.width=pct+'%';bar.setAttribute('aria-valuenow',''+pct);bar.setAttribute('aria-valuetext',_('已下载 %s / %s，进度 %s').format(formatSize(st.downloaded),formatSize(st.total),pct+'%'));if(st.state==='downloading')
detail.textContent=(st.downloaded>0&&st.total>0&&pct>=100)?_('下载完成，正在准备写入…'):_('正在从发布服务器下载固件…');if(st.state==='done'){stop();ui.hideModal();self._flash(keep,wipe);}
else if(st.state==='error'){stop();var checksum=/sha256|校验/.test(st.error||'');detail.textContent=checksum?_('固件校验失败，已阻止升级；请重新下载。'):_('下载已停止，可以重试或取消。');errText.textContent=checksum?_('下载到的固件与发布页的 SHA256 不一致。请重新下载，或检查发布页是否更新了校验和。'):(st.error||_('当前网络连接升级服务器较慢，请检查网络后重试。'));errDetail.textContent=st.error||'';errDetail.style.display=st.error?'':'none';errBox.style.display='';retryBtn.disabled=false;switchBtn.style.display='';}}).catch(function(){if(gen!==self._pollGen)
return;pollFailures++;if(pollFailures>=3)
detail.textContent=_('无法获取下载状态，请检查设备连接；恢复后将自动继续。');});},1500);},_flash:function(keep,wipe){var nodes=[];var sawDown=false;var done=false;var stopCountdown;var probeTimer=null;if(wipe)
nodes.push(wipeWarning(keep));var countEl=E('p',{'class':'ota-countdown','aria-live':'polite'});var waitEl=E('p',{'class':'ota-wait','aria-live':'polite'},_('等待设备重启…'));var probeCtl=null;var probeTimeout=null;var downCount=0;var downSince=0;nodes.unshift(otaModalHead('flash',_('正在升级')));nodes.push(E('p',{'class':'spinning'},_('固件就绪，正在写入并重启设备，请不要断电…')));nodes.push(waitEl);nodes.push(countEl);ui.showModal(_('固件就绪，正在升级'),E('div',{'class':'ota-modal'},nodes));var finish=function(){if(done)
return;done=true;stopCountdown();if(probeTimer)
clearInterval(probeTimer);if(probeTimeout)
clearTimeout(probeTimeout);if(probeCtl)
probeCtl.abort();location.href=L.url('admin');};var stopAll=function(){done=true;stopCountdown();if(probeTimer)
clearInterval(probeTimer);if(probeTimeout)
clearTimeout(probeTimeout);if(probeCtl)
probeCtl.abort();};stopCountdown=rebootCountdown.start(countEl,seconds=>_('预计 %s 秒后自动跳转到首页').format(seconds),finish);probeTimer=setInterval(function(){if(done)
return;var opts={cache:'no-store'};if(window.AbortController){probeCtl=new AbortController();opts.signal=probeCtl.signal;probeTimeout=setTimeout(function(){if(!done&&probeCtl)
probeCtl.abort();},4000);}
fetch(location.href,opts).then(function(r){if(done)
return;if(sawDown&&r&&r.ok)
finish();}).catch(function(e){if(done||(e&&e.name==='AbortError'))
return;downCount++;if(!downSince)
downSince=Date.now();if(downCount>=2&&(Date.now()-downSince)>=15000)
sawDown=true;});},5000);return callUpgrade(keep).then(function(res){if(res&&!res.ok){stopAll();ui.hideModal();ui.addNotification(null,E('p',{},res.error||_('升级启动失败')),'error');self.refreshStatus();}}).catch(function(){waitEl.textContent=_('正在等待设备响应…');});}});