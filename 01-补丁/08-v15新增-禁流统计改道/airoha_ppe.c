// SPDX-License-Identifier: GPL-2.0-only
/*
 * Copyright (c) 2025 AIROHA Inc
 * Author: Lorenzo Bianconi <lorenzo@kernel.org>
 */

#include <linux/airoha-eth.h>
#include <linux/bitmap.h>
#include <linux/if_arp.h>
#include <linux/if_pppox.h>
#include <linux/if_vlan.h>
#include <linux/ip.h>
#include <linux/etherdevice.h>
#include <linux/ipv6.h>
#include <linux/of_platform.h>
#include <linux/platform_device.h>
#include <linux/rhashtable.h>
#include <net/ipv6.h>
#include <net/netevent.h>
#include <linux/if_bridge.h>
#include <net/pkt_cls.h>
#include <net/route.h>

#include "airoha_regs.h"
#include "airoha_eth.h"

/* Serialize airoha_gdm_dev flags, QDMA pointer and PPE CPU port
 * configuration.
 */
DEFINE_MUTEX(flow_offload_mutex);
static DEFINE_SPINLOCK(ppe_lock);

struct airoha_bridge_slot {
	u64 net_cookie;
	u64 source;
	u64 dest;
	struct airoha_flow_table_entry *child;
};

/* Flow rate, in packets per second, above which the PPE promotes an
 * UNBIND entry to BIND. Vendor SDK default: 30
 * (CONFIG_RA_HW_NAT_BINDING_THRESHOLD), writable via ppe/bind_rate.
 */
static int ppe_bind_rate = 0x1e;
module_param(ppe_bind_rate, int, 0644);
MODULE_PARM_DESC(ppe_bind_rate, "PPE bind threshold in packets per second (default 30)");

static void airoha_ppe_drop_inc(struct airoha_ppe *ppe,
				enum airoha_ppe_drop_reason reason)
{
	if (ppe)
		atomic64_inc(&ppe->drop[reason]);
}

static const struct rhashtable_params airoha_flow_table_params = {
	.head_offset = offsetof(struct airoha_flow_table_entry, node),
	.key_offset = offsetof(struct airoha_flow_table_entry, cookie),
	.key_len = sizeof(unsigned long),
	.automatic_shrinking = true,
};

static const struct rhashtable_params airoha_l2_flow_table_params = {
	.head_offset = offsetof(struct airoha_flow_table_entry, l2_node),
	.key_offset = offsetof(struct airoha_flow_table_entry, data.bridge),
	.key_len = 2 * ETH_ALEN,
	.automatic_shrinking = true,
};

static int airoha_ppe_get_num_stats_entries(struct airoha_ppe *ppe)
{
	if (!IS_ENABLED(CONFIG_NET_AIROHA_FLOW_STATS))
		return -EOPNOTSUPP;

	if (airoha_is_7583(ppe->eth))
		return -EOPNOTSUPP;

	return PPE_STATS_NUM_ENTRIES;
}

static int airoha_ppe_get_total_num_stats_entries(struct airoha_ppe *ppe)
{
	int num_stats = airoha_ppe_get_num_stats_entries(ppe);

	if (num_stats > 0) {
		struct airoha_eth *eth = ppe->eth;

		num_stats = num_stats * eth->soc->num_ppe;
	}

	return num_stats;
}

static u32 airoha_ppe_get_total_sram_num_entries(struct airoha_ppe *ppe)
{
	struct airoha_eth *eth = ppe->eth;

	return PPE_SRAM_NUM_ENTRIES * eth->soc->num_ppe;
}

u32 airoha_ppe_get_total_num_entries(struct airoha_ppe *ppe)
{
	u32 sram_num_entries = airoha_ppe_get_total_sram_num_entries(ppe);

	return sram_num_entries + PPE_DRAM_NUM_ENTRIES;
}

bool airoha_ppe_is_enabled(struct airoha_eth *eth, int index)
{
	if (index >= eth->soc->num_ppe)
		return false;

	return airoha_fe_rr(eth, REG_PPE_GLO_CFG(index)) & PPE_GLO_CFG_EN_MASK;
}

static u32 airoha_ppe_get_timestamp(struct airoha_ppe *ppe)
{
	return airoha_fe_get(ppe->eth, REG_FE_FOE_TS,
			     AIROHA_FOE_IB1_BIND_TIMESTAMP);
}

void airoha_ppe_set_cpu_port(struct airoha_gdm_dev *dev, u8 ppe_id, u8 fport)
{
	struct airoha_qdma *qdma = airoha_qdma_deref(dev);
	struct airoha_eth *eth = dev->eth;
	u8 qdma_id = qdma - &eth->qdma[0];
	u32 fe_cpu_port;

	fe_cpu_port = qdma_id ? FE_PSE_PORT_CDM2 : FE_PSE_PORT_CDM1;
	airoha_fe_rmw(eth, REG_PPE_DFT_CPORT(ppe_id, fport),
		      DFT_CPORT_MASK(fport),
		      __field_prep(DFT_CPORT_MASK(fport), fe_cpu_port));
}

void airoha_ppe_set_xmit_frame_size(struct airoha_gdm_dev *dev)
{
	struct airoha_gdm_port *port = dev->port;
	struct airoha_eth *eth = dev->eth;
	struct airoha_qdma *qdma;
	int i, ppe_id, index;
	u32 len = 0;

	qdma = airoha_qdma_deref(dev);
	for (i = 0; i < ARRAY_SIZE(port->devs); i++) {
		struct airoha_gdm_dev *d = port->devs[i];
		struct net_device *netdev;
		struct airoha_qdma *q;
		u32 mtu;

		if (!d)
			continue;

		q = airoha_qdma_deref(d);
		if (q != qdma)
			continue;

		netdev = netdev_from_priv(d);
		if (!netif_running(netdev))
			continue;

		/* The register is compared against the on-wire L2 length, so
		 * every encapsulation on this egress path has to be added to
		 * the aggregated MTU. VLAN_ETH_HLEN applies to all ports; an
		 * uplink GDM (PON) can additionally carry a PPPoE session whose
		 * PPPOE_SES_HLEN sits between Ethernet and the IP payload.
		 */
		mtu = netdev->mtu + VLAN_ETH_HLEN;
		if (test_bit(AIROHA_DEV_F_PON, &d->flags))
			mtu += PPPOE_SES_HLEN;

		len = max_t(u32, len, mtu);
	}

	ppe_id = !airoha_is_lan_gdm_dev(dev) && airoha_ppe_is_enabled(eth, 1);
	index = port->id == AIROHA_GDM4_IDX ? 7 : port->id;
	airoha_fe_rmw(eth, REG_PPE_MTU(ppe_id, index),
		      FP_EGRESS_MTU_MASK(index),
		      __field_prep(FP_EGRESS_MTU_MASK(index), len));
}

static int airoha_ppe_write_upd_mem(struct airoha_eth *eth, u8 smac_id,
				    const u8 *addr)
{
	u32 lo = (addr[2] << 24) | (addr[3] << 16) | (addr[4] << 8) | addr[5];
	u32 hi = (addr[0] << 8) | addr[1];
	int i, err;

	if (smac_id >= AIROHA_PPE_SMAC_MAX)
		return -EINVAL;

	for (i = 0; i < eth->soc->num_ppe; i++) {
		u32 val;

		airoha_fe_wr(eth, REG_UPDMEM_DATA(i), lo);
		wmb();
		airoha_fe_wr(eth, REG_UPDMEM_CTRL(i),
			     FIELD_PREP(PPE_UPDMEM_ADDR_MASK, smac_id) |
			     PPE_UPDMEM_WR_MASK | PPE_UPDMEM_REQ_MASK);
		err = read_poll_timeout_atomic(airoha_fe_rr, val,
					       val & PPE_UPDMEM_ACK_MASK,
					       10, 100, false, eth,
					       REG_UPDMEM_CTRL(i));
		if (err)
			return err;

		airoha_fe_wr(eth, REG_UPDMEM_DATA(i), hi);
		wmb();
		airoha_fe_wr(eth, REG_UPDMEM_CTRL(i),
			     FIELD_PREP(PPE_UPDMEM_ADDR_MASK, smac_id) |
			     FIELD_PREP(PPE_UPDMEM_OFFSET_MASK, 1) |
			     PPE_UPDMEM_WR_MASK | PPE_UPDMEM_REQ_MASK);
		err = read_poll_timeout_atomic(airoha_fe_rr, val,
					       val & PPE_UPDMEM_ACK_MASK,
					       10, 100, false, eth,
					       REG_UPDMEM_CTRL(i));
		if (err)
			return err;
	}

	return 0;
}

static int airoha_ppe_smac_get(struct airoha_ppe *ppe, u8 port_id,
			       const u8 *addr, u8 *smac_id)
{
	int i, free_slot = -1, evict_slot = -1, slot, err;

	if (!ppe)
		return -EINVAL;

	spin_lock_bh(&ppe_lock);

	if (port_id < AIROHA_PPE_SMAC_DYN_BASE &&
	    ppe->smac[port_id].valid &&
	    ether_addr_equal(ppe->smac[port_id].addr, addr)) {
		*smac_id = port_id;
		spin_unlock_bh(&ppe_lock);
		return 0;
	}

	for (i = AIROHA_PPE_SMAC_DYN_BASE; i < AIROHA_PPE_SMAC_MAX; i++) {
		if (ppe->smac[i].valid) {
			if (ether_addr_equal(ppe->smac[i].addr, addr)) {
				ppe->smac[i].refcnt++;
				*smac_id = i;
				spin_unlock_bh(&ppe_lock);
				return 0;
			}
			if (!ppe->smac[i].refcnt && evict_slot < 0)
				evict_slot = i;
		} else if (free_slot < 0) {
			free_slot = i;
		}
	}

	slot = free_slot >= 0 ? free_slot : evict_slot;
	if (slot < 0) {
		spin_unlock_bh(&ppe_lock);
		return -EOPNOTSUPP;
	}

	err = airoha_ppe_write_upd_mem(ppe->eth, slot, addr);
	if (err) {
		spin_unlock_bh(&ppe_lock);
		return err;
	}

	ether_addr_copy(ppe->smac[slot].addr, addr);
	ppe->smac[slot].valid = true;
	ppe->smac[slot].refcnt = 1;
	*smac_id = slot;

	spin_unlock_bh(&ppe_lock);

	return 0;
}

static void airoha_ppe_smac_put_locked(struct airoha_ppe *ppe, u8 smac_id)
{
	lockdep_assert_held(&ppe_lock);

	if (!ppe || smac_id < AIROHA_PPE_SMAC_DYN_BASE ||
	    smac_id >= AIROHA_PPE_SMAC_MAX)
		return;

	if (ppe->smac[smac_id].refcnt > 0)
		ppe->smac[smac_id].refcnt--;
}

static void airoha_ppe_smac_put(struct airoha_ppe *ppe, u8 smac_id)
{
	if (!ppe || smac_id < AIROHA_PPE_SMAC_DYN_BASE ||
	    smac_id >= AIROHA_PPE_SMAC_MAX)
		return;

	spin_lock_bh(&ppe_lock);
	airoha_ppe_smac_put_locked(ppe, smac_id);
	spin_unlock_bh(&ppe_lock);
}

bool airoha_ppe_smac_read(struct airoha_ppe *ppe, u8 smac_id, u8 *addr,
			  u32 *refcnt)
{
	bool valid = false;

	if (!ppe || smac_id >= AIROHA_PPE_SMAC_MAX)
		return false;

	spin_lock_bh(&ppe_lock);
	if (ppe->smac[smac_id].valid) {
		valid = true;
		if (addr)
			ether_addr_copy(addr, ppe->smac[smac_id].addr);
		if (refcnt)
			*refcnt = ppe->smac[smac_id].refcnt;
	}
	spin_unlock_bh(&ppe_lock);

	return valid;
}

