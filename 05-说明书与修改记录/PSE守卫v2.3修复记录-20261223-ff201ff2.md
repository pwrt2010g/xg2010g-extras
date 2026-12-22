<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# PSE 共享缓冲守卫 v2.3 修复记录（v23 · 20261223-ff201ff2）

## 问题
v22 原版 `/usr/bin/pse-buffer-guard.sh`（1322 B，md5 6571667bba736972dc59a6efc94b5eeb）只看 `0x1fb50104` 水位：占用 ≥90% 连续 3 次（5 秒一轮，约 15 秒）就 `sync; sleep 1; reboot`。实测 lan3(2.5G)+lan4(1G) 双口 80 流时，1G 口出口拥塞使共享池反复冲到 93–99%，但转发健康（P6 CDM3 OQ 恒 0x00020000，WAN ping 通，CPU 96% 以上空闲，停流即回 0x2F20），原版守卫约 15 秒误重启。此前 lan1+lan2 跑 5 Gbps 一小时从未到 75%，所以根源不是总流量超过 1G，而是低速率口被灌满造成的正常排队。

## v2.3 逻辑
- 池占用 <90%：清零 streak、busy，不动作。
- 池 ≥90%（≥75% 照旧写 high 日志）时先判健康：OQ（0x1fb50168）等于 0x00020000；且存在 IPv4 默认路由（`ip -4 route show default`）时 WAN ping（223.5.5.5，失败再试 119.29.29.29）能通。
- 健康：busy+1、streak=0，不重启。
- 不健康（OQ 非空，或有默认路由但两个 ping 都失败）：streak+1、busy=0，连续 3 次（约 15–20 秒）→ sync; sleep 1; reboot。
- busy 连续 720 次（约 1 小时）都 ≥90% 且健康时：测 `/proc/net/dev` 所有非 lo 接口 rx_bytes 的 1 秒差分（单向，每包只计一次）。≥500 Mbps（约 62.5 MB/s）判正常拥塞，记日志并清零 busy；<500 Mbps 判缓冲卡死，sync; sleep 1; reboot。
- 无 IPv4 默认路由时不做 ping 判定，只看 OQ。
- 不变：5 秒轮询、90% 阈值、75% 以上记日志、日志路径 /tmp/pse-buffer-guard.log、服务 /etc/init.d/pse-buffer-guard（procd respawn，START=99）、sync 后延时 1 秒重启。

## 版本与文件
- 原生 v22：1322 B，md5 6571667bba736972dc59a6efc94b5eeb。
- 过渡版（STREAK_MAX 3→12）：1324 B，md5 198c3f93…，已被替换。
- v2 健康感知：2173 B，md5 91f99ea8e49ac39a0f86a1dd8598d926。
- v2.1：WAN 无默认路由不算不健康；busy 到点测流量（旧口径 rx+tx、50 Mbps），md5 99566f84d7a79d1804d8865ec3ab45e5。
- v2.2：rx 单向口径，阈值 500 Mbps，3413 B，md5 96c58fea4b5ed75cc64287844f3e80bd。
- v2.3（现役）：3456 B，md5 8bdd220886ca315ca026f0d51155be1e，wan_up 改为通用默认路由，公开版可用。
- 备份都在现机 /root/：pse-buffer-guard.sh.bak-20261223-6571667b、…bak-12poll-20261223、…bak-v2-20261223、…bak-v2.1-20261223、…bak-v2.2-20261223。

## 验证
- 20 秒 80 流：PSE 峰值 99%、连续 ≥90% 6 次，未重启。
- 1 小时双口 800 流（lan3 2.5G + lan4 1G，792.1 GB，1 秒均值 1.846 Gbps）：峰值 99%、high 日志 220 条、连续 ≥90% 最长约 4 次（约 20 秒）、unhealthy=0、rebooting=0、uptime 连续。
- 分支验证（临时副本、阈值调小、reboot 换 echo）：活跃流量 4.3–4.9 Gbps 走 normal congestion 不重启；无流量/强制阈值走 buffer appears stuck（仅打印）。
- 空闲 1 小时：池占用接近 0%，不会触发任何动作。
- 现机自检：RESULT: PASS=164 FAIL=0。
- 边界：WAN 有 IPv4 默认路由但两个 ping 目标同时长期不可达，且池连续 ≥90% 3 次时会重启（保护设计）；WAN 真断线且默认路由撤销时不做 ping 判定。公开版若遇 ICMP 被屏蔽，可换探测目标。
- v23 固件 rootfs 已内置 v2.3（3456 B，0755）；补丁 `pse-buffer-guard-v2.3.patch`（diff -u，122 行，md5 a9a0aac200d11f718eb430ca28ee9d97）。
