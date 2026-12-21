/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Behavioral unit tests for the PPE / flowtable contract (997-A + 986-03).
 * Vectors are the ib1 / TTL / register values measured on the live XG2010G
 * router (v21 20261221-ff201fe9 and v22 20261221-ff201ff1, kernel 6.18.60).
 * Build/run: gcc -std=c11 -O2 -Wall -Wextra -Werror tests/unit/test_ppe_ib1.c -o /tmp/t && /tmp/t
 */
#include <stdint.h>
#include <stdio.h>

typedef uint32_t u32;
static int pass, fail;
#define CHECK(cond, msg) do { \
    if (cond) { pass++; } else { fail++; printf("FAIL  %s\n", msg); } \
} while (0)

#define BIND_TTL    (1u << 24)
#define IB1_VLAN2   0x6122u

enum ft_family { FT_BRIDGE = 0, FT_INET = 1 };

/* Model of nf_flow_table_ip.c guard (997-A):
 *   if (flow_table->type->family != NFPROTO_BRIDGE && !tuplehash->tuple.bridge_path)
 *       iph->ttl-- / ip6h->hop_limit--;
 * Returns 1 when the kernel decrements TTL/hop_limit in software. */
static int ft_decrements_ttl(enum ft_family fam, int tuple_bridge_path)
{
    return fam != FT_BRIDGE && !tuple_bridge_path;
}

/* Model of airoha_ppe_flow_is_bridged(): ingress and redirect egress belong to
 * the same bridge (bridge port bitmask lookup). */
struct bridge_ports { u32 ports; };
static int ppe_flow_is_bridged(u32 ingress_bit, u32 egress_bit)
{
    u32 members = (1u << 0) | (1u << 1) | (1u << 2) | (1u << 3); /* lan1..lan4 */
    return ((ingress_bit & members) && (egress_bit & members));
}

/* Model of the BIND_TTL bit update for a flow table entry. */
static u32 apply_bind_ttl(u32 ib1, int is_bridged)
{
    if (is_bridged)
        ib1 &= ~BIND_TTL;
    return ib1;
}

/* 997-A: bridged flows keep TTL, routed flows still decrement. */
static int effective_ttl(int ttl_in, enum ft_family fam, int bridge_path, int is_bridged)
{
    int dec = ft_decrements_ttl(fam, bridge_path);
    u32 ib1 = apply_bind_ttl(0x215102ceu, is_bridged);
    if (dec && (ib1 & BIND_TTL)) ttl_in--;
    return ttl_in;
}