static void airoha_ppe_hw_init(struct airoha_ppe *ppe)
{
	u32 sram_ppe_num_data_entries = PPE_SRAM_NUM_ENTRIES, sram_num_entries;
	u32 bind_rate = clamp_val(ppe_bind_rate, 0, 0xffff);
	u32 sram_tb_size, dram_num_entries;
	struct airoha_eth *eth = ppe->eth;
	int i, sram_num_stats_entries;

	sram_num_entries = airoha_ppe_get_total_sram_num_entries(ppe);
	sram_tb_size = sram_num_entries * sizeof(struct airoha_foe_entry);
	dram_num_entries = PPE_RAM_NUM_ENTRIES_SHIFT(PPE_DRAM_NUM_ENTRIES);

	sram_num_stats_entries = airoha_ppe_get_num_stats_entries(ppe);
	if (sram_num_stats_entries > 0) {
		sram_ppe_num_data_entries -= sram_num_stats_entries;
		/* PSE port 6 (CDM3) carries the NPU flow-stats updates.
		 * Keep it under the shared buffer flow-control instead of
		 * letting it fill the whole shared pool when the NPU stalls.
		 */
		airoha_fe_clear(eth, PSE_FC_CFG, PSE_PORT6_SHARE_DIS);
	}
	sram_ppe_num_data_entries =
		PPE_RAM_NUM_ENTRIES_SHIFT(sram_ppe_num_data_entries);

	for (i = 0; i < eth->soc->num_ppe; i++) {
		airoha_fe_wr(eth, REG_PPE_TB_BASE(i),
			     ppe->foe_dma + sram_tb_size);

		airoha_fe_rmw(eth, REG_PPE_BND_AGE0(i),
			      PPE_BIND_AGE0_DELTA_NON_L4 |
			      PPE_BIND_AGE0_DELTA_UDP,
			      FIELD_PREP(PPE_BIND_AGE0_DELTA_NON_L4, 60) |
			      FIELD_PREP(PPE_BIND_AGE0_DELTA_UDP, 60));
		airoha_fe_rmw(eth, REG_PPE_BND_AGE1(i),
			      PPE_BIND_AGE1_DELTA_TCP_FIN |
			      PPE_BIND_AGE1_DELTA_TCP,
			      FIELD_PREP(PPE_BIND_AGE1_DELTA_TCP_FIN, 1) |
			      FIELD_PREP(PPE_BIND_AGE1_DELTA_TCP, 60));

		airoha_fe_rmw(eth, REG_PPE_TB_HASH_CFG(i),
			      PPE_SRAM_TABLE_EN_MASK |
			      PPE_SRAM_HASH1_EN_MASK |
			      PPE_DRAM_TABLE_EN_MASK |
			      PPE_SRAM_HASH0_MODE_MASK |
			      PPE_SRAM_HASH1_MODE_MASK |
			      PPE_DRAM_HASH0_MODE_MASK |
			      PPE_DRAM_HASH1_MODE_MASK,
			      FIELD_PREP(PPE_SRAM_TABLE_EN_MASK, 1) |
			      FIELD_PREP(PPE_SRAM_HASH1_EN_MASK, 1) |
			      FIELD_PREP(PPE_SRAM_HASH1_MODE_MASK, 1) |
			      FIELD_PREP(PPE_DRAM_HASH1_MODE_MASK, 3));

		/* Without the AGE_* bits the PPE never expires entries and a
		 * stale flow keeps matching until it is explicitly removed.
		 * SCAN_MODE selects the ageing timer as the scan source.
		 */
		airoha_fe_rmw(eth, REG_PPE_TB_CFG(i),
			      PPE_TB_CFG_AGE_PREBIND_MASK |
			      PPE_TB_CFG_AGE_NON_L4_MASK |
			      PPE_TB_CFG_AGE_UNBIND_MASK |
			      PPE_TB_CFG_AGE_TCP_MASK |
			      PPE_TB_CFG_AGE_UDP_MASK |
			      PPE_TB_CFG_AGE_TCP_FIN_MASK |
			      PPE_TB_CFG_SCAN_MODE_MASK |
			      PPE_TB_CFG_SEARCH_MISS_MASK |
			      PPE_SRAM_TB_NUM_ENTRY_MASK |
			      PPE_DRAM_TB_NUM_ENTRY_MASK |
			      PPE_TB_CFG_KEEPALIVE_MASK |
			      PPE_TB_ENTRY_SIZE_MASK,
			      PPE_TB_CFG_AGE_PREBIND_MASK |
			      PPE_TB_CFG_AGE_NON_L4_MASK |
			      PPE_TB_CFG_AGE_UNBIND_MASK |
			      PPE_TB_CFG_AGE_TCP_MASK |
			      PPE_TB_CFG_AGE_UDP_MASK |
			      PPE_TB_CFG_AGE_TCP_FIN_MASK |
			      FIELD_PREP(PPE_TB_CFG_SCAN_MODE_MASK,
					 PPE_SCAN_MODE_CHECK_AGE) |
			      FIELD_PREP(PPE_TB_CFG_SEARCH_MISS_MASK, 3) |
			      FIELD_PREP(PPE_TB_ENTRY_SIZE_MASK, 0) |
			      FIELD_PREP(PPE_SRAM_TB_NUM_ENTRY_MASK,
					 sram_ppe_num_data_entries) |
			      FIELD_PREP(PPE_DRAM_TB_NUM_ENTRY_MASK,
					 dram_num_entries));

		/* Keep bind slots at their maximum so a bound flow is not
		 * evicted before the aging timer retires it.
		 */
		airoha_fe_wr(eth, REG_PPE_BIND_LIMIT0(i),
			     PPE_BIND_LIMIT0_QUARTER_MASK |
			     PPE_BIND_LIMIT0_HALF_MASK);
		airoha_fe_wr(eth, REG_PPE_BIND_LIMIT1(i),
			     PPE_BIND_LIMIT1_FULL_MASK |
			     FIELD_PREP(PPE_BIND_LIMIT1_NON_L4_MASK, 1));

		/* Retire a bound flow only after it stopped forwarding packets
		 * for the configured delay.
		 */
		airoha_fe_wr(eth, REG_PPE_UNBIND_AGE(i),
			     FIELD_PREP(PPE_UNBIND_AGE_MIN_PACKETS_MASK, 1000) |
			     FIELD_PREP(PPE_UNBIND_AGE_DELTA_MASK, 3));

		airoha_fe_rmw(eth, REG_PPE_BIND_RATE(i),
			      PPE_BIND_RATE_L2B_BIND_MASK |
			      PPE_BIND_RATE_BIND_MASK,
			      FIELD_PREP(PPE_BIND_RATE_L2B_BIND_MASK, bind_rate) |
			      FIELD_PREP(PPE_BIND_RATE_BIND_MASK, bind_rate));

		airoha_fe_wr(eth, REG_PPE_HASH_SEED(i), PPE_HASH_SEED);
		airoha_fe_clear(eth, REG_PPE_PPE_FLOW_CFG(i),
				PPE_FLOW_CFG_IP6_6RD_MASK);
	}

	for (i = 0; i < ARRAY_SIZE(eth->ports); i++) {
		struct airoha_gdm_port *port = eth->ports[i];
		int j;

		if (!port)
			continue;

		for (j = 0; j < ARRAY_SIZE(port->devs); j++) {
			struct airoha_gdm_dev *dev = port->devs[j];
			int ppe_id;
			u8 fport;

			if (!dev)
				continue;

			ppe_id = !airoha_is_lan_gdm_dev(dev) &&
				 airoha_ppe_is_enabled(eth, 1);
			fport = airoha_get_fe_port(dev);
			airoha_ppe_set_cpu_port(dev, ppe_id, fport);
			airoha_ppe_set_xmit_frame_size(dev);
		}
	}

	/* Replay all cached SMAC entries to every PPE after NPU init so both
	 * PPE1 and PPE2 hold identical UPDMEM contents.
	 */
	spin_lock_bh(&ppe_lock);
	for (i = 0; i < AIROHA_PPE_SMAC_MAX; i++) {
		if (!ppe->smac[i].valid)
			continue;
		airoha_ppe_write_upd_mem(eth, i, ppe->smac[i].addr);
	}
	spin_unlock_bh(&ppe_lock);
}

static void airoha_ppe_flow_mangle_eth(const struct flow_action_entry *act, void *eth)
{
	void *dest = eth + act->mangle.offset;
	const void *src = &act->mangle.val;

	if (act->mangle.offset > 8)
		return;

	if (act->mangle.mask == 0xffff) {
		src += 2;
		dest += 2;
	}

	memcpy(dest, src, act->mangle.mask ? 2 : 4);
}

static int airoha_ppe_flow_mangle_ports(const struct flow_action_entry *act,
					struct airoha_flow_data *data)
{
	u32 val = be32_to_cpu((__force __be32)act->mangle.val);

	switch (act->mangle.offset) {
	case 0:
		if ((__force __be32)act->mangle.mask == ~cpu_to_be32(0xffff))
			data->dst_port = cpu_to_be16(val);
		else
			data->src_port = cpu_to_be16(val >> 16);
		break;
	case 2:
		data->dst_port = cpu_to_be16(val);
		break;
	default:
		return -EINVAL;
	}

	return 0;
}

static int airoha_ppe_flow_mangle_ipv4(const struct flow_action_entry *act,
				       struct airoha_flow_data *data)
{
	__be32 *dest;

	switch (act->mangle.offset) {
	case offsetof(struct iphdr, saddr):
		dest = &data->v4.src_addr;
		break;
	case offsetof(struct iphdr, daddr):
		dest = &data->v4.dst_addr;
		break;
	default:
		return -EINVAL;
	}

	memcpy(dest, &act->mangle.val, sizeof(u32));

	return 0;
}

static int airoha_ppe_get_wdma_info(struct net_device *dev, const u8 *addr,
				    struct airoha_wdma_info *info)
{
	struct net_device_path_stack stack;
	struct net_device_path_ctx ctx = {
		.dev = dev,
	};
	struct net_device_path *path;
	int err;

	if (!dev)
		return -ENODEV;

	ether_addr_copy(ctx.daddr, addr);

	rcu_read_lock();
	err = dev_fill_forward_path(&ctx, &stack);
	rcu_read_unlock();
	if (err)
		return err;

	path = &stack.path[stack.num_paths - 1];
	if (path->type != DEV_PATH_MTK_WDMA)
		return -EINVAL;

	info->idx = path->mtk_wdma.wdma_idx;
	info->bss = path->mtk_wdma.bss;
	info->wcid = path->mtk_wdma.wcid;

	return 0;
}

static bool airoha_ppe_netdev_is_wlan(const struct net_device *netdev)
{
#if IS_ENABLED(CONFIG_CFG80211)
	return netdev->ieee80211_ptr != NULL;
#else
	return false;
#endif
}

static int airoha_get_dsa_port(struct net_device **dev)
{
#if IS_ENABLED(CONFIG_NET_DSA)
	struct dsa_port *dp = dsa_port_from_netdev(*dev);

	if (IS_ERR(dp))
		return -ENODEV;

	*dev = dsa_port_to_conduit(dp);
	return dp->index;
#else
	return -ENODEV;
#endif
}

static void airoha_ppe_foe_set_bridge_addrs(struct airoha_foe_bridge *br,
					    struct ethhdr *eh)
{
	br->dest_mac_hi = get_unaligned_be32(eh->h_dest);
	br->dest_mac_lo = get_unaligned_be16(eh->h_dest + 4);
	br->src_mac_hi = get_unaligned_be16(eh->h_source);
	br->src_mac_lo = get_unaligned_be32(eh->h_source + 2);
}

static u32
airoha_ppe_pon_lookup_tag(const struct airoha_pon_flow_table *table,
			  u16 vlan_id, u8 pbit)
{
	const struct airoha_pon_flow_entry *fallback = NULL;
	unsigned int i;

	for (i = 0; i < table->count; i++) {
		const struct airoha_pon_flow_entry *entry = &table->entries[i];

		if (!(entry->pbit_mask & BIT(pbit)))
			continue;
		if (entry->vlan_id == vlan_id)
			return entry->tag;
		if (entry->vlan_id == AIROHA_PON_VID_ANY && !fallback)
			fallback = entry;
	}

	return fallback ? fallback->tag : 0;
}

static int airoha_ppe_pon_select_flow(struct airoha_gdm_dev *dev,
				      const struct airoha_flow_data *data,
				      u32 *pon_tag)
{
	const struct airoha_pon_flow_table *table;
	u32 tag, first_tag = 0;
	u16 vlan_id;
	u8 pbit;

	/* EPON uses the fixed LLID channel configured by the line controller. */
	tag = READ_ONCE(dev->pon_qdma_tag);
	if (tag & AIROHA_PON_QDMA_VALID) {
		*pon_tag = tag;
		return 0;
	}

	table = rcu_dereference_protected(dev->pon_flow_table,
					  lockdep_is_held(&flow_offload_mutex) ||
					  lockdep_is_held(&ppe_lock));
	if (!table)
		return -EOPNOTSUPP;

	/* nf_flow_table orders VLAN_PUSH from the upper devices towards the
	 * hardware, so hdr[0] is the outer service tag the PON MAC transmits.
	 * Untagged packets use VID_ANY, matching ndo_start_xmit classification.
	 */
	vlan_id = data->vlan.num ? data->vlan.hdr[0].id : AIROHA_PON_VID_ANY;

	/* VLAN_PUSH actions carry no PCP, so the PON MAC always emits P-bit 0
	 * for an offloaded flow. Accept that exact mapping first: it is the
	 * classification the line card will really apply. Requiring all eight
	 * P-bits to share one GEM rejects perfectly valid VID mappings.
	 */
	tag = airoha_ppe_pon_lookup_tag(table, vlan_id, 0);
	if (tag & AIROHA_PON_QDMA_VALID) {
		*pon_tag = tag;
		return 0;
	}

	if (!data->vlan.num)
		return -EOPNOTSUPP;

	/* Fallback: tagged flows whose P-bit 0 is unmapped are still safe to
	 * offload when every P-bit resolves to the same T-CONT/GEM. Split
	 * mappings stay on the software path, which selects the channel per
	 * packet from the actual priority.
	 */
	for (pbit = 0; pbit < 8; pbit++) {
		tag = airoha_ppe_pon_lookup_tag(table, vlan_id, pbit);
		if (!(tag & AIROHA_PON_QDMA_VALID))
			return -EOPNOTSUPP;
		tag &= AIROHA_PON_QDMA_VALID | AIROHA_PON_QDMA_EPON |
		       AIROHA_PON_QDMA_TCONT_MASK | AIROHA_PON_QDMA_GEM_MASK;
		if (!pbit)
			first_tag = tag;
		else if (tag != first_tag)
			return -EOPNOTSUPP;
	}

	*pon_tag = first_tag;
	return 0;
}

/* IB1 VPM selects the TPID used for the outer tag the PPE inserts:
 * 1 -> 0x8100, 2 -> 0x88a8.
 */
static u32 airoha_ppe_vpm(const struct airoha_flow_data *data)
{
	if (!data->vlan.num)
		return 0;

	return data->vlan.hdr[0].proto == htons(ETH_P_8021AD) ? 2 : 1;
}

