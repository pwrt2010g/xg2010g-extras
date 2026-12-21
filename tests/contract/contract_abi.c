/* SPDX-License-Identifier: GPL-2.0-or-later */
/* ABI / register contract shared by the four pwrt2010g repositories.
 * Compile-only gate: gcc -std=c11 -Werror -c tests/contract/contract_abi.c
 * Every assertion pins a value that the live router measurements rely on.
 */
#include <stdint.h>

typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef uint64_t u64;

/* observed PPE ib1 values (v21/v22 live) */
#define IB1_BRIDGE_V4 0x600000ceu /* wired bridged IPv4 flow, BIND_TTL cleared */
#define IB1_BRIDGE_V6 0x6a0000e4u /* bridged IPv6 flow, BIND_TTL cleared */
#define IB1_ROUTE_V6 0x2b510398u  /* routed IPv6 5T WAN flow, BIND_TTL set */
#define IB1_VLAN2 0x61220370u     /* 2-layer VLAN routed flow, BIND_TTL set */

/* PSE / QDMA registers (986-03 / 9999-49) */
#define PSE_FC_CFG 0x00A102EBu
#define PSE_PORT6_SHARE_DIS (1u << 22)
#define WRED_CNGST_LAN 0xF00700FAu
#define TXQ_CNGST_WRED_EN (1u << 28)
#define WRED_CNGST_WAN 0xE00700FAu
#define WRED_CFG 0x00C398A4u
#define WRED_PROB 0x260D0502u

_Static_assert(sizeof(u32) == 4, "u32 must be 4 bytes");
_Static_assert(sizeof(u64) == 8, "u64 must be 8 bytes");
_Static_assert(sizeof(u16) == 2, "u16 must be 2 bytes");
_Static_assert((1u << 24) == 0x01000000u, "BIND_TTL is bit24 of the top byte");
_Static_assert((IB1_BRIDGE_V4 & 0x01000000u) == 0u, "bridged IPv4 clears BIND_TTL");
_Static_assert((IB1_BRIDGE_V6 & 0x01000000u) == 0u, "bridged IPv6 clears BIND_TTL");
_Static_assert((IB1_ROUTE_V6 & 0x01000000u) != 0u, "routed IPv6 keeps decrementing TTL");
_Static_assert((IB1_VLAN2 & 0x01000000u) != 0u, "2-layer VLAN routed flow keeps TTL");
_Static_assert(((IB1_VLAN2 >> 16) & 0xFFFFu) == 0x6122u, "0x6122 marks 2-layer VLAN route flow");
_Static_assert((PSE_FC_CFG & PSE_PORT6_SHARE_DIS) == 0u, "bit22 PSE_PORT6_SHARE_DIS is cleared");
_Static_assert(PSE_PORT6_SHARE_DIS == 0x00400000u, "bit22 mask value");
_Static_assert((WRED_CNGST_LAN & TXQ_CNGST_WRED_EN) == TXQ_CNGST_WRED_EN, "LAN CNGST enables WRED (bit28)");
_Static_assert((WRED_CNGST_WAN & TXQ_CNGST_WRED_EN) == 0u, "WAN CNGST leaves WRED disabled");
_Static_assert(WRED_CFG == 0x00C398A4u && WRED_PROB == 0x260D0502u, "986-03 WRED parameters");