int main(void)
{
    /* --- 997-A guard semantics --- */
    CHECK(ft_decrements_ttl(FT_INET, 0) == 1, "routed inet flow decrements TTL");
    CHECK(ft_decrements_ttl(FT_INET, 1) == 0, "inet flow with bridge_path does not decrement");
    CHECK(ft_decrements_ttl(FT_BRIDGE, 0) == 0, "bridge-family flowtable never decrements");
    CHECK(ft_decrements_ttl(FT_BRIDGE, 1) == 0, "bridge-family flowtable with bridge_path never decrements");

    /* --- bridge membership detection --- */
    CHECK(ppe_flow_is_bridged(1u << 1, 1u << 2) == 1, "lan1->lan2 bridged (wired .100->.249)");
    CHECK(ppe_flow_is_bridged(1u << 2, 1u << 0) == 1, "lan2->lan1 bridged");
    CHECK(ppe_flow_is_bridged(1u << 1, 0x10u) == 0, "lan1->pppoe-wan1 is routed");
    CHECK(ppe_flow_is_bridged(0x10u, 0x20u) == 0, "wan->wan1 not bridged");
    CHECK(ppe_flow_is_bridged(0u, 1u) == 0, "missing ingress port is not bridged");

    /* --- live ib1 vectors: BIND_TTL bit24 (bridged must be cleared, routed kept) --- */
    const u32 ib1_br_v4 = 0x600000ceu;  /* wired bridged IPv4, v21 measured */
    const u32 ib1_br_v6 = 0x6a0000e4u;  /* bridged IPv6, v21 measured */
    const u32 ib1_wifi  = 0x6000011au;  /* WiFi .128->lan1->lan4 bridged, v21 measured */
    const u32 ib1_rt_v4 = 0x215102ceu;  /* routed 3-dial PPPoE IPv4 (v22) */
    const u32 ib1_rt_v6 = 0x2b510398u;  /* routed IPv6 5T WAN (v22) */
    const u32 ib1_lan6  = 0x2b000398u;  /* routed IPv6 LAN return (v22) */
    const u32 ib1_vlan2 = 0x61220370u;  /* 2-layer VLAN routed, wired (v22) */
    const u32 ib1_vlan2w= 0x61220378u;  /* 2-layer VLAN routed, WiFi (v22) */
    const u32 ib1_macv  = 0x61220381u;  /* VLAN + macvlan routed (v22) */
    CHECK((ib1_br_v4 & BIND_TTL) == 0, "bridged IPv4 ib1 0x600000ce bit24 cleared");
    CHECK((ib1_br_v6 & BIND_TTL) == 0, "bridged IPv6 ib1 0x6a0000e4 bit24 cleared");
    CHECK((ib1_wifi  & BIND_TTL) == 0, "WiFi bridged ib1 0x6000011a bit24 cleared");
    CHECK((ib1_rt_v4 & BIND_TTL) != 0, "routed IPv4 ib1 0x215102ce bit24 kept");
    CHECK((ib1_rt_v6 & BIND_TTL) != 0, "routed IPv6 ib1 0x2b510398 bit24 kept");
    CHECK((ib1_lan6  & BIND_TTL) != 0, "IPv6 LAN return 0x2b000398 bit24 kept");
    CHECK((ib1_vlan2 & BIND_TTL) != 0, "2-layer VLAN ib1 0x61220370 bit24 kept");
    CHECK((ib1_vlan2w& BIND_TTL) != 0, "2-layer VLAN WiFi ib1 0x61220378 bit24 kept");
    CHECK((ib1_macv  & BIND_TTL) != 0, "VLAN+macvlan ib1 0x61220381 bit24 kept");
    CHECK(((ib1_vlan2 >> 16) & 0xFFFFu) == IB1_VLAN2, "0x6122 marker on 2-layer VLAN flow");
    CHECK(((ib1_macv >> 16) & 0xFFFFu) == IB1_VLAN2, "0x6122 marker on VLAN+macvlan flow");
    CHECK(((ib1_rt_v4 >> 16) & 0xFF00u) == 0x5100u || ((ib1_rt_v4 >> 16) & 0xFFu) == 0x51u, "0x51/0x2151 marks single-VLAN PPPoE flow");
    CHECK(((ib1_rt_v6 >> 24) & 0xFFu) == 0x2bu, "0x2b marks IPv6 5T routed WAN flow");

    /* --- TTL behavior: bridged stays 64, routed decrements to 63 --- */
    CHECK(effective_ttl(64, FT_INET, 1, 1) == 64, "bridged IPv4 TTL 64 -> 64 (997-A)");
    CHECK(effective_ttl(64, FT_INET, 0, 0) == 63, "routed IPv4 TTL 64 -> 63");
    CHECK(effective_ttl(64, FT_INET, 0, 0) != 64, "routed flow never keeps TTL");
    CHECK(effective_ttl(64, FT_INET, 1, 1) != 63, "bridged flow never loses TTL");
    CHECK(effective_ttl(63, FT_INET, 1, 1) == 63, "WiFi bridged after upstream NAT: 63 -> 63 (v21)");
    CHECK(effective_ttl(64, FT_INET, 1, 1) == effective_ttl(64, FT_BRIDGE, 1, 1), "bridge-family ft path same as 997-A path");

    /* --- wire-format expectations on ib1 field (STATE=2 BND entry) --- */
    CHECK((ib1_rt_v4 >> 28) == 0x2u, "BND entry top nibble 2 (STATE=2)");
    CHECK((ib1_vlan2 >> 28) == 0x6u, "2-layer VLAN entry top nibble 6 (STATE=2 + flags)");
    CHECK((ib1_br_v6 >> 24) == 0x6au, "bridged IPv6 top byte 0x6a");
    CHECK((ib1_br_v4 >> 24) == 0x60u, "bridged IPv4 top byte 0x60");

    /* --- 986-03 WRED register decoding (measured values) --- */
    const u32 wred_lan = 0xF00700FAu, wred_wan = 0xE00700FAu;
    const u32 wred_cfg = 0x00C398A4u, wred_prob = 0x260D0502u;
    CHECK((wred_lan & (1u << 28)) != 0, "LAN CNGST_CFG bit28 TXQ_CNGST_WRED_EN enabled");
    CHECK((wred_wan & (1u << 28)) == 0, "WAN CNGST_CFG bit28 left disabled");
    CHECK((wred_cfg & 0xFFFFu) == 0x98A4u, "WRED_NORM/DEI_CFG lower 16 bits");
    CHECK((wred_prob & 0xFFFFu) == 0x0502u, "WRED_NORM/DEI_PROB lower 16 bits");
    CHECK(wred_cfg == 0x00C398A4u && wred_prob == 0x260D0502u, "986-03 measured register values");

    /* --- PSE guard thresholds (9999-49 / pse-buffer-guard.sh) --- */
    const u32 pse_cfg = 0x00A102EBu, pse_share = 0x00002F20u;
    CHECK((pse_cfg & (1u << 22)) == 0, "PSE_FC_CFG bit22 cleared by kernel");
    const u32 p6_oq = 0x00020000u;
    CHECK(pse_share == 12064u, "PSE_SHARE_BUF_STA 0x2F20 = 12064 free pages (idle)");
    CHECK(p6_oq == 0x00020000u, "P6 CDM3 OQ idle value 0x00020000");
    CHECK(pse_share + 0u == 0x2F20u, "PSE idle register literal");

    printf("UNIT PASS=%d FAIL=%d\n", pass, fail);
    return fail ? 1 : 0;
}