static int airoha_ppe_foe_entry_prepare(struct airoha_eth *eth,
					struct airoha_foe_entry *hwe,
					struct net_device *netdev, int type,
					struct airoha_flow_data *data,
					int l4proto, u8 dsfield,
					struct airoha_gdm_dev **egress_dev,
					u8 *smac_id_out)
{
	u32 qdata = FIELD_PREP(AIROHA_FOE_SHAPER_ID, 0x7f), ports_pad, val;
	u32 pon_tag = 0;
	int wlan_etype = -EINVAL, dsa_port = airoha_get_dsa_port(&netdev);
	struct airoha_foe_mac_info_common *l2;
	u8 smac_id = AIROHA_PPE_SMAC_KEEP;

	memset(hwe, 0, sizeof(*hwe));
	*egress_dev = NULL;
	if (smac_id_out)
		*smac_id_out = AIROHA_PPE_SMAC_KEEP;

	val = FIELD_PREP(AIROHA_FOE_IB1_BIND_STATE, AIROHA_FOE_STATE_BIND) |
	      FIELD_PREP(AIROHA_FOE_IB1_BIND_PACKET_TYPE, type) |
	      FIELD_PREP(AIROHA_FOE_IB1_BIND_UDP, l4proto == IPPROTO_UDP) |
	      FIELD_PREP(AIROHA_FOE_IB1_BIND_VLAN_LAYER, data->vlan.num) |
	      FIELD_PREP(AIROHA_FOE_IB1_BIND_VPM, airoha_ppe_vpm(data)) |
	      FIELD_PREP(AIROHA_FOE_IB1_BIND_PPPOE, data->pppoe.num) |
	      AIROHA_FOE_IB1_BIND_TTL;
	hwe->ib1 = val;

	val = FIELD_PREP(AIROHA_FOE_IB2_PORT_AG, 0x1f);
	if (netdev) {
		struct airoha_wdma_info info = {};

		if (!airoha_ppe_get_wdma_info(netdev, data->eth.h_dest,
					      &info)) {
			val |= FIELD_PREP(AIROHA_FOE_IB2_NBQ, info.idx) |
			       FIELD_PREP(AIROHA_FOE_IB2_PSE_PORT,
					  FE_PSE_PORT_CDM4);
			qdata |= FIELD_PREP(AIROHA_FOE_ACTDP, info.bss);
			wlan_etype = FIELD_PREP(AIROHA_FOE_MAC_WDMA_BAND,
						info.idx) |
				     FIELD_PREP(AIROHA_FOE_MAC_WDMA_WCID,
						info.wcid);
		} else {
			struct airoha_gdm_dev *dev = netdev_priv(netdev);
			struct airoha_gdm_port *port;
			int err;
			u8 pse_port, channel, priority;

			if (!airoha_is_valid_gdm_dev(eth, dev))
				return -EINVAL;
			*egress_dev = dev;

			port = dev->port;
			if (dsa_port >= 0 || airoha_is_lan_gdm_dev(dev))
				pse_port = port->id == 4 ? FE_PSE_PORT_GDM4
							 : port->id;
			else
				pse_port = 2; /* uplink relies on GDM2
					       * loopback
					       */

			/* For traffic forwarded to DSA devices select QoS
			 * channel according to the DSA user port index, rely
			 * on port id otherwise.
			 */
			if (test_bit(AIROHA_DEV_F_PON, &dev->flags)) {
				err = airoha_ppe_pon_select_flow(dev, data,
								 &pon_tag);
				if (err)
					return err;
				channel = FIELD_GET(AIROHA_PON_QDMA_TCONT_MASK,
						    pon_tag);
			} else {
				channel = dsa_port >= 0 ? dsa_port : port->id;
				channel %= AIROHA_NUM_QOS_CHANNELS;
			}
			priority = rt_tos2priority(dsfield);
			priority = priority % AIROHA_NUM_QOS_QUEUES;
			qdata |= FIELD_PREP(AIROHA_FOE_CHANNEL, channel) |
				 FIELD_PREP(AIROHA_FOE_QID, priority);

			val |= FIELD_PREP(AIROHA_FOE_IB2_PSE_PORT, pse_port) |
			       FIELD_PREP(AIROHA_FOE_IB2_DSCP, dsfield) |
			       AIROHA_FOE_IB2_PSE_QOS;
			/* For downlink traffic consume SRAM memory for hw
			 * forwarding descriptors queue.
			 */
			if (airoha_is_lan_gdm_dev(dev))
				val |= AIROHA_FOE_IB2_FAST_PATH;
			/* GDM3/GDM4 select their external SerDes through NBQ. */
			if (pse_port == FE_PSE_PORT_GDM3 ||
			    pse_port == FE_PSE_PORT_GDM4)
				val |= FIELD_PREP(AIROHA_FOE_IB2_NBQ, dev->nbq);
			if (dsa_port >= 0)
				val |= FIELD_PREP(AIROHA_FOE_IB2_NBQ,
						  dsa_port);
			else if (pon_tag & AIROHA_PON_QDMA_VALID)
				/* PON NBOQ and QDMA CHAN both carry T-CONT or LLID. */
				val |= FIELD_PREP(AIROHA_FOE_IB2_NBQ, channel);

			if (type >= PPE_PKT_TYPE_IPV6_ROUTE_3T) {
				err = airoha_ppe_smac_get(eth->ppe, port->id,
							  data->eth.h_source,
							  &smac_id);
				if (err)
					return err;
			}
		}
	}

	if (is_multicast_ether_addr(data->eth.h_dest))
		val |= AIROHA_FOE_IB2_MULTICAST;

	ports_pad = 0xa5a5a500 | (l4proto & 0xff);
	if (type == PPE_PKT_TYPE_IPV4_ROUTE)
		hwe->ipv4.orig_tuple.ports = ports_pad;
	if (type == PPE_PKT_TYPE_IPV6_ROUTE_3T)
		hwe->ipv6.ports = ports_pad;

	if (type == PPE_PKT_TYPE_BRIDGE) {
		airoha_ppe_foe_set_bridge_addrs(&hwe->bridge, &data->eth);
		hwe->bridge.data = qdata;
		hwe->bridge.ib2 = val;
		l2 = &hwe->bridge.l2.common;
	} else if (type >= PPE_PKT_TYPE_IPV6_ROUTE_3T) {
		hwe->ipv6.data = qdata;
		hwe->ipv6.ib2 = val;
		l2 = &hwe->ipv6.l2;
		l2->etype = ETH_P_IPV6;
	} else {
		hwe->ipv4.data = qdata;
		hwe->ipv4.ib2 = val;
		l2 = &hwe->ipv4.l2.common;
		l2->etype = ETH_P_IP;
	}

	l2->dest_mac_hi = get_unaligned_be32(data->eth.h_dest);
	l2->dest_mac_lo = get_unaligned_be16(data->eth.h_dest + 4);
	if (type <= PPE_PKT_TYPE_IPV4_DSLITE) {
		struct airoha_foe_mac_info *mac_info;

		l2->src_mac_hi = get_unaligned_be32(data->eth.h_source);
		hwe->ipv4.l2.src_mac_lo =
			get_unaligned_be16(data->eth.h_source + 4);

		mac_info = (struct airoha_foe_mac_info *)l2;
		mac_info->pppoe_id = data->pppoe.sid;
	} else {
		l2->src_mac_hi = FIELD_PREP(AIROHA_FOE_MAC_SMAC_ID, smac_id) |
				 FIELD_PREP(AIROHA_FOE_MAC_PPPOE_ID,
					    data->pppoe.sid);
	}

	if (data->vlan.num) {
		l2->vlan1 = data->vlan.hdr[0].id;
		if (data->vlan.num == 2)
			l2->vlan2 = data->vlan.hdr[1].id;
	}

	if (wlan_etype >= 0) {
		l2->etype = wlan_etype;
	} else if (dsa_port >= 0) {
		l2->etype = BIT(dsa_port);
		l2->etype |= !data->vlan.num ? BIT(15) : 0;
	} else if (pon_tag & AIROHA_PON_QDMA_VALID) {
		/* PON MAC interprets FOE etype as GPON GEM Port-ID. EPON selects LLID
		 * through channel and leaves special tag zero. IB1_PPPOE and pppoe_id
		 * carry PPPoE type and session metadata.
		 */
		l2->etype = pon_tag & AIROHA_PON_QDMA_EPON ? 0 :
			FIELD_GET(AIROHA_PON_QDMA_GEM_MASK, pon_tag);
	} else if (data->pppoe.num) {
		l2->etype = ETH_P_PPP_SES;
	}

	if (smac_id_out)
		*smac_id_out = smac_id;

	return 0;
}

static int airoha_ppe_foe_entry_set_ipv4_tuple(struct airoha_foe_entry *hwe,
					       struct airoha_flow_data *data,
					       bool egress)
{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1);
	struct airoha_foe_ipv4_tuple *t;

	switch (type) {
	case PPE_PKT_TYPE_IPV4_HNAPT:
		if (egress) {
			t = &hwe->ipv4.new_tuple;
			break;
		}
		fallthrough;
	case PPE_PKT_TYPE_IPV4_DSLITE:
	case PPE_PKT_TYPE_IPV4_ROUTE:
		t = &hwe->ipv4.orig_tuple;
		break;
	default:
		WARN_ON_ONCE(1);
		return -EINVAL;
	}

	t->src_ip = be32_to_cpu(data->v4.src_addr);
	t->dest_ip = be32_to_cpu(data->v4.dst_addr);

	if (type != PPE_PKT_TYPE_IPV4_ROUTE) {
		t->src_port = be16_to_cpu(data->src_port);
		t->dest_port = be16_to_cpu(data->dst_port);
	}

	return 0;
}

static int airoha_ppe_foe_entry_set_ipv6_tuple(struct airoha_foe_entry *hwe,
					       struct airoha_flow_data *data)

{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1);
	u32 *src, *dest;

	switch (type) {
	case PPE_PKT_TYPE_IPV6_ROUTE_5T:
	case PPE_PKT_TYPE_IPV6_6RD:
		hwe->ipv6.src_port = be16_to_cpu(data->src_port);
		hwe->ipv6.dest_port = be16_to_cpu(data->dst_port);
		fallthrough;
	case PPE_PKT_TYPE_IPV6_ROUTE_3T:
		src = hwe->ipv6.src_ip;
		dest = hwe->ipv6.dest_ip;
		break;
	default:
		WARN_ON_ONCE(1);
		return -EINVAL;
	}

	ipv6_addr_be32_to_cpu(src, data->v6.src_addr.s6_addr32);
	ipv6_addr_be32_to_cpu(dest, data->v6.dst_addr.s6_addr32);

	return 0;
}

static u32 airoha_ppe_foe_get_entry_hash(struct airoha_ppe *ppe,
					 struct airoha_foe_entry *hwe)
{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1);
	u32 ppe_hash_mask = airoha_ppe_get_total_num_entries(ppe) - 1;
	u32 hash, hv1, hv2, hv3;

	switch (type) {
	case PPE_PKT_TYPE_IPV4_ROUTE:
	case PPE_PKT_TYPE_IPV4_HNAPT:
		hv1 = hwe->ipv4.orig_tuple.ports;
		hv2 = hwe->ipv4.orig_tuple.dest_ip;
		hv3 = hwe->ipv4.orig_tuple.src_ip;
		break;
	case PPE_PKT_TYPE_IPV6_ROUTE_3T:
	case PPE_PKT_TYPE_IPV6_ROUTE_5T:
		hv1 = hwe->ipv6.src_ip[3] ^ hwe->ipv6.dest_ip[3];
		hv1 ^= hwe->ipv6.ports;

		hv2 = hwe->ipv6.src_ip[2] ^ hwe->ipv6.dest_ip[2];
		hv2 ^= hwe->ipv6.dest_ip[0];

		hv3 = hwe->ipv6.src_ip[1] ^ hwe->ipv6.dest_ip[1];
		hv3 ^= hwe->ipv6.src_ip[0];
		break;
	case PPE_PKT_TYPE_BRIDGE: {
		struct airoha_foe_mac_info *l2 = &hwe->bridge.l2;

		hv1 = l2->common.src_mac_hi & 0xffff;
		hv1 = hv1 << 16 | l2->src_mac_lo;

		hv2 = l2->common.dest_mac_lo;
		hv2 = hv2 << 16;
		hv2 = hv2 | ((l2->common.src_mac_hi & 0xffff0000) >> 16);

		hv3 = l2->common.dest_mac_hi;
		break;
	}
	case PPE_PKT_TYPE_IPV4_DSLITE:
	case PPE_PKT_TYPE_IPV6_6RD:
	default:
		WARN_ON_ONCE(1);
		return ppe_hash_mask;
	}

	hash = (hv1 & hv2) | ((~hv1) & hv3);
	hash = (hash >> 24) | ((hash & 0xffffff) << 8);
	hash ^= hv1 ^ hv2 ^ hv3;
	hash ^= hash >> 16;
	hash &= ppe_hash_mask;

	return hash;
}

static int airoha_ppe_foe_get_flow_stats_index(struct airoha_ppe *ppe,
					       u32 hash, u32 *index)
{
	int ppe_num_stats_entries;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries < 0)
		return ppe_num_stats_entries;

	*index = hash >= ppe_num_stats_entries ? hash - PPE_STATS_NUM_ENTRIES
					       : hash;

	return 0;
}

static void airoha_ppe_foe_flow_stat_entry_reset(struct airoha_ppe *ppe,
						 struct airoha_npu *npu,
						 int index)
{
	if (!npu->stats)
		return;

	memset_io(&npu->stats[index], 0, sizeof(*npu->stats));
	memset(&ppe->foe_stats[index], 0, sizeof(*ppe->foe_stats));
}

static void airoha_ppe_foe_flow_stats_reset(struct airoha_ppe *ppe,
					    struct airoha_npu *npu)
{
	int i, ppe_num_stats_entries;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries < 0)
		return;

	for (i = 0; i < ppe_num_stats_entries; i++)
		airoha_ppe_foe_flow_stat_entry_reset(ppe, npu, i);
}

static void airoha_ppe_foe_flow_stats_update(struct airoha_ppe *ppe,
					     struct airoha_npu *npu,
					     struct airoha_foe_entry *hwe,
					     u32 hash)
{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1);
	u32 index, pse_port, val, *data, *ib2, *meter;
	int ppe_num_stats_entries;
	u8 nbq;

	/* Flow accounting diverts every accelerated flow to CDM3 for the
	 * NPU to consume; without a mapped stats window those frames are
	 * neither accounted nor released, so keep the real egress here.
	 */
	if (!npu->stats)
		return;

	/* Never redirect PPE-offloaded flows to PSE port 6 (CDM3 / NPU).
	 * On EN7581 firmware 1456.62 the NPU flow-stats consumer stalls on
	 * bursty traffic, the stuck port-6 OQ fills the whole PSE shared
	 * buffer and every accelerated flow is stuck behind it until a
	 * reboot. Keep hardware offload on the native egress path: PPE
	 * still forwards at line rate in hardware, only the optional per
	 * flow NPU counters are not updated.
	 */
	return;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries < 0)
		return;

	if (airoha_ppe_foe_get_flow_stats_index(ppe, hash, &index))
		return;

	if (index >= ppe_num_stats_entries)
		return;

	if (airoha_is_7581(ppe->eth) && type == PPE_PKT_TYPE_BRIDGE) {
		/* Native L2B keeps the forwarding fields and stats meter at
		 * 40, 44 and 64 respectively; NPU stats stay indexed by hash. */
		data = &hwe->l2b.data;
		ib2 = &hwe->l2b.ib2;
		meter = &hwe->l2b.meter;
	} else if (type == PPE_PKT_TYPE_BRIDGE) {
		data = &hwe->bridge.data;
		ib2 = &hwe->bridge.ib2;
		meter = &hwe->bridge.l2.meter;
	} else if (type >= PPE_PKT_TYPE_IPV6_ROUTE_3T) {
		data = &hwe->ipv6.data;
		ib2 = &hwe->ipv6.ib2;
		meter = &hwe->ipv6.meter;
	} else {
		data = &hwe->ipv4.data;
		ib2 = &hwe->ipv4.ib2;
		meter = &hwe->ipv4.l2.meter;
	}

	pse_port = FIELD_GET(AIROHA_FOE_IB2_PSE_PORT, *ib2);
	if (pse_port == FE_PSE_PORT_CDM4)
		return;

	airoha_ppe_foe_flow_stat_entry_reset(ppe, npu, index);

	val = FIELD_GET(AIROHA_FOE_CHANNEL | AIROHA_FOE_QID, *data);
	*data = (*data & ~AIROHA_FOE_ACTDP) |
		FIELD_PREP(AIROHA_FOE_ACTDP, val);

	val = *ib2 & (AIROHA_FOE_IB2_NBQ | AIROHA_FOE_IB2_PSE_PORT |
		      AIROHA_FOE_IB2_PSE_QOS | AIROHA_FOE_IB2_FAST_PATH);
	*meter |= FIELD_PREP(AIROHA_FOE_TUNNEL_MTU, val);

	nbq = pse_port == 1 ? 6 : 5;
	*ib2 &= ~(AIROHA_FOE_IB2_NBQ | AIROHA_FOE_IB2_PSE_PORT |
		  AIROHA_FOE_IB2_PSE_QOS);
	*ib2 |= FIELD_PREP(AIROHA_FOE_IB2_PSE_PORT, 6) |
		FIELD_PREP(AIROHA_FOE_IB2_NBQ, nbq);
}

static bool airoha_ppe_bridge_slot_retiring(struct airoha_ppe *ppe, u32 hash)
{
	return hash < airoha_ppe_get_total_sram_num_entries(ppe) &&
	       test_bit(hash, ppe->bridge_retire);
}

static struct airoha_foe_entry *
airoha_ppe_foe_get_entry_locked(struct airoha_ppe *ppe, u32 hash)
{
	u32 sram_num_entries = airoha_ppe_get_total_sram_num_entries(ppe);

	lockdep_assert_held(&ppe_lock);

	if (airoha_ppe_bridge_slot_retiring(ppe, hash))
		return NULL;

	if (hash < sram_num_entries) {
		u32 *hwe = ppe->foe + hash * sizeof(struct airoha_foe_entry);
		bool ppe2 = hash >= PPE_SRAM_NUM_ENTRIES;
		struct airoha_eth *eth = ppe->eth;
		u32 val;
		int i;

		airoha_fe_wr(ppe->eth, REG_PPE_RAM_CTRL(ppe2),
			     FIELD_PREP(PPE_SRAM_CTRL_ENTRY_MASK, hash) |
			     PPE_SRAM_CTRL_REQ_MASK);
		if (read_poll_timeout_atomic(airoha_fe_rr, val,
					     val & PPE_SRAM_CTRL_ACK_MASK,
					     10, 100, false, eth,
					     REG_PPE_RAM_CTRL(ppe2)))
			return NULL;

		for (i = 0; i < sizeof(struct airoha_foe_entry) / sizeof(*hwe);
		     i++)
			hwe[i] = airoha_fe_rr(eth,
					      REG_PPE_RAM_ENTRY(ppe2, i));
	}

	return ppe->foe + hash * sizeof(struct airoha_foe_entry);
}

struct airoha_foe_entry *airoha_ppe_foe_get_entry(struct airoha_ppe *ppe,
						  u32 hash)
{
	struct airoha_foe_entry *hwe;

	spin_lock_bh(&ppe_lock);
	hwe = airoha_ppe_foe_get_entry_locked(ppe, hash);
	spin_unlock_bh(&ppe_lock);

	return hwe;
}

static bool airoha_ppe_foe_compare_entry(struct airoha_flow_table_entry *e,
					 struct airoha_foe_entry *hwe)
{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, e->data.ib1);
	int len;

	if ((hwe->ib1 ^ e->data.ib1) & AIROHA_FOE_IB1_BIND_UDP)
		return false;

	if (type > PPE_PKT_TYPE_IPV4_DSLITE)
		len = offsetof(struct airoha_foe_entry, ipv6.data);
	else
		len = offsetof(struct airoha_foe_entry, ipv4.ib2);

	return !memcmp(&e->data.d, &hwe->d, len - sizeof(hwe->ib1));
}

static int airoha_ppe_foe_commit_sram_entry(struct airoha_ppe *ppe, u32 hash)
{
	struct airoha_foe_entry *hwe = ppe->foe + hash * sizeof(*hwe);
	bool ppe2 = hash >= PPE_SRAM_NUM_ENTRIES;
	u32 *ptr = (u32 *)hwe, val;
	int i;

	for (i = 0; i < sizeof(*hwe) / sizeof(*ptr); i++)
		airoha_fe_wr(ppe->eth, REG_PPE_RAM_ENTRY(ppe2, i), ptr[i]);

	wmb();
	airoha_fe_wr(ppe->eth, REG_PPE_RAM_CTRL(ppe2),
		     FIELD_PREP(PPE_SRAM_CTRL_ENTRY_MASK, hash) |
		     PPE_SRAM_CTRL_WR_MASK | PPE_SRAM_CTRL_REQ_MASK);

	return read_poll_timeout_atomic(airoha_fe_rr, val,
					val & PPE_SRAM_CTRL_ACK_MASK,
					10, 100, false, ppe->eth,
					REG_PPE_RAM_CTRL(ppe2));
}

static void airoha_ppe_forget_bridge_slot(struct airoha_ppe *ppe, u32 hash)
{
	struct airoha_bridge_slot *slot = &ppe->bridge_slots[hash];

	if (!test_and_clear_bit(hash, ppe->bridge_bound))
		return;

	if (slot->child) {
		hlist_del(&slot->child->l2_subflow_node);
		kfree(slot->child);
	}
	slot->child = NULL;
}

static int airoha_ppe_foe_commit_entry(struct airoha_ppe *ppe,
				       struct airoha_foe_entry *e,
				       u32 hash, bool rx_wlan)
{
	u32 sram_num_entries = airoha_ppe_get_total_sram_num_entries(ppe);
	struct airoha_foe_entry *hwe = ppe->foe + hash * sizeof(*hwe);
	u32 ts = airoha_ppe_get_timestamp(ppe);
	struct airoha_eth *eth = ppe->eth;
	struct airoha_npu *npu;
	int err = 0;

	if (airoha_ppe_bridge_slot_retiring(ppe, hash))
		return -EBUSY;

	airoha_ppe_forget_bridge_slot(ppe, hash);
	if (airoha_is_7581(eth) &&
	    FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1) ==
	    PPE_PKT_TYPE_BRIDGE &&
	    FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, e->ib1) ==
	    PPE_PKT_TYPE_BRIDGE) {
		struct airoha_foe_l2b native_l2 = hwe->l2b;

		memcpy(&hwe->d, &e->d, sizeof(*hwe) - sizeof(hwe->ib1));
		/* The generic copy uses the software bridge layout. Restore the
		 * native learned key, while keeping the new forwarding fields. */
		memcpy(&hwe->l2b, &native_l2,
		       offsetof(struct airoha_foe_l2b, data));
	} else {
		memcpy(&hwe->d, &e->d, sizeof(*hwe) - sizeof(hwe->ib1));
	}
	wmb();

	e->ib1 &= ~AIROHA_FOE_IB1_BIND_TIMESTAMP;
	e->ib1 |= FIELD_PREP(AIROHA_FOE_IB1_BIND_TIMESTAMP, ts);
	hwe->ib1 = e->ib1;

	rcu_read_lock();

	npu = rcu_dereference(eth->npu);
	if (!npu) {
		err = -ENODEV;
		goto unlock;
	}

	if (!rx_wlan)
		airoha_ppe_foe_flow_stats_update(ppe, npu, hwe, hash);

	if (hash < sram_num_entries)
		err = airoha_ppe_foe_commit_sram_entry(ppe, hash);
	if (!err && ppe->pon_vlan_flows)
		__clear_bit(hash, ppe->pon_vlan_flows);
unlock:
	rcu_read_unlock();

	return err;
}

#include <linux/airoha_ppe_compat.h>
extern struct airoha_eth *airoha_pon_compat_get_eth(void);

static struct airoha_ppe *airoha_ppe_mc_instance(void)
{
	struct airoha_eth *eth = airoha_pon_compat_get_eth();

	return eth ? READ_ONCE(eth->ppe) : NULL;
}

static void airoha_ppe_mc_group_mac(const struct airoha_ppe_mc_info *info,
					    u8 *mac)
{
	memset(mac, 0, ETH_ALEN);

	if (info->proto == AIROHA_PPE_MC_PROTO_IPV4) {
		mac[0] = 0x01;
		mac[1] = 0x00;
		mac[2] = 0x5e;
		mac[3] = info->grp_addr[1] & 0x7f;
		mac[4] = info->grp_addr[2];
		mac[5] = info->grp_addr[3];
	} else if (info->proto == AIROHA_PPE_MC_PROTO_IPV6) {
		mac[0] = 0x33;
		mac[1] = 0x33;
		memcpy(&mac[2], &info->grp_addr[12], 4);
	}
}

/* AN7581 hardware-learned bridge entries use the native L2B layout, while
 * CPU templates and DRAM copies keep the software bridge layout.
 */
static bool airoha_ppe_mc_uses_l2b(const struct airoha_ppe *ppe,
				   const struct airoha_foe_entry *hwe)
{
	return airoha_is_7581(ppe->eth) &&
	       FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1) ==
	       PPE_PKT_TYPE_BRIDGE;
}

static u32 airoha_ppe_mc_ib2(const struct airoha_foe_entry *hwe, bool l2b)
{
	return l2b ? hwe->l2b.ib2 : hwe->bridge.ib2;
}

static void airoha_ppe_mc_set_ib2(struct airoha_foe_entry *hwe, bool l2b,
				  u32 ib2)
{
	if (l2b)
		hwe->l2b.ib2 = ib2;
	else
		hwe->bridge.ib2 = ib2;
}

static u16 airoha_ppe_mc_vlan(const struct airoha_foe_entry *hwe, bool l2b,
			      int index)
{
	if (l2b)
		return index ? hwe->l2b.vlan2 : hwe->l2b.vlan1;

	return index ? hwe->bridge.l2.common.vlan2 :
		       hwe->bridge.l2.common.vlan1;
}

static void airoha_ppe_mc_dest_mac(const struct airoha_foe_entry *hwe, bool l2b,
				   u8 *mac)
{
	u32 hi = l2b ? hwe->l2b.dest_mac_hi :
		       hwe->bridge.l2.common.dest_mac_hi;
	u16 lo = l2b ? hwe->l2b.dest_mac_lo :
		       hwe->bridge.l2.common.dest_mac_lo;

	put_unaligned_be32(hi, mac);
	put_unaligned_be16(lo, mac + 4);
}

static bool airoha_ppe_mc_match(const struct airoha_ppe *ppe,
				const struct airoha_foe_entry *hwe,
				const struct airoha_ppe_mc_info *info)
{
	u8 mac[ETH_ALEN], entry_mac[ETH_ALEN];
	u16 outer, inner, vlan1, vlan2;
	bool l2b;

	if (FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, hwe->ib1) !=
	    AIROHA_FOE_STATE_BIND ||
	    FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1) !=
	    PPE_PKT_TYPE_BRIDGE)
		return false;

	l2b = airoha_ppe_mc_uses_l2b(ppe, hwe);
	if (!(airoha_ppe_mc_ib2(hwe, l2b) & AIROHA_FOE_IB2_MULTICAST))
		return false;

	airoha_ppe_mc_group_mac(info, mac);
	airoha_ppe_mc_dest_mac(hwe, l2b, entry_mac);
	if (!ether_addr_equal(mac, entry_mac))
		return false;

	vlan1 = airoha_ppe_mc_vlan(hwe, l2b, 0) & VLAN_VID_MASK;
	vlan2 = airoha_ppe_mc_vlan(hwe, l2b, 1) & VLAN_VID_MASK;

	/* Legacy group-only diagnostics can omit the VLAN. Changes to an
	 * existing flow must match the learned ingress and its egress tags.
	 * The non-native layout does not expose a reliable ingress VID.
	 */
	if (!info->orig_dev && !info->vlan_tag_num)
		return true;

	outer = info->outer_tci & VLAN_VID_MASK;
	inner = info->inner_tci & VLAN_VID_MASK;
	if (info->orig_dev && (!l2b ||
	    (hwe->l2b.ingress_vlan & VLAN_VID_MASK) != outer))
		return false;

	if (!info->vlan_tag_num)
		return !vlan1 && !vlan2;
	if (info->vlan_tag_num == 1)
		return vlan1 == outer && !vlan2;
	return info->vlan_tag_num == 2 && vlan1 == outer && vlan2 == inner;
}

static struct airoha_foe_entry *
airoha_ppe_mc_find_locked(struct airoha_ppe *ppe,
				  const struct airoha_ppe_mc_info *info,
				  u32 foe_index, u32 *hash)
{
	u32 total = airoha_ppe_get_total_num_entries(ppe);
	struct airoha_foe_entry *found = NULL;
	u32 i;

	if (foe_index < total) {
		struct airoha_foe_entry *hwe;

		hwe = airoha_ppe_foe_get_entry_locked(ppe, foe_index);
		if (hwe && airoha_ppe_mc_match(ppe, hwe, info)) {
			*hash = foe_index;
			return hwe;
		}
	}

	for (i = 0; i < total; i++) {
		struct airoha_foe_entry *hwe;

		if (i == foe_index)
			continue;
		hwe = airoha_ppe_foe_get_entry_locked(ppe, i);
		if (!hwe)
			return ERR_PTR(-ETIMEDOUT);
		if (airoha_ppe_mc_match(ppe, hwe, info)) {
			if (found)
				return ERR_PTR(-ENOTUNIQ);
			*hash = i;
			found = hwe;
		}
	}

	return found;
}

static int airoha_ppe_mc_apply(struct airoha_ppe *ppe,
				 struct airoha_foe_entry *hwe, u32 hash,
				 u32 port_mask)
{
	bool l2b = airoha_ppe_mc_uses_l2b(ppe, hwe);
	u32 ib2, old_ib2;

	/* SDK bits 0-3 are the only unambiguous EN7581 LAN mapping. */
	if (port_mask & ~0x0fU)
		return -EOPNOTSUPP;

	old_ib2 = airoha_ppe_mc_ib2(hwe, l2b);
	if (FIELD_GET(AIROHA_FOE_IB2_PORT_AG, old_ib2) == port_mask)
		return 0;
	ib2 = old_ib2 & ~AIROHA_FOE_IB2_PORT_AG;
	ib2 |= FIELD_PREP(AIROHA_FOE_IB2_PORT_AG, port_mask);
	airoha_ppe_mc_set_ib2(hwe, l2b, ib2);
	wmb();
	if (hash < airoha_ppe_get_total_sram_num_entries(ppe)) {
		int err = airoha_ppe_foe_commit_sram_entry(ppe, hash);

		if (err)
			airoha_ppe_mc_set_ib2(hwe, l2b, old_ib2);
		return err;
	}
	return 0;
}

static int airoha_ppe_mc_invalidate(struct airoha_ppe *ppe,
				    struct airoha_foe_entry *hwe, u32 hash)
{
	u32 old_ib1 = READ_ONCE(hwe->ib1);
	u32 ib1 = (old_ib1 & ~AIROHA_FOE_IB1_BIND_STATE) |
		  FIELD_PREP(AIROHA_FOE_IB1_BIND_STATE, AIROHA_FOE_STATE_INVALID);

	WRITE_ONCE(hwe->ib1, ib1);
	wmb();
	if (hash < airoha_ppe_get_total_sram_num_entries(ppe)) {
		int err = airoha_ppe_foe_commit_sram_entry(ppe, hash);

		if (err)
			WRITE_ONCE(hwe->ib1, old_ib1);
		return err;
	}
	return 0;
}

int airoha_ppe_mc_update(const struct airoha_ppe_mc_info *info,
			 u32 update_mode, u32 op_type, u32 port_mask, u32 local)
{
	struct airoha_ppe *ppe;
	struct airoha_foe_entry *hwe;
	u32 hash;
	int err;

	if (!info || (info->proto != AIROHA_PPE_MC_PROTO_IPV4 &&
		      info->proto != AIROHA_PPE_MC_PROTO_IPV6))
		return -EINVAL;
	if (!info->orig_dev || info->vlan_tag_num > 2)
		return -EINVAL;
	if (update_mode & (AIROHA_PPE_MC_UPDATE_VLAN |
			   AIROHA_PPE_MC_UPDATE_SRCIP))
		return -EOPNOTSUPP;
	if (op_type != 0 || local)
		return -EOPNOTSUPP;

	ppe = airoha_ppe_mc_instance();
	if (!ppe)
		return -ENODEV;

	spin_lock_bh(&ppe_lock);
	hwe = airoha_ppe_mc_find_locked(ppe, info, 0xffff, &hash);
	if (IS_ERR(hwe))
		err = PTR_ERR(hwe);
	else if (!hwe)
		err = -ENOENT;
	else if (!port_mask)
		err = airoha_ppe_mc_invalidate(ppe, hwe, hash);
	else
		err = airoha_ppe_mc_apply(ppe, hwe, hash, port_mask);
	spin_unlock_bh(&ppe_lock);

	return err;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_update);

int airoha_ppe_mc_clear(void)
{
	struct airoha_ppe *ppe = airoha_ppe_mc_instance();
	int err = 0;
	u32 total, i;

	if (!ppe)
		return -ENODEV;

	total = airoha_ppe_get_total_num_entries(ppe);
	spin_lock_bh(&ppe_lock);
	for (i = 0; i < total; i++) {
		struct airoha_foe_entry *hwe;
		int ret;

		hwe = airoha_ppe_foe_get_entry_locked(ppe, i);
		if (!hwe) {
			err = err ?: -ETIMEDOUT;
			continue;
		}
		if (FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, hwe->ib1) !=
		    AIROHA_FOE_STATE_BIND ||
		    FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1) !=
		    PPE_PKT_TYPE_BRIDGE ||
		    !(airoha_ppe_mc_ib2(hwe, airoha_ppe_mc_uses_l2b(ppe, hwe)) &
		      AIROHA_FOE_IB2_MULTICAST))
			continue;
		ret = airoha_ppe_mc_invalidate(ppe, hwe, i);
		err = err ?: ret;
	}
	spin_unlock_bh(&ppe_lock);

	return err;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_clear);

int airoha_ppe_mc_get_portmask(const struct airoha_ppe_mc_info *info,
			       u32 foe_index)
{
	struct airoha_ppe *ppe = airoha_ppe_mc_instance();
	struct airoha_foe_entry *hwe;
	u32 hash, port_mask;

	if (!info)
		return -EINVAL;

	if (!ppe)
		return -ENODEV;

	spin_lock_bh(&ppe_lock);
	hwe = airoha_ppe_mc_find_locked(ppe, info, foe_index, &hash);
	if (IS_ERR(hwe)) {
		spin_unlock_bh(&ppe_lock);
		return PTR_ERR(hwe);
	}
	port_mask = hwe ?
		FIELD_GET(AIROHA_FOE_IB2_PORT_AG,
			  airoha_ppe_mc_ib2(hwe, airoha_ppe_mc_uses_l2b(ppe, hwe))) :
		0;
	spin_unlock_bh(&ppe_lock);

	return hwe ? (port_mask & 0x0f) : -ENOENT;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_get_portmask);

int airoha_ppe_mc_subscribe(const struct airoha_ppe_mc_info *info,
			   u32 update_mode)
{
	return info && update_mode ? 0 : -EINVAL;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_subscribe);

int airoha_ppe_mc_get_local(const struct airoha_ppe_mc_info *info)
{
	return info ? 0 : -EINVAL;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_get_local);

int airoha_ppe_mc_get_origdev(struct airoha_ppe_mc_info *info)
{
	return info ? -EOPNOTSUPP : -EINVAL;
}
EXPORT_SYMBOL_GPL(airoha_ppe_mc_get_origdev);

static void airoha_ppe_bridge_sram_enable(struct airoha_ppe *ppe, bool enable)
{
	struct airoha_eth *eth = ppe->eth;
	int i;

	for (i = 0; i < eth->soc->num_ppe; i++) {
		airoha_fe_rmw(eth, REG_PPE_TB_HASH_CFG(i), PPE_SRAM_TABLE_EN_MASK,
			      enable ? PPE_SRAM_TABLE_EN_MASK : 0);
		airoha_fe_rr(eth, REG_PPE_TB_HASH_CFG(i));
	}
}

static void airoha_ppe_retire_bridge_sram(struct work_struct *work)
{
	struct airoha_ppe *ppe = container_of(to_delayed_work(work),
					      struct airoha_ppe, bridge_retire_work);
	u32 limit = airoha_ppe_get_total_sram_num_entries(ppe);
	unsigned long hash;

	for (;;) {
		spin_lock_bh(&ppe_lock);
		if (ppe->bridge_stopping)
			goto unlock;

		hash = find_first_bit(ppe->bridge_retire, limit);
		if (hash >= limit) {
			airoha_ppe_bridge_sram_enable(ppe, true);
			goto unlock;
		}

		if (airoha_ppe_foe_commit_sram_entry(ppe, hash)) {
			dev_warn_ratelimited(ppe->eth->dev,
					     "PPE SRAM slot %lu retirement timed out\n",
					     hash);
			mod_delayed_work(system_wq, &ppe->bridge_retire_work, HZ);
			goto unlock;
		}

		__clear_bit(hash, ppe->bridge_retire);
		spin_unlock_bh(&ppe_lock);
		cond_resched();
	}

unlock:
	spin_unlock_bh(&ppe_lock);
}

static void airoha_ppe_retire_bridge_slot(struct airoha_ppe *ppe, u32 hash)
{
	u32 limit = airoha_ppe_get_total_sram_num_entries(ppe);
	struct airoha_foe_entry *hwe = ppe->foe + hash * sizeof(*hwe);

	if (hash < limit && bitmap_empty(ppe->bridge_retire, limit))
		airoha_ppe_bridge_sram_enable(ppe, false);

	airoha_ppe_forget_bridge_slot(ppe, hash);
	if (ppe->pon_vlan_flows)
		__clear_bit(hash, ppe->pon_vlan_flows);

	WRITE_ONCE(hwe->ib1, 0);
	dma_wmb();
	if (hash < limit) {
		__set_bit(hash, ppe->bridge_retire);
		mod_delayed_work(system_wq, &ppe->bridge_retire_work, 0);
	}
}

static int airoha_ppe_bridge_path_event(struct notifier_block *nb,
					unsigned long event, void *ptr)
{
	struct airoha_ppe *ppe = container_of(nb, struct airoha_ppe, bridge_nb);
	const struct netevent_bridge_path *change = ptr;
	u64 addr, net_cookie;
	unsigned long hash;

	if (event != NETEVENT_BRIDGE_PATH_CHANGE)
		return NOTIFY_DONE;

	addr = ether_addr_to_u64(change->addr);
	net_cookie = dev_net(change->dev)->net_cookie;
	spin_lock_bh(&ppe_lock);
	/* Reject path lookups that started before the notification. */
	WRITE_ONCE(ppe->bridge_generation, ppe->bridge_generation + 1);
	for_each_set_bit(hash, ppe->bridge_bound,
			 airoha_ppe_get_total_num_entries(ppe)) {
		const struct airoha_bridge_slot *slot = &ppe->bridge_slots[hash];

		if (slot->net_cookie == net_cookie &&
		    (slot->source == addr || slot->dest == addr))
			airoha_ppe_retire_bridge_slot(ppe, hash);
	}
	spin_unlock_bh(&ppe_lock);

	return NOTIFY_DONE;
}

static void airoha_ppe_foe_remove_flow(struct airoha_ppe *ppe,
				       struct airoha_flow_table_entry *e)
{
	lockdep_assert_held(&ppe_lock);

	if (e->type == FLOW_TYPE_L2_SUBFLOW) {
		airoha_ppe_retire_bridge_slot(ppe, e->hash);
		return;
	}

	hlist_del_init(&e->list);
	if (e->hash != U16_MAX) {
		e->data.ib1 &= ~AIROHA_FOE_IB1_BIND_STATE;
		e->data.ib1 |= FIELD_PREP(AIROHA_FOE_IB1_BIND_STATE,
					  AIROHA_FOE_STATE_INVALID);
		airoha_ppe_foe_commit_entry(ppe, &e->data, e->hash, false);
		e->hash = 0xffff;
	}
	airoha_ppe_smac_put_locked(ppe, e->smac_id);
	e->smac_id = AIROHA_PPE_SMAC_KEEP;
}

static void airoha_ppe_foe_remove_l2_flow(struct airoha_ppe *ppe,
					  struct airoha_flow_table_entry *e)
{
	struct hlist_head *head = &e->l2_flows;
	struct hlist_node *n;

	lockdep_assert_held(&ppe_lock);

	rhashtable_remove_fast(&ppe->l2_flows, &e->l2_node,
			       airoha_l2_flow_table_params);
	hlist_for_each_entry_safe(e, n, head, l2_subflow_node)
		airoha_ppe_foe_remove_flow(ppe, e);
}

static void airoha_ppe_foe_flow_remove_entry(struct airoha_ppe *ppe,
					     struct airoha_flow_table_entry *e)
{
	spin_lock_bh(&ppe_lock);

	if (e->type == FLOW_TYPE_L2)
		airoha_ppe_foe_remove_l2_flow(ppe, e);
	else
		airoha_ppe_foe_remove_flow(ppe, e);

	spin_unlock_bh(&ppe_lock);
}

void airoha_ppe_remove_egress_flows(struct airoha_gdm_dev *dev)
{
	struct airoha_eth *eth = dev->eth;
	struct airoha_flow_table_entry *e, *tmp;
	struct rhashtable_iter iter;
	LIST_HEAD(remove_list);

	lockdep_assert_held(&flow_offload_mutex);

	/* TC replace and destroy callbacks share flow_offload_mutex with this walk.
	 * Collect matching objects before removal so rhashtable iteration continues
	 * through every entry in the current bucket.
	 */
	rhashtable_walk_enter(&eth->flow_table, &iter);
	rhashtable_walk_start(&iter);
	while ((e = rhashtable_walk_next(&iter))) {
		if (IS_ERR(e))
			continue;
		if (e->egress_dev == dev)
			list_add_tail(&e->gc_node, &remove_list);
	}
	rhashtable_walk_stop(&iter);
	rhashtable_walk_exit(&iter);

	/* Bearer changes invalidate GEM/T-CONT/LLID metadata in existing FOEs.
	 * Remove the software index at the same time; netfilter keeps forwarding
	 * and later connections can offload with the new mapping.
	 */
	list_for_each_entry_safe(e, tmp, &remove_list, gc_node) {
		list_del_init(&e->gc_node);
		airoha_ppe_foe_flow_remove_entry(eth->ppe, e);
		rhashtable_remove_fast(&eth->flow_table, &e->node,
				       airoha_flow_table_params);
		kfree(e);
	}
}

struct airoha_pon_flow_table *
airoha_ppe_replace_pon_mapping(struct airoha_gdm_dev *dev,
			       struct airoha_pon_flow_table *table, u32 tag)
{
	struct airoha_ppe *ppe = dev->eth->ppe;
	struct airoha_pon_flow_table *old;
	unsigned long hash;

	lockdep_assert_held(&flow_offload_mutex);
	spin_lock_bh(&ppe_lock);

	/* Native bridge entries are not in the TC flow table. Invalidate
	 * them before publishing the new bearer, serialized with RX bind.
	 */
	if (ppe && ppe->pon_vlan_flows) {
		for_each_set_bit(hash, ppe->pon_vlan_flows,
				 airoha_ppe_get_total_num_entries(ppe)) {
			struct airoha_foe_entry *hwe;
			u32 ib1;

			hwe = airoha_ppe_foe_get_entry_locked(ppe, hash);
			if (!hwe)
				goto timeout;

			ib1 = READ_ONCE(hwe->ib1);
			if (FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, ib1) ==
			    AIROHA_FOE_STATE_BIND) {
				WRITE_ONCE(hwe->ib1,
					   ib1 & ~AIROHA_FOE_IB1_BIND_STATE);
				dma_wmb();
				if (hash < airoha_ppe_get_total_sram_num_entries(ppe) &&
				    airoha_ppe_foe_commit_sram_entry(ppe, hash))
					goto timeout;
			}
			__clear_bit(hash, ppe->pon_vlan_flows);
			airoha_ppe_forget_bridge_slot(ppe, hash);
		}
	}

	old = rcu_replace_pointer(dev->pon_flow_table, table,
				  lockdep_is_held(&ppe_lock));
	WRITE_ONCE(dev->pon_qdma_tag, tag);
	spin_unlock_bh(&ppe_lock);
	return old;

timeout:
	spin_unlock_bh(&ppe_lock);
	return ERR_PTR(-ETIMEDOUT);
}

static int
airoha_ppe_foe_commit_subflow(struct airoha_ppe *ppe,
			      const struct airoha_foe_entry *bridge,
			      struct airoha_flow_table_entry *parent,
			      struct sk_buff *skb, u32 hash, bool rx_wlan)
{
	u32 mask = AIROHA_FOE_IB1_BIND_PACKET_TYPE | AIROHA_FOE_IB1_BIND_UDP;
	struct airoha_foe_entry *hwe_p, hwe;
	struct airoha_flow_table_entry *child = NULL;
	const struct ethhdr *eh = eth_hdr(skb);
	int type, err;

	hwe_p = airoha_ppe_foe_get_entry_locked(ppe, hash);
	if (!hwe_p)
		return -EINVAL;

	memcpy(&hwe, hwe_p, sizeof(*hwe_p));
	hwe.ib1 = (hwe.ib1 & mask) | (bridge->ib1 & ~mask);

	type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe.ib1);
	if (airoha_is_7581(ppe->eth) && type == PPE_PKT_TYPE_BRIDGE) {
		/* Preserve the hardware-learned ingress key, including source MAC. */
		hwe.l2b.data = bridge->bridge.data;
		hwe.l2b.ib2 = bridge->bridge.ib2;
		hwe.l2b.vlan1 = bridge->bridge.l2.common.vlan1;
		hwe.l2b.vlan2 = bridge->bridge.l2.common.vlan2;
		hwe.l2b.etype = bridge->bridge.l2.common.etype;
		goto commit;
	}
	if (type >= PPE_PKT_TYPE_IPV6_ROUTE_3T) {
		memcpy(&hwe.ipv6.l2, &bridge->bridge.l2,
		       sizeof(hwe.ipv6.l2));
		hwe.ipv6.ib2 = bridge->bridge.ib2;
		/* setting smac_id to 0xf instruct the hw to keep original
		 * source mac address
		 */
		hwe.ipv6.l2.src_mac_hi = FIELD_PREP(AIROHA_FOE_MAC_SMAC_ID,
						    0xf);
	} else {
		memcpy(&hwe.bridge.l2, &bridge->bridge.l2,
		       sizeof(hwe.bridge.l2));
		hwe.bridge.ib2 = bridge->bridge.ib2;
		if (type == PPE_PKT_TYPE_IPV4_HNAPT)
			memcpy(&hwe.ipv4.new_tuple, &hwe.ipv4.orig_tuple,
			       sizeof(hwe.ipv4.new_tuple));
	}

	hwe.bridge.data = bridge->bridge.data;
commit:
	if (parent) {
		child = kzalloc(sizeof(*child), GFP_ATOMIC);
		if (!child)
			return -ENOMEM;
	}

	err = airoha_ppe_foe_commit_entry(ppe, &hwe, hash, rx_wlan);
	if (err) {
		kfree(child);
		if (err == -ETIMEDOUT)
			airoha_ppe_retire_bridge_slot(ppe, hash);
		return err;
	}

	ppe->bridge_slots[hash] = (struct airoha_bridge_slot) {
		.net_cookie = dev_net(skb->dev)->net_cookie,
		.source = ether_addr_to_u64(eh->h_source),
		.dest = ether_addr_to_u64(eh->h_dest),
		.child = child,
	};
	__set_bit(hash, ppe->bridge_bound);
	if (child) {
		hlist_add_head(&child->l2_subflow_node, &parent->l2_flows);
		child->type = FLOW_TYPE_L2_SUBFLOW;
		child->hash = hash;
		child->smac_id = AIROHA_PPE_SMAC_KEEP;
	}

	return 0;
}

static bool
airoha_ppe_foe_prepare_bridge_subflow_dev(struct airoha_ppe *ppe,
					  struct net_device *dev,
					  struct airoha_flow_data *data,
					  struct airoha_foe_entry *hwe)
{
	struct airoha_gdm_dev *egress_dev;
	int err;

	err = airoha_ppe_foe_entry_prepare(ppe->eth, hwe, dev,
					   PPE_PKT_TYPE_BRIDGE, data, 0, 0,
					   &egress_dev, NULL);
	if (err)
		return false;

	return true;
}

static struct net_device *
airoha_ppe_foe_get_bridge_master_rcu(struct net_device *dev)
{
	struct net_device *master;
	struct net_device *real_dev;

	if (netif_is_bridge_master(dev))
		return dev;

	master = netdev_master_upper_dev_get_rcu(dev);
	if (master && netif_is_bridge_master(master))
		return master;

	if (!is_vlan_dev(dev))
		return NULL;

	real_dev = vlan_dev_real_dev(dev);
	if (!real_dev)
		return NULL;

	if (netif_is_bridge_master(real_dev))
		return real_dev;

	master = netdev_master_upper_dev_get_rcu(real_dev);
	if (master && netif_is_bridge_master(master))
		return master;

	return NULL;
}

static struct net_device *
airoha_ppe_foe_get_bridge_master(struct net_device *dev)
{
	struct net_device *master;

	rcu_read_lock();
	master = airoha_ppe_foe_get_bridge_master_rcu(dev);
	if (master)
		dev_hold(master);
	rcu_read_unlock();

	return master;
}

static bool
airoha_ppe_foe_prepare_bridge_subflow(struct airoha_ppe *ppe,
				      struct sk_buff *skb,
				      struct airoha_foe_entry *hwe,
				      struct airoha_flow_data *data,
				      struct net_device **pon_egress)
{
	struct net_device_path_stack stack;
	struct net_device_path_ctx ctx = {};
	struct ethhdr *eh = eth_hdr(skb);
	struct vlan_ethhdr *veh;
	struct net_device *master, *egress;
	u16 vid, proto;
	int err, i;

	if (!is_valid_ether_addr(eh->h_source) ||
	    !is_valid_ether_addr(eh->h_dest))
		return false;

	ether_addr_copy(data->eth.h_dest, eh->h_dest);
	ether_addr_copy(data->eth.h_source, eh->h_source);

	if (!skb->dev)
		return false;

	/* Resolve the FDB in the packet's VLAN. A trunk port PVID describes
	 * untagged traffic only and must not replace an skb hardware VLAN tag.
	 */
	master = airoha_ppe_foe_get_bridge_master(skb->dev);
	if (!master)
		return false;

	rcu_read_lock();
	ctx.dev = master;
	if (is_vlan_dev(skb->dev)) {
		vid = vlan_dev_vlan_id(skb->dev);
		if (vid) {
			ctx.vlan[0].id = vid;
			ctx.vlan[0].proto = vlan_dev_vlan_proto(skb->dev);
			ctx.num_vlans = 1;
		}
	} else if (skb_vlan_tag_present(skb)) {
		ctx.vlan[0].id = skb_vlan_tag_get_id(skb);
		ctx.vlan[0].proto = skb->vlan_proto;
		ctx.num_vlans = 1;
	} else if (eth_type_vlan(eh->h_proto) &&
		   (u8 *)eh + VLAN_ETH_HLEN <= skb_tail_pointer(skb)) {
		veh = (struct vlan_ethhdr *)eh;
		vid = ntohs(veh->h_vlan_TCI) & VLAN_VID_MASK;
		if (vid) {
			ctx.vlan[0].id = vid;
			ctx.vlan[0].proto = veh->h_vlan_proto;
			ctx.num_vlans = 1;
		}
	} else if (br_vlan_enabled(master) &&
		   netif_is_bridge_port(skb->dev) &&
		   !br_vlan_get_pvid_rcu(skb->dev, &vid) && vid &&
		   !br_vlan_get_proto(master, &proto)) {
		ctx.vlan[0].id = vid;
		ctx.vlan[0].proto = htons(proto);
		ctx.num_vlans = 1;
	}

	ether_addr_copy(ctx.daddr, eh->h_dest);
	err = dev_fill_forward_path(&ctx, &stack);
	if (err || stack.num_paths < 2 ||
	    stack.path[0].type != DEV_PATH_BRIDGE) {
		rcu_read_unlock();
		dev_put(master);
		return false;
	}

	/* The path context lists VLAN tags from the uppermost device down
	 * towards the physical port (innermost first). The PPE entry stores
	 * the outermost tag in vlan1/hdr[0]; the PON GEM lookup and IB1 VPM
	 * both use that outer tag.
	 */
	data->vlan.num = ctx.num_vlans;
	for (i = 0; i < ctx.num_vlans; i++) {
		data->vlan.hdr[i].id = ctx.vlan[ctx.num_vlans - 1 - i].id;
		data->vlan.hdr[i].proto = ctx.vlan[ctx.num_vlans - 1 - i].proto;
	}

	/* The path immediately below the bridge is the real egress port. It
	 * can be an AP netdev (resolved to WDMA by entry_prepare), a direct
	 * GDM netdev, or a DSA user port.
	 */
	egress = (struct net_device *)stack.path[1].dev;
	/* Follow stacked 802.1Q/802.1AD VLAN uppers and macvlan layers down
	 * to an AN7581 PON device: intermediate VLAN and macvlan netdevs are
	 * not GDM devices, so the FOE entry has to be submitted on the PON
	 * GDM itself. The PPE entry supports at most two VLAN tags (IB1
	 * VLAN_LAYER and vlan1/vlan2).
	 */
	if (ppe->pon_vlan_flows && stack.num_paths >= 3 &&
	    stack.path[stack.num_paths - 1].type == DEV_PATH_ETHERNET &&
	    eh->h_proto == htons(ETH_P_PPP_SES) && !skb_vlan_tag_present(skb) &&
	    !is_vlan_dev(skb->dev) && !br_vlan_enabled(master) &&
	    ctx.num_vlans >= 1 && ctx.num_vlans <= 2) {
		struct net_device *real =
			(struct net_device *)stack.path[stack.num_paths - 1].dev;
		struct airoha_gdm_dev *dev = real ? netdev_priv(real) : NULL;
		bool valid = true;

		for (i = 1; valid && i < stack.num_paths - 1; i++) {
			struct net_device *pdev =
				(struct net_device *)stack.path[i].dev;

			switch (stack.path[i].type) {
			case DEV_PATH_VLAN:
				if (!pdev || !is_vlan_dev(pdev) ||
				    READ_ONCE(vlan_dev_priv(pdev)->nr_egress_mappings))
					valid = false;
				break;
			case DEV_PATH_ETHERNET:
				if (!pdev || !netif_is_macvlan(pdev))
					valid = false;
				break;
			default:
				valid = false;
				break;
			}
		}
		for (i = 0; valid && i < ctx.num_vlans; i++) {
			if (ctx.vlan[i].proto != htons(ETH_P_8021Q) &&
			    ctx.vlan[i].proto != htons(ETH_P_8021AD))
				valid = false;
		}

		if (valid && dev && airoha_is_valid_gdm_dev(ppe->eth, dev) &&
		    test_bit(AIROHA_DEV_F_PON, &dev->flags)) {
			/* Resolve the GEM and commit under the same lock. */
			dev_hold(real);
			*pon_egress = real;
			rcu_read_unlock();
			dev_put(master);
			return false;
		}
	}
	if (!egress) {
		rcu_read_unlock();
		dev_put(master);
		return false;
	}
	dev_hold(egress);
	rcu_read_unlock();

	dev_put(master);
	err = airoha_ppe_foe_prepare_bridge_subflow_dev(ppe, egress, data,
							hwe);
	dev_put(egress);

	return err;
}

static bool airoha_ppe_foe_skb_is_local(const struct sk_buff *skb)
{
	struct net_device *master;
	const struct ethhdr *eh;
	bool local;

	/* NPU/WED RX may call PPE before eth_type_trans() has run. Keep
	 * unknown contexts local so a missing MAC header never enables the
	 * bridge fallback on an incompletely initialized skb.
	 */
	if (!skb->dev || !skb_mac_header_was_set(skb))
		return true;

	eh = eth_hdr(skb);
	if (ether_addr_equal_64bits(eh->h_dest, skb->dev->dev_addr))
		return true;

	rcu_read_lock();
	master = airoha_ppe_foe_get_bridge_master_rcu(skb->dev);
	local = master &&
		ether_addr_equal_64bits(eh->h_dest, master->dev_addr);
	rcu_read_unlock();

	return local;
}

static void airoha_ppe_foe_insert_entry(struct airoha_ppe *ppe,
					struct sk_buff *skb,
					u32 hash, bool rx_wlan)
{
	struct airoha_foe_entry bridge_hwe = {};
	struct airoha_flow_data bridge_data = {};
	struct net_device *pon_egress = NULL;
	struct airoha_flow_table_entry *e;
	struct airoha_foe_bridge br = {};
	struct airoha_foe_entry *hwe;
	u32 generation = READ_ONCE(ppe->bridge_generation);
	bool commit_done = false;
	bool bridge_ready = false;
	bool native_l2b;
	bool local = airoha_ppe_foe_skb_is_local(skb);
	u32 index, state;

	if (!local)
		bridge_ready = airoha_ppe_foe_prepare_bridge_subflow(ppe, skb,
							     &bridge_hwe,
							     &bridge_data,
							     &pon_egress);

	spin_lock_bh(&ppe_lock);
	if (!rcu_access_pointer(ppe->eth->npu) ||
	    ppe->bridge_stopping || airoha_ppe_bridge_slot_retiring(ppe, hash))
		goto unlock;

	hwe = airoha_ppe_foe_get_entry_locked(ppe, hash);
	if (!hwe)
		goto unlock;

	state = FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, hwe->ib1);
	if (state == AIROHA_FOE_STATE_BIND)
		goto unlock;
	airoha_ppe_forget_bridge_slot(ppe, hash);

	native_l2b = airoha_is_7581(ppe->eth) &&
		FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, hwe->ib1) ==
		PPE_PKT_TYPE_BRIDGE;
	if (native_l2b) {
		/* Native L2B does not use the software L4 hash bucket. */
		if (local)
			goto unlock;
		goto l2_lookup;
	}

	index = airoha_ppe_foe_get_entry_hash(ppe, hwe);
	hlist_for_each_entry(e, &ppe->foe_flow[index], list) {
		if (!airoha_ppe_foe_compare_entry(e, hwe))
			continue;

		if (!airoha_ppe_foe_commit_entry(ppe, &e->data, hash, rx_wlan)) {
			commit_done = true;
			e->hash = hash;
			break;
		}
	}

	if (commit_done)
		goto unlock;
	if (local)
		goto unlock;

l2_lookup:
	if (generation != ppe->bridge_generation ||
	    state != AIROHA_FOE_STATE_UNBIND)
		goto unlock;
	if (native_l2b &&
	    (hwe->l2b.dest_mac_hi != get_unaligned_be32(eth_hdr(skb)->h_dest) ||
	     hwe->l2b.dest_mac_lo != get_unaligned_be16(eth_hdr(skb)->h_dest + 4) ||
	     hwe->l2b.src_mac_hi != get_unaligned_be32(eth_hdr(skb)->h_source) ||
	     hwe->l2b.src_mac_lo != get_unaligned_be16(eth_hdr(skb)->h_source + 4)))
		goto unlock;

	airoha_ppe_foe_set_bridge_addrs(&br, eth_hdr(skb));
	e = rhashtable_lookup_fast(&ppe->l2_flows, &br,
				   airoha_l2_flow_table_params);
	if (e) {
		/* Revalidate a WLAN rule against the station's current path. */
		if (FIELD_GET(AIROHA_FOE_IB2_PSE_PORT, e->data.bridge.ib2) ==
		    FE_PSE_PORT_CDM4 &&
		    (!bridge_ready ||
		     ((e->data.bridge.ib2 ^ bridge_hwe.bridge.ib2) &
		      (AIROHA_FOE_IB2_PSE_PORT | AIROHA_FOE_IB2_NBQ)) ||
		     ((e->data.bridge.data ^ bridge_hwe.bridge.data) & AIROHA_FOE_ACTDP) ||
		     memcmp(&e->data.bridge.l2.common, &bridge_hwe.bridge.l2.common,
			    offsetof(struct airoha_foe_mac_info_common, dest_mac_hi)) ||
		     e->data.bridge.l2.common.vlan2 != bridge_hwe.bridge.l2.common.vlan2))
			goto unlock;
		airoha_ppe_foe_commit_subflow(ppe, &e->data, e, skb, hash, rx_wlan);
	} else if (bridge_ready) {
		airoha_ppe_foe_commit_subflow(ppe, &bridge_hwe, NULL, skb, hash, rx_wlan);
	} else if (pon_egress && native_l2b && !rx_wlan &&
		   airoha_ppe_foe_prepare_bridge_subflow_dev(ppe, pon_egress,
							    &bridge_data,
							    &bridge_hwe)) {
		if (!airoha_ppe_foe_commit_subflow(ppe, &bridge_hwe, NULL, skb,
						   hash, false))
			__set_bit(hash, ppe->pon_vlan_flows);
	}
unlock:
	spin_unlock_bh(&ppe_lock);
	dev_put(pon_egress);
}

static int
airoha_ppe_foe_l2_flow_commit_entry(struct airoha_ppe *ppe,
				    struct airoha_flow_table_entry *e)
{
	struct airoha_flow_table_entry *prev;

	e->type = FLOW_TYPE_L2;
	prev = rhashtable_lookup_get_insert_fast(&ppe->l2_flows, &e->l2_node,
						 airoha_l2_flow_table_params);
	if (!prev)
		return 0;

	if (IS_ERR(prev))
		return PTR_ERR(prev);

	return rhashtable_replace_fast(&ppe->l2_flows, &prev->l2_node,
				       &e->l2_node,
				       airoha_l2_flow_table_params);
}

static int airoha_ppe_foe_flow_commit_entry(struct airoha_ppe *ppe,
					    struct airoha_flow_table_entry *e)
{
	int type = FIELD_GET(AIROHA_FOE_IB1_BIND_PACKET_TYPE, e->data.ib1);
	u32 hash;

	if (type == PPE_PKT_TYPE_BRIDGE)
		return airoha_ppe_foe_l2_flow_commit_entry(ppe, e);

	hash = airoha_ppe_foe_get_entry_hash(ppe, &e->data);
	e->type = FLOW_TYPE_L4;
	e->hash = 0xffff;

	spin_lock_bh(&ppe_lock);
	hlist_add_head(&e->list, &ppe->foe_flow[hash]);
	spin_unlock_bh(&ppe_lock);

	return 0;
}

static int airoha_ppe_get_entry_idle_time(struct airoha_ppe *ppe, u32 ib1)
{
	u32 state = FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, ib1);
	u32 ts, ts_mask, now = airoha_ppe_get_timestamp(ppe);
	int idle;

	if (state == AIROHA_FOE_STATE_BIND) {
		ts = FIELD_GET(AIROHA_FOE_IB1_BIND_TIMESTAMP, ib1);
		ts_mask = AIROHA_FOE_IB1_BIND_TIMESTAMP;
	} else {
		ts = FIELD_GET(AIROHA_FOE_IB1_UNBIND_TIMESTAMP, ib1);
		now = FIELD_GET(AIROHA_FOE_IB1_UNBIND_TIMESTAMP, now);
		ts_mask = AIROHA_FOE_IB1_UNBIND_TIMESTAMP;
	}
	idle = now - ts;

	return idle < 0 ? idle + ts_mask + 1 : idle;
}

static void
airoha_ppe_foe_flow_l2_entry_update(struct airoha_ppe *ppe,
				    struct airoha_flow_table_entry *e)
{
	int min_idle = airoha_ppe_get_entry_idle_time(ppe, e->data.ib1);
	struct airoha_flow_table_entry *iter;
	struct hlist_node *n;

	lockdep_assert_held(&ppe_lock);

	hlist_for_each_entry_safe(iter, n, &e->l2_flows, l2_subflow_node) {
		struct airoha_foe_entry *hwe;
		u32 ib1, state;
		int idle;

		hwe = airoha_ppe_foe_get_entry_locked(ppe, iter->hash);
		if (!hwe)
			continue;

		ib1 = READ_ONCE(hwe->ib1);
		state = FIELD_GET(AIROHA_FOE_IB1_BIND_STATE, ib1);
		if (state != AIROHA_FOE_STATE_BIND) {
			airoha_ppe_forget_bridge_slot(ppe, iter->hash);
			continue;
		}

		idle = airoha_ppe_get_entry_idle_time(ppe, ib1);
		if (idle >= min_idle)
			continue;

		min_idle = idle;
		e->data.ib1 &= ~AIROHA_FOE_IB1_BIND_TIMESTAMP;
		e->data.ib1 |= ib1 & AIROHA_FOE_IB1_BIND_TIMESTAMP;
	}
}

static void airoha_ppe_foe_flow_entry_update(struct airoha_ppe *ppe,
					     struct airoha_flow_table_entry *e)
{
	struct airoha_foe_entry *hwe_p, hwe = {};

	spin_lock_bh(&ppe_lock);

	if (e->type == FLOW_TYPE_L2) {
		airoha_ppe_foe_flow_l2_entry_update(ppe, e);
		goto unlock;
	}

	if (e->hash == 0xffff)
		goto unlock;

	hwe_p = airoha_ppe_foe_get_entry_locked(ppe, e->hash);
	if (!hwe_p)
		goto unlock;

	memcpy(&hwe, hwe_p, sizeof(*hwe_p));
	if (!airoha_ppe_foe_compare_entry(e, &hwe)) {
		e->hash = 0xffff;
		goto unlock;
	}

	e->data.ib1 = hwe.ib1;
unlock:
	spin_unlock_bh(&ppe_lock);
}

static int airoha_ppe_entry_idle_time(struct airoha_ppe *ppe,
				      struct airoha_flow_table_entry *e)
{
	airoha_ppe_foe_flow_entry_update(ppe, e);

	return airoha_ppe_get_entry_idle_time(ppe, e->data.ib1);
}

/* nf_flow_table redirects a PPPoE flow to the ppp netdev. That device is not a
 * GDM device, but the session is really transmitted by the PON MAC, so resolve
 * the uplink GDM whose flow table maps the outer VLAN to a GEM/T-CONT. Without
 * this every upload flow of a PPPoE WAN stays on the software path.
 */
static struct net_device *
airoha_ppe_ppp_uplink_dev(struct airoha_eth *eth,
			  struct airoha_flow_data *data)
{
	int i, j;

	for (i = 0; i < ARRAY_SIZE(eth->ports); i++) {
		struct airoha_gdm_port *port = eth->ports[i];

		if (!port)
			continue;

		for (j = 0; j < ARRAY_SIZE(port->devs); j++) {
			struct airoha_gdm_dev *dev = port->devs[j];
			u32 pon_tag = 0;

			if (!dev || !test_bit(AIROHA_DEV_F_PON, &dev->flags))
				continue;

			if (airoha_ppe_pon_select_flow(dev, data, &pon_tag))
				continue;

			return netdev_from_priv(dev);
		}
	}

	return NULL;
}

static int airoha_ppe_flow_offload_replace(struct airoha_eth *eth,
					   struct flow_cls_offload *f)
{
	struct flow_rule *rule = flow_cls_offload_flow_rule(f);
	struct airoha_flow_table_entry *e;
	struct airoha_gdm_dev *egress_dev;
	struct airoha_flow_data data = {};
	struct net_device *odev = NULL;
	struct flow_action_entry *act;
	u8 dsfield = 0, l4proto = 0, smac_id = AIROHA_PPE_SMAC_KEEP;
	struct airoha_foe_entry hwe;
	int err, i, offload_type;
	u16 addr_type = 0;

	if (rhashtable_lookup(&eth->flow_table, &f->cookie,
			      airoha_flow_table_params))
		return -EEXIST;

	if (!flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_META)) {
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_RULE_META);
		return -EOPNOTSUPP;
	}

	if (flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_CONTROL)) {
		struct flow_match_control match;

		flow_rule_match_control(rule, &match);
		addr_type = match.key->addr_type;
		if (flow_rule_has_control_flags(match.mask->flags,
						f->common.extack)) {
			airoha_ppe_drop_inc(eth->ppe,
					    AIROHA_PPE_DROP_RULE_CONTROL);
			return -EOPNOTSUPP;
		}
	} else {
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_RULE_CONTROL);
		return -EOPNOTSUPP;
	}

	if (flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_BASIC)) {
		struct flow_match_basic match;

		flow_rule_match_basic(rule, &match);
		l4proto = match.key->ip_proto;
	} else {
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_RULE_BASIC);
		return -EOPNOTSUPP;
	}

	if (flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_IP)) {
		struct flow_match_ip match;

		flow_rule_match_ip(rule, &match);
		dsfield = match.key->tos;
	}

	switch (addr_type) {
	case 0:
		offload_type = PPE_PKT_TYPE_BRIDGE;
		if (flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_ETH_ADDRS)) {
			struct flow_match_eth_addrs match;

			flow_rule_match_eth_addrs(rule, &match);
			memcpy(data.eth.h_dest, match.key->dst, ETH_ALEN);
			memcpy(data.eth.h_source, match.key->src, ETH_ALEN);
		} else {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_PORTS);
			return -EOPNOTSUPP;
		}
		break;
	case FLOW_DISSECTOR_KEY_IPV4_ADDRS:
		offload_type = PPE_PKT_TYPE_IPV4_HNAPT;
		break;
	case FLOW_DISSECTOR_KEY_IPV6_ADDRS:
		offload_type = PPE_PKT_TYPE_IPV6_ROUTE_5T;
		break;
	default:
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_ADDR_TYPE);
		return -EOPNOTSUPP;
	}

	flow_action_for_each(i, act, &rule->action) {
		switch (act->id) {
		case FLOW_ACTION_MANGLE:
			if (offload_type == PPE_PKT_TYPE_BRIDGE) {
				airoha_ppe_drop_inc(eth->ppe,
						    AIROHA_PPE_DROP_ACTION);
				return -EOPNOTSUPP;
			}

			if (act->mangle.htype == FLOW_ACT_MANGLE_HDR_TYPE_ETH)
				airoha_ppe_flow_mangle_eth(act, &data.eth);
			break;
		case FLOW_ACTION_REDIRECT:
			odev = act->dev;
			break;
		case FLOW_ACTION_PRIORITY:
		case FLOW_ACTION_CSUM:
			break;
		case FLOW_ACTION_VLAN_PUSH:
			/* The PPE can only reproduce 0x8100 and 0x88a8 outer
			 * tags (IB1 VPM); 0x9100 would silently be emitted as
			 * 0x8100, so keep it on the software path.
			 */
			if (data.vlan.num == 2 ||
			    (act->vlan.proto != htons(ETH_P_8021Q) &&
			     act->vlan.proto != htons(ETH_P_8021AD))) {
				airoha_ppe_drop_inc(eth->ppe,
						    AIROHA_PPE_DROP_VLAN_ACTION);
				return -EOPNOTSUPP;
			}

			data.vlan.hdr[data.vlan.num].id = act->vlan.vid;
			data.vlan.hdr[data.vlan.num].proto = act->vlan.proto;
			data.vlan.num++;
			break;
		case FLOW_ACTION_VLAN_POP:
			break;
		case FLOW_ACTION_PPPOE_PUSH:
			if (data.pppoe.num == 1) {
				airoha_ppe_drop_inc(eth->ppe,
						    AIROHA_PPE_DROP_PPPOE_ACTION);
				return -EOPNOTSUPP;
			}

			data.pppoe.sid = act->pppoe.sid;
			data.pppoe.num++;
			break;
		default:
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_ACTION);
			return -EOPNOTSUPP;
		}
	}

	if (!is_valid_ether_addr(data.eth.h_source) ||
	    !is_valid_ether_addr(data.eth.h_dest)) {
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_INVALID_MAC);
		return -EINVAL;
	}

	if (odev && odev->type == ARPHRD_PPP) {
		struct net_device *uplink;

		if (!data.pppoe.num) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_PPPOE_ACTION);
			NL_SET_ERR_MSG_MOD(f->common.extack,
					   "PPPoE egress without a session id");
			return -EOPNOTSUPP;
		}

		uplink = airoha_ppe_ppp_uplink_dev(eth, &data);
		if (!uplink) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_PPP_UPLINK);
			NL_SET_ERR_MSG_MOD(f->common.extack,
					   "PPPoE session has no PON VLAN/P-bit to GEM mapping");
			return -EOPNOTSUPP;
		}

		odev = uplink;
	}

	err = airoha_ppe_foe_entry_prepare(eth, &hwe, odev, offload_type,
					   &data, l4proto, dsfield,
					   &egress_dev, &smac_id);
	if (err) {
		if (err == -EOPNOTSUPP && egress_dev &&
		    test_bit(AIROHA_DEV_F_PON, &egress_dev->flags)) {
			airoha_ppe_drop_inc(eth->ppe,
					    AIROHA_PPE_DROP_PON_MAPPING);
			NL_SET_ERR_MSG_MOD(f->common.extack,
					   "PON egress has no unambiguous VLAN/P-bit to GEM mapping");
		} else if (err == -EINVAL && odev &&
			   airoha_ppe_netdev_is_wlan(odev)) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_WDMA);
			NL_SET_ERR_MSG_MOD(f->common.extack,
					   "WLAN egress requires an MTK WDMA forward path (WED/WNPU)");
		}
		return err;
	}

	if (flow_rule_match_key(rule, FLOW_DISSECTOR_KEY_PORTS)) {
		struct flow_match_ports ports;

		if (offload_type == PPE_PKT_TYPE_BRIDGE) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_PORTS);
			err = -EOPNOTSUPP;
			goto put_smac;
		}

		flow_rule_match_ports(rule, &ports);
		data.src_port = ports.key->src;
		data.dst_port = ports.key->dst;
	} else if (offload_type != PPE_PKT_TYPE_BRIDGE) {
		airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_PORTS);
		err = -EOPNOTSUPP;
		goto put_smac;
	}

	if (addr_type == FLOW_DISSECTOR_KEY_IPV4_ADDRS) {
		struct flow_match_ipv4_addrs addrs;

		flow_rule_match_ipv4_addrs(rule, &addrs);
		data.v4.src_addr = addrs.key->src;
		data.v4.dst_addr = addrs.key->dst;
		airoha_ppe_foe_entry_set_ipv4_tuple(&hwe, &data, false);
	}

	if (addr_type == FLOW_DISSECTOR_KEY_IPV6_ADDRS) {
		struct flow_match_ipv6_addrs addrs;

		flow_rule_match_ipv6_addrs(rule, &addrs);

		data.v6.src_addr = addrs.key->src;
		data.v6.dst_addr = addrs.key->dst;
		airoha_ppe_foe_entry_set_ipv6_tuple(&hwe, &data);
	}

	flow_action_for_each(i, act, &rule->action) {
		if (act->id != FLOW_ACTION_MANGLE)
			continue;

		if (offload_type == PPE_PKT_TYPE_BRIDGE) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_ACTION);
			err = -EOPNOTSUPP;
			goto put_smac;
		}

		switch (act->mangle.htype) {
		case FLOW_ACT_MANGLE_HDR_TYPE_TCP:
		case FLOW_ACT_MANGLE_HDR_TYPE_UDP:
			err = airoha_ppe_flow_mangle_ports(act, &data);
			break;
		case FLOW_ACT_MANGLE_HDR_TYPE_IP4:
			err = airoha_ppe_flow_mangle_ipv4(act, &data);
			break;
		case FLOW_ACT_MANGLE_HDR_TYPE_ETH:
			/* handled earlier */
			break;
		default:
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_ACTION);
			err = -EOPNOTSUPP;
			goto put_smac;
		}

		if (err) {
			airoha_ppe_drop_inc(eth->ppe, AIROHA_PPE_DROP_ACTION);
			goto put_smac;
		}
	}

	if (addr_type == FLOW_DISSECTOR_KEY_IPV4_ADDRS) {
		err = airoha_ppe_foe_entry_set_ipv4_tuple(&hwe, &data, true);
		if (err)
			goto put_smac;
	}

	e = kzalloc(sizeof(*e), GFP_KERNEL);
	if (!e) {
		err = -ENOMEM;
		goto put_smac;
	}

	INIT_LIST_HEAD(&e->gc_node);
	e->cookie = f->cookie;
	e->egress_dev = egress_dev;
	e->smac_id = smac_id;
	memcpy(&e->data, &hwe, sizeof(e->data));

	err = airoha_ppe_foe_flow_commit_entry(eth->ppe, e);
	if (err)
		goto free_entry;

	err = rhashtable_insert_fast(&eth->flow_table, &e->node,
				     airoha_flow_table_params);
	if (err < 0)
		goto remove_foe_entry;

	return 0;

remove_foe_entry:
	airoha_ppe_foe_flow_remove_entry(eth->ppe, e);
free_entry:
	smac_id = e->smac_id;
	kfree(e);
put_smac:
	airoha_ppe_smac_put(eth->ppe, smac_id);

	return err;
}

static int airoha_ppe_flow_offload_destroy(struct airoha_eth *eth,
					   struct flow_cls_offload *f)
{
	struct airoha_flow_table_entry *e;

	e = rhashtable_lookup(&eth->flow_table, &f->cookie,
			      airoha_flow_table_params);
	if (!e)
		return -ENOENT;

	airoha_ppe_foe_flow_remove_entry(eth->ppe, e);
	rhashtable_remove_fast(&eth->flow_table, &e->node,
			       airoha_flow_table_params);
	kfree(e);

	return 0;
}

void airoha_ppe_foe_entry_get_stats(struct airoha_ppe *ppe, u32 hash,
				    struct airoha_foe_stats64 *stats)
{
	struct airoha_eth *eth = ppe->eth;
	int ppe_num_stats_entries;
	struct airoha_npu *npu;
	u32 index;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries < 0)
		return;

	if (airoha_ppe_foe_get_flow_stats_index(ppe, hash, &index))
		return;

	if (index >= ppe_num_stats_entries)
		return;

	rcu_read_lock();

	npu = rcu_dereference(eth->npu);
	if (npu && npu->stats) {
		u64 packets = ppe->foe_stats[index].packets;
		u64 bytes = ppe->foe_stats[index].bytes;
		struct airoha_foe_stats npu_stats;

		memcpy_fromio(&npu_stats, &npu->stats[index],
			      sizeof(*npu->stats));
		stats->packets = packets << 32 | npu_stats.packets;
		stats->bytes = bytes << 32 | npu_stats.bytes;
	}

	rcu_read_unlock();
}

static int airoha_ppe_flow_offload_stats(struct airoha_eth *eth,
					 struct flow_cls_offload *f)
{
	struct airoha_flow_table_entry *e;
	u32 idle;

	e = rhashtable_lookup(&eth->flow_table, &f->cookie,
			      airoha_flow_table_params);
	if (!e)
		return -ENOENT;

	idle = airoha_ppe_entry_idle_time(eth->ppe, e);
	f->stats.lastused = jiffies - idle * HZ;

	if (e->hash != 0xffff) {
		struct airoha_foe_stats64 stats = {};

		airoha_ppe_foe_entry_get_stats(eth->ppe, e->hash, &stats);
		f->stats.pkts += (stats.packets - e->stats.packets);
		f->stats.bytes += (stats.bytes - e->stats.bytes);
		e->stats = stats;
	}

	return 0;
}

static int airoha_ppe_flow_offload_cmd(struct airoha_eth *eth,
				       struct flow_cls_offload *f)
{
	switch (f->command) {
	case FLOW_CLS_REPLACE:
		return airoha_ppe_flow_offload_replace(eth, f);
	case FLOW_CLS_DESTROY:
		return airoha_ppe_flow_offload_destroy(eth, f);
	case FLOW_CLS_STATS:
		return airoha_ppe_flow_offload_stats(eth, f);
	default:
		break;
	}

	return -EOPNOTSUPP;
}

static int airoha_ppe_flush_sram_entries(struct airoha_ppe *ppe)
{
	u32 sram_num_entries = airoha_ppe_get_total_sram_num_entries(ppe);
	struct airoha_foe_entry *hwe = ppe->foe;
	int i;

	for (i = 0; i < sram_num_entries; i++) {
		int err;

		memset(&hwe[i], 0, sizeof(*hwe));
		err = airoha_ppe_foe_commit_sram_entry(ppe, i);
		if (err)
			return err;
	}

	return 0;
}

static struct airoha_npu *airoha_ppe_npu_get(struct airoha_eth *eth)
{
	struct airoha_npu *npu = airoha_npu_get(eth->dev);

	if (IS_ERR(npu)) {
		request_module("airoha-npu");
		npu = airoha_npu_get(eth->dev);
	}

	return npu;
}

static int airoha_ppe_wait_for_npu_init(struct airoha_eth *eth)
{
	int err;
	u32 val;

	/* PPE_FLOW_CFG default register value is 0. Since we reset FE
	 * during the device probe we can just check the configured value
	 * is not 0 here.
	 */
	err = read_poll_timeout(airoha_fe_rr, val, val, USEC_PER_MSEC,
				100 * USEC_PER_MSEC, false, eth,
				REG_PPE_PPE_FLOW_CFG(0));
	if (err)
		return err;

	if (airoha_ppe_is_enabled(eth, 1))
		err = read_poll_timeout(airoha_fe_rr, val, val, USEC_PER_MSEC,
					100 * USEC_PER_MSEC, false, eth,
					REG_PPE_PPE_FLOW_CFG(1));

	return err;
}

static int airoha_ppe_offload_setup(struct airoha_eth *eth)
{
	struct airoha_npu *npu = airoha_ppe_npu_get(eth);
	struct airoha_ppe *ppe = eth->ppe;
	int err, ppe_num_stats_entries;

	if (IS_ERR(npu))
		return PTR_ERR(npu);

	err = npu->ops.ppe_init(npu);
	if (err)
		goto error_npu_put;

	/* Wait for NPU PPE configuration to complete */
	err = airoha_ppe_wait_for_npu_init(eth);
	if (err)
		goto error_npu_put;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries > 0) {
		err = npu->ops.ppe_init_stats(npu, ppe->foe_stats_dma,
					      ppe_num_stats_entries);
		if (err && err != -EOPNOTSUPP) {
			dev_warn(eth->dev,
				 "PPE flow stats unavailable: %d\n", err);
			err = 0;
		}
	}

	airoha_ppe_hw_init(ppe);
	if (npu->stats)
		airoha_ppe_foe_flow_stats_reset(ppe, npu);

	rcu_assign_pointer(eth->npu, npu);
	synchronize_rcu();

	return 0;

error_npu_put:
	airoha_npu_put(npu);

	return err;
}

int airoha_ppe_setup_tc_block_cb(struct airoha_ppe_dev *dev, void *type_data)
{
	struct airoha_ppe *ppe = dev->priv;
	struct airoha_eth *eth = ppe->eth;
	int err = 0;

	/* Netfilter flowtable can try to offload flower rules while not all
	 * the net_devices are registered or initialized. Delay offloading
	 * until all net_devices are registered in the system.
	 */
	if (!test_bit(DEV_STATE_REGISTERED, &eth->state))
		return -EBUSY;

	mutex_lock(&flow_offload_mutex);

	if (!eth->npu)
		err = airoha_ppe_offload_setup(eth);
	if (!err)
		err = airoha_ppe_flow_offload_cmd(eth, type_data);

	mutex_unlock(&flow_offload_mutex);

	return err;
}

void airoha_ppe_check_skb(struct airoha_ppe_dev *dev, struct sk_buff *skb,
			  u16 hash, bool rx_wlan)
{
	struct airoha_ppe *ppe = dev->priv;
	u32 ppe_hash_mask = airoha_ppe_get_total_num_entries(ppe) - 1;
	u16 now, diff;

	if (hash > ppe_hash_mask)
		return;

	now = (u16)jiffies;
	diff = now - ppe->foe_check_time[hash];
	if (diff < HZ / 10)
		return;

	ppe->foe_check_time[hash] = now;
	airoha_ppe_foe_insert_entry(ppe, skb, hash, rx_wlan);
}

void airoha_ppe_init_upd_mem(struct airoha_gdm_dev *dev, const u8 *addr)
{
	struct airoha_gdm_port *port = dev->port;
	struct airoha_eth *eth = dev->eth;
	struct airoha_ppe *ppe = eth->ppe;

	if (!ppe || port->id >= AIROHA_PPE_SMAC_DYN_BASE)
		return;

	spin_lock_bh(&ppe_lock);
	ether_addr_copy(ppe->smac[port->id].addr, addr);
	ppe->smac[port->id].valid = true;
	airoha_ppe_write_upd_mem(eth, port->id, addr);
	spin_unlock_bh(&ppe_lock);
}

struct airoha_ppe_dev *airoha_ppe_get_dev(struct device *dev)
{
	struct platform_device *pdev;
	struct device_node *np;
	struct airoha_eth *eth;

	np = of_parse_phandle(dev->of_node, "airoha,eth", 0);
	if (!np)
		return ERR_PTR(-ENODEV);

	pdev = of_find_device_by_node(np);
	if (!pdev) {
		dev_err(dev, "cannot find device node %s\n", np->name);
		of_node_put(np);
		return ERR_PTR(-ENODEV);
	}
	of_node_put(np);

	if (!try_module_get(THIS_MODULE)) {
		dev_err(dev, "failed to get the device driver module\n");
		goto error_pdev_put;
	}

	eth = platform_get_drvdata(pdev);
	if (!eth)
		goto error_module_put;

	if (!device_link_add(dev, &pdev->dev, DL_FLAG_AUTOREMOVE_SUPPLIER)) {
		dev_err(&pdev->dev,
			"failed to create device link to consumer %s\n",
			dev_name(dev));
		goto error_module_put;
	}

	return &eth->ppe->dev;

error_module_put:
	module_put(THIS_MODULE);
error_pdev_put:
	platform_device_put(pdev);

	return ERR_PTR(-ENODEV);
}
EXPORT_SYMBOL_GPL(airoha_ppe_get_dev);

void airoha_ppe_put_dev(struct airoha_ppe_dev *dev)
{
	struct airoha_ppe *ppe = dev->priv;
	struct airoha_eth *eth = ppe->eth;

	module_put(THIS_MODULE);
	put_device(eth->dev);
}
EXPORT_SYMBOL_GPL(airoha_ppe_put_dev);

static void airoha_ppe_free_bridge_slots(void *slots)
{
	kvfree(slots);
}

int airoha_ppe_init(struct airoha_eth *eth)
{
	int foe_size, err, ppe_num_stats_entries;
	u32 ppe_num_entries;
	struct airoha_ppe *ppe;

	ppe = devm_kzalloc(eth->dev, sizeof(*ppe), GFP_KERNEL);
	if (!ppe)
		return -ENOMEM;

	ppe->dev.ops.setup_tc_block_cb = airoha_ppe_setup_tc_block_cb;
	ppe->dev.ops.check_skb = airoha_ppe_check_skb;
	ppe->dev.priv = ppe;
	ppe->eth = eth;
	eth->ppe = ppe;

	ppe_num_entries = airoha_ppe_get_total_num_entries(ppe);
	ppe->bridge_slots = kvcalloc(ppe_num_entries,
				     sizeof(*ppe->bridge_slots), GFP_KERNEL);
	if (!ppe->bridge_slots)
		return -ENOMEM;
	err = devm_add_action_or_reset(eth->dev, airoha_ppe_free_bridge_slots,
				       ppe->bridge_slots);
	if (err)
		return err;

	ppe->bridge_bound = devm_bitmap_zalloc(eth->dev, ppe_num_entries,
					      GFP_KERNEL);
	ppe->bridge_retire = devm_bitmap_zalloc(eth->dev,
					       airoha_ppe_get_total_sram_num_entries(ppe),
					       GFP_KERNEL);
	if (!ppe->bridge_bound || !ppe->bridge_retire)
		return -ENOMEM;

	INIT_DELAYED_WORK(&ppe->bridge_retire_work, airoha_ppe_retire_bridge_sram);
	ppe->bridge_nb.notifier_call = airoha_ppe_bridge_path_event;
	if (airoha_is_7581(eth))
		ppe->pon_vlan_flows = devm_bitmap_zalloc(eth->dev, ppe_num_entries,
							 GFP_KERNEL);
	foe_size = ppe_num_entries * sizeof(struct airoha_foe_entry);
	ppe->foe = dmam_alloc_coherent(eth->dev, foe_size, &ppe->foe_dma,
				       GFP_KERNEL);
	if (!ppe->foe)
		return -ENOMEM;

	ppe->foe_flow = devm_kzalloc(eth->dev,
				     ppe_num_entries * sizeof(*ppe->foe_flow),
				     GFP_KERNEL);
	if (!ppe->foe_flow)
		return -ENOMEM;

	ppe_num_stats_entries = airoha_ppe_get_total_num_stats_entries(ppe);
	if (ppe_num_stats_entries > 0) {
		foe_size = ppe_num_stats_entries * sizeof(*ppe->foe_stats);
		ppe->foe_stats = dmam_alloc_coherent(eth->dev, foe_size,
						     &ppe->foe_stats_dma,
						     GFP_KERNEL);
		if (!ppe->foe_stats)
			return -ENOMEM;
	}

	ppe->foe_check_time = devm_kzalloc(eth->dev,
					   ppe_num_entries * sizeof(*ppe->foe_check_time),
					   GFP_KERNEL);
	if (!ppe->foe_check_time)
		return -ENOMEM;

	err = airoha_ppe_flush_sram_entries(ppe);
	if (err)
		return err;

	err = rhashtable_init(&eth->flow_table, &airoha_flow_table_params);
	if (err)
		return err;

	err = rhashtable_init(&ppe->l2_flows, &airoha_l2_flow_table_params);
	if (err)
		goto error_flow_table_destroy;

	err = airoha_ppe_debugfs_init(ppe);
	if (err)
		goto error_l2_flow_table_destroy;

	err = register_netevent_notifier(&ppe->bridge_nb);
	if (err) {
		debugfs_remove(ppe->debugfs_dir);
		goto error_l2_flow_table_destroy;
	}

	return 0;

error_l2_flow_table_destroy:
	rhashtable_destroy(&ppe->l2_flows);
error_flow_table_destroy:
	rhashtable_destroy(&eth->flow_table);

	return err;
}

void airoha_ppe_deinit(struct airoha_eth *eth)
{
	struct airoha_ppe *ppe = eth->ppe;
	struct airoha_npu *npu;
	unsigned long hash;

	unregister_netevent_notifier(&ppe->bridge_nb);
	spin_lock_bh(&ppe_lock);
	ppe->bridge_stopping = true;
	for_each_set_bit(hash, ppe->bridge_bound,
			 airoha_ppe_get_total_num_entries(ppe))
		airoha_ppe_forget_bridge_slot(ppe, hash);
	spin_unlock_bh(&ppe_lock);
	cancel_delayed_work_sync(&ppe->bridge_retire_work);

	mutex_lock(&flow_offload_mutex);

	npu = rcu_replace_pointer(eth->npu, NULL,
				  lockdep_is_held(&flow_offload_mutex));
	if (npu) {
		synchronize_rcu();
		npu->ops.ppe_deinit(npu);
		airoha_npu_put(npu);
	}

	mutex_unlock(&flow_offload_mutex);

	rhashtable_destroy(&eth->ppe->l2_flows);
	rhashtable_destroy(&eth->flow_table);
	debugfs_remove(eth->ppe->debugfs_dir);
}
