import 'dotenv/config';
import {BedrockRuntimeClient, ConverseCommand} from '@aws-sdk/client-bedrock-runtime';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import type {
  AutomationRunLog,
  BedrockRuntimeStatus,
  CarrierName,
  EcommerceOrder,
  OpenClawSkill,
  OrderStatus,
  PurchaseOrder,
  RagChainConfig,
  RagChainRun,
  RagSourceType,
  Region,
  SalesChannel,
  SkuItem,
  SupervisorConfig,
  SupervisorDecision,
  SupplyChainState,
} from './src/types/supply.ts';
import {
  buildDefaultRagConfig,
  buildDefaultSopDocuments,
  classifyAnalyticsIntent,
  computeAnalytics,
  executeDeterministicParallelShards,
  executeParallelBedrockAnalytics,
  rebuildRagIndex,
  retrieveTopChunksParallel,
  synthesizeRagResponse,
} from './server/ragEngine.ts';

const ALLOWED_BEDROCK_MODELS = new Set<string>([
  'us.anthropic.claude-3-7-sonnet-20250219-v1:0',
  'us.anthropic.claude-3-5-haiku-20241022-v1:0',
  'amazon.nova-pro-v1:0',
  'amazon.nova-lite-v1:0',
  'us.meta.llama3-3-70b-instruct-v1:0',
]);
if (process.env.BEDROCK_MODEL_ID) {
  ALLOWED_BEDROCK_MODELS.add(process.env.BEDROCK_MODEL_ID);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

function buildInitialState(): SupplyChainState {
  return {
    warehouses: [
      {
        id: 'wh-ewr',
        code: 'US-EWR',
        name: 'Newark East Fulfillment',
        region: 'North America East',
        capacityPct: 74,
        cutoffTime: '17:30 EST',
      },
      {
        id: 'wh-rno',
        code: 'US-RNO',
        name: 'Reno West Hub',
        region: 'North America West',
        capacityPct: 61,
        cutoffTime: '16:30 PST',
      },
      {
        id: 'wh-rtm',
        code: 'EU-RTM',
        name: 'Rotterdam EU Depot',
        region: 'Europe Central',
        capacityPct: 58,
        cutoffTime: '18:00 CET',
      },
    ],
    suppliers: [
      {
        id: 'sup-kanso',
        name: 'Kanso Precision Mfg.',
        location: 'Osaka, JP',
        contactEmail: 'edi@kansoprecision.jp',
        ediEndpoint: 'https://edi.kansoprecision.jp/v2/orders',
        avgLeadTimeDays: 9,
        onTimeRate: 97.8,
        moqUnits: 40,
        paymentTerms: 'Net 30',
      },
      {
        id: 'sup-nordic',
        name: 'Nordic Anodized Works',
        location: 'Aarhus, DK',
        contactEmail: 'supply@nordicanodized.dk',
        ediEndpoint: 'https://b2b.nordicanodized.dk/openclaw-hook',
        avgLeadTimeDays: 6,
        onTimeRate: 95.4,
        moqUnits: 25,
        paymentTerms: 'Net 45',
      },
      {
        id: 'sup-alpine',
        name: 'Alpine Textile Guild',
        location: 'Porto, PT',
        contactEmail: 'orders@alpinetextile.pt',
        ediEndpoint: 'https://portal.alpinetextile.pt/api/po',
        avgLeadTimeDays: 11,
        onTimeRate: 94.1,
        moqUnits: 30,
        paymentTerms: 'Net 30',
      },
      {
        id: 'sup-breville',
        name: 'Meridian Burr Systems',
        location: 'Milan, IT',
        contactEmail: 'fulfillment@meridianburr.it',
        ediEndpoint: 'https://edi.meridianburr.it/inbound',
        avgLeadTimeDays: 8,
        onTimeRate: 98.2,
        moqUnits: 20,
        paymentTerms: 'Net 30',
      },
    ],
    skus: [
      {
        id: 'sku-kettle',
        sku: 'CLW-KTL-01',
        name: 'Obsidian Gooseneck Pour-Over Kettle',
        category: 'Coffee Equipment',
        imageUrl: '/src/assets/images/sku_ceramic_kettle_1796530627252.jpg',
        unitCost: 62,
        retailPrice: 165,
        stockByWarehouse: {'wh-ewr': 118, 'wh-rno': 74, 'wh-rtm': 46},
        reserved: 12,
        reorderPoint: 80,
        reorderQty: 120,
        supplierId: 'sup-kanso',
        leadTimeDays: 9,
        autoReorder: true,
      },
      {
        id: 'sku-lamp',
        sku: 'CLW-LMP-04',
        name: 'Anodized Architectural Desk Lamp',
        category: 'Workspace Lighting',
        imageUrl: '/src/assets/images/sku_desk_lamp_1796530627791.jpg',
        unitCost: 84,
        retailPrice: 220,
        stockByWarehouse: {'wh-ewr': 18, 'wh-rno': 14, 'wh-rtm': 9},
        reserved: 6,
        reorderPoint: 50,
        reorderQty: 80,
        supplierId: 'sup-nordic',
        leadTimeDays: 6,
        autoReorder: true,
      },
      {
        id: 'sku-pack',
        sku: 'CLW-BAG-09',
        name: 'Merino Weatherproof Travel Pack 28L',
        category: 'Travel Gear',
        imageUrl: '/src/assets/images/sku_travel_pack_1796530629514.jpg',
        unitCost: 96,
        retailPrice: 260,
        stockByWarehouse: {'wh-ewr': 64, 'wh-rno': 52, 'wh-rtm': 31},
        reserved: 8,
        reorderPoint: 60,
        reorderQty: 90,
        supplierId: 'sup-alpine',
        leadTimeDays: 11,
        autoReorder: true,
      },
      {
        id: 'sku-grinder',
        sku: 'CLW-GRD-02',
        name: 'Single-Dose Precision Burr Grinder',
        category: 'Coffee Equipment',
        imageUrl: '/src/assets/images/sku_espresso_grinder_1796530629310.jpg',
        unitCost: 145,
        retailPrice: 380,
        stockByWarehouse: {'wh-ewr': 12, 'wh-rno': 9, 'wh-rtm': 7},
        reserved: 4,
        reorderPoint: 35,
        reorderQty: 50,
        supplierId: 'sup-breville',
        leadTimeDays: 8,
        autoReorder: true,
      },
      {
        id: 'sku-scale',
        sku: 'CLW-SCL-07',
        name: 'Micro-Gram Brew Scale Matte Black',
        category: 'Coffee Equipment',
        unitCost: 34,
        retailPrice: 95,
        stockByWarehouse: {'wh-ewr': 195, 'wh-rno': 140, 'wh-rtm': 88},
        reserved: 15,
        reorderPoint: 100,
        reorderQty: 150,
        supplierId: 'sup-kanso',
        leadTimeDays: 9,
        autoReorder: true,
      },
      {
        id: 'sku-sleeve',
        sku: 'CLW-SLV-12',
        name: 'Ballistic Nylon 16" Laptop Sleeve',
        category: 'Travel Gear',
        unitCost: 22,
        retailPrice: 68,
        stockByWarehouse: {'wh-ewr': 29, 'wh-rno': 11, 'wh-rtm': 16},
        reserved: 3,
        reorderPoint: 65,
        reorderQty: 100,
        supplierId: 'sup-alpine',
        leadTimeDays: 11,
        autoReorder: false,
      },
    ],
    orders: [
      {
        id: 'ORD-90421',
        channel: 'Shopify',
        customerName: 'Hannah Brooks',
        destinationRegion: 'North America East',
        destinationCity: 'Boston, MA',
        items: [
          {
            skuId: 'sku-kettle',
            sku: 'CLW-KTL-01',
            name: 'Obsidian Gooseneck Pour-Over Kettle',
            qty: 2,
            unitPrice: 165,
          },
          {
            skuId: 'sku-scale',
            sku: 'CLW-SCL-07',
            name: 'Micro-Gram Brew Scale Matte Black',
            qty: 1,
            unitPrice: 95,
          },
        ],
        totalAmount: 425,
        assignedWarehouseId: 'wh-ewr',
        carrier: 'UPS Ground',
        trackingNumber: '1Z999AA10123456784',
        shippingCost: 11.4,
        status: 'In Transit',
        automatedBySkill: 'smart-warehouse-router',
        createdAt: hoursAgo(2),
      },
      {
        id: 'ORD-90420',
        channel: 'Amazon',
        customerName: 'Marcus Vance',
        destinationRegion: 'North America West',
        destinationCity: 'Seattle, WA',
        items: [
          {
            skuId: 'sku-pack',
            sku: 'CLW-BAG-09',
            name: 'Merino Weatherproof Travel Pack 28L',
            qty: 1,
            unitPrice: 260,
          },
        ],
        totalAmount: 260,
        assignedWarehouseId: 'wh-rno',
        carrier: 'FedEx Priority',
        trackingNumber: '774920194812',
        shippingCost: 14.2,
        status: 'Dispatched',
        automatedBySkill: 'carrier-rate-shopper',
        createdAt: hoursAgo(4),
      },
      {
        id: 'ORD-90419',
        channel: 'WooCommerce',
        customerName: 'Lukas Weber',
        destinationRegion: 'Europe Central',
        destinationCity: 'Munich, DE',
        items: [
          {
            skuId: 'sku-lamp',
            sku: 'CLW-LMP-04',
            name: 'Anodized Architectural Desk Lamp',
            qty: 2,
            unitPrice: 220,
          },
        ],
        totalAmount: 440,
        assignedWarehouseId: 'wh-rtm',
        carrier: 'DHL Express',
        trackingNumber: 'JD01460000841299',
        shippingCost: 18.9,
        status: 'Delivered',
        automatedBySkill: 'smart-warehouse-router',
        createdAt: hoursAgo(18),
      },
      {
        id: 'ORD-90418',
        channel: 'TikTok Shop',
        customerName: 'Chloe Alvarez',
        destinationRegion: 'North America East',
        destinationCity: 'Austin, TX',
        items: [
          {
            skuId: 'sku-grinder',
            sku: 'CLW-GRD-02',
            name: 'Single-Dose Precision Burr Grinder',
            qty: 1,
            unitPrice: 380,
          },
        ],
        totalAmount: 380,
        assignedWarehouseId: 'wh-ewr',
        carrier: 'UPS Ground',
        trackingNumber: '1Z999AA10199201441',
        shippingCost: 13.5,
        status: 'Exception',
        automatedBySkill: 'exception-delay-escalator',
        createdAt: hoursAgo(27),
      },
      {
        id: 'ORD-90417',
        channel: 'Shopify',
        customerName: 'Devon Park',
        destinationRegion: 'North America West',
        destinationCity: 'San Francisco, CA',
        items: [
          {
            skuId: 'sku-sleeve',
            sku: 'CLW-SLV-12',
            name: 'Ballistic Nylon 16" Laptop Sleeve',
            qty: 3,
            unitPrice: 68,
          },
        ],
        totalAmount: 204,
        assignedWarehouseId: null,
        carrier: null,
        trackingNumber: null,
        shippingCost: 0,
        status: 'Queued',
        automatedBySkill: null,
        createdAt: hoursAgo(0.4),
      },
    ],
    purchaseOrders: [
      {
        id: 'PO-2026-412',
        supplierId: 'sup-nordic',
        supplierName: 'Nordic Anodized Works',
        warehouseId: 'wh-ewr',
        items: [
          {
            skuId: 'sku-lamp',
            sku: 'CLW-LMP-04',
            name: 'Anodized Architectural Desk Lamp',
            qty: 80,
            unitCost: 84,
          },
        ],
        totalCost: 6720,
        status: 'Pending Approval',
        triggerSource: 'OpenClaw Auto-Reorder',
        expectedArrival: daysFromNow(6),
        createdAt: hoursAgo(3),
      },
      {
        id: 'PO-2026-411',
        supplierId: 'sup-breville',
        supplierName: 'Meridian Burr Systems',
        warehouseId: 'wh-ewr',
        items: [
          {
            skuId: 'sku-grinder',
            sku: 'CLW-GRD-02',
            name: 'Single-Dose Precision Burr Grinder',
            qty: 50,
            unitCost: 145,
          },
        ],
        totalCost: 7250,
        status: 'In Transit',
        triggerSource: 'OpenClaw Auto-Reorder',
        expectedArrival: daysFromNow(3),
        createdAt: hoursAgo(46),
      },
      {
        id: 'PO-2026-409',
        supplierId: 'sup-kanso',
        supplierName: 'Kanso Precision Mfg.',
        warehouseId: 'wh-rno',
        items: [
          {
            skuId: 'sku-kettle',
            sku: 'CLW-KTL-01',
            name: 'Obsidian Gooseneck Pour-Over Kettle',
            qty: 120,
            unitCost: 62,
          },
        ],
        totalCost: 7440,
        status: 'Received',
        triggerSource: 'Manual',
        expectedArrival: daysFromNow(-1),
        createdAt: daysFromNow(-9),
      },
    ],
    skills: [
      {
        id: 'skill-router',
        slug: 'smart-warehouse-router',
        name: 'Smart Warehouse Router',
        triggerType: 'Webhook · Order Created',
        description:
          'Routes incoming e-commerce orders to the lowest-latency regional warehouse with verified on-hand stock, falling back to cross-region split if needed.',
        enabled: true,
        autoApproveLimitUsd: null,
        thresholdValue: null,
        lastRunAt: hoursAgo(2),
        runCount: 148,
        skillManifest: `---
name: smart-warehouse-router
trigger: webhook.ecommerce.order_created
channels: [shopify, amazon, woocommerce, tiktok_shop]
---
# Smart Warehouse Router

1. Inspect destination region and line-item SKU quantities.
2. Prefer regional primary warehouse (US-EWR, US-RNO, EU-RTM).
3. If regional stock < requested qty, fail over to highest-stock facility.
4. Reserve inventory and emit \`order.allocated\` event.`,
      },
      {
        id: 'skill-carrier',
        slug: 'carrier-rate-shopper',
        name: 'Carrier Rate Shopper',
        triggerType: 'Event Hook · Order Allocated',
        description:
          'Queries live UPS, FedEx, DHL, and USPS parcel tiers to pick the lowest-cost carrier that meets the regional SLA cutoff.',
        enabled: true,
        autoApproveLimitUsd: null,
        thresholdValue: 25,
        lastRunAt: hoursAgo(4),
        runCount: 142,
        skillManifest: `---
name: carrier-rate-shopper
trigger: event.order.allocated
max_label_cost_usd: 25
---
# Carrier Rate Shopper

1. Compare parcel rate cards across UPS Ground, FedEx Priority, DHL Express, and USPS Priority.
2. Enforce cutoff windows (EWR 17:30 EST, RNO 16:30 PST, RTM 18:00 CET).
3. Purchase shipping label, attach tracking number, and push fulfillment update back to storefront.`,
      },
      {
        id: 'skill-reorder',
        slug: 'auto-reorder-low-stock',
        name: 'Auto-Reorder Low Stock',
        triggerType: 'Cron · Every 15m',
        description:
          'Audits global SKU inventory against safety reorder points and automatically drafts or dispatches replenishment POs to suppliers.',
        enabled: true,
        autoApproveLimitUsd: 5000,
        thresholdValue: 100,
        lastRunAt: hoursAgo(3),
        runCount: 64,
        skillManifest: `---
name: auto-reorder-low-stock
trigger: cron("*/15 * * * *")
auto_approve_limit_usd: 5000
---
# Auto-Reorder Low Stock

1. Sum available units across US-EWR, US-RNO, and EU-RTM for SKUs with \`autoReorder: true\`.
2. Skip SKUs that already have an open PO (Pending Approval, Dispatched, or In Transit).
3. Generate Purchase Order for \`reorderQty\` targeting the lowest-stock facility.
4. Auto-dispatch via supplier EDI if PO total <= $5,000; otherwise route to human approval.`,
      },
      {
        id: 'skill-edi',
        slug: 'supplier-edi-dispatch',
        name: 'Supplier EDI Dispatch',
        triggerType: 'Event Hook · PO Approved',
        description:
          'Transmits signed Purchase Orders directly to vendor EDI/webhook endpoints and schedules inbound ASN tracking.',
        enabled: true,
        autoApproveLimitUsd: 5000,
        thresholdValue: null,
        lastRunAt: hoursAgo(24),
        runCount: 39,
        skillManifest: `---
name: supplier-edi-dispatch
trigger: event.purchase_order.approved
transport: https_webhook_edi
---
# Supplier EDI Dispatch

1. Validate supplier MOQ and payment terms before transmission.
2. POST structured EDI payload to supplier webhook endpoint.
3. Transition PO status to \`Dispatched\` and log expected arrival date.`,
      },
      {
        id: 'skill-exception',
        slug: 'exception-delay-escalator',
        name: 'Exception & Delay Escalator',
        triggerType: 'Cron · Hourly',
        description:
          'Detects carrier scan stalls or SLA breaches older than 24h and initiates automated carrier claims or customer reshipments.',
        enabled: true,
        autoApproveLimitUsd: 400,
        thresholdValue: 24,
        lastRunAt: hoursAgo(1),
        runCount: 22,
        skillManifest: `---
name: exception-delay-escalator
trigger: cron("0 * * * *")
stall_threshold_hours: 24
---
# Exception & Delay Escalator

1. Scan \`Dispatched\` and \`Exception\` orders exceeding 24h without carrier scan movement.
2. Flag stalled shipments in the Operations Console and prepare priority replacement label if value <= $400.`,
      },
    ],
    logs: [
      {
        id: 'log-1005',
        skillId: 'skill-exception',
        skillName: 'Exception & Delay Escalator',
        trigger: 'Hourly Sweep',
        summary: 'Flagged ORD-90418 (CLW-GRD-02) for carrier weather hold in Austin hub',
        affectedEntity: 'ORD-90418',
        outcome: 'Approval Required',
        durationMs: 142,
        timestamp: hoursAgo(1),
      },
      {
        id: 'log-1004',
        skillId: 'skill-router',
        skillName: 'Smart Warehouse Router',
        trigger: 'Shopify Webhook',
        summary: 'Allocated ORD-90421 (3 units) to US-EWR Newark East Fulfillment',
        affectedEntity: 'ORD-90421',
        outcome: 'Success',
        durationMs: 84,
        timestamp: hoursAgo(2),
      },
      {
        id: 'log-1003',
        skillId: 'skill-reorder',
        skillName: 'Auto-Reorder Low Stock',
        trigger: 'Inventory Threshold',
        summary: 'Drafted PO-2026-412 for 80x CLW-LMP-04 ($6,720 exceeds $5,000 auto-limit)',
        affectedEntity: 'PO-2026-412',
        outcome: 'Approval Required',
        durationMs: 196,
        timestamp: hoursAgo(3),
      },
      {
        id: 'log-1002',
        skillId: 'skill-carrier',
        skillName: 'Carrier Rate Shopper',
        trigger: 'Order Allocated',
        summary: 'Selected FedEx Priority ($14.20) for ORD-90420 and pushed tracking to Amazon',
        affectedEntity: 'ORD-90420',
        outcome: 'Success',
        durationMs: 118,
        timestamp: hoursAgo(4),
      },
    ],
    supervisor: {
      enabled: true,
      modelId: process.env.BEDROCK_MODEL_ID || 'us.anthropic.claude-3-7-sonnet-20250219-v1:0',
      autoSupervisePos: true,
      autoSuperviseExceptions: true,
      autoApplyApproved: false,
      maxAutoApproveUsd: 10000,
      policyPrompt:
        'Audit OpenClaw e-commerce automation decisions for inventory continuity, supplier SLA compliance (>=94% on-time), cross-region shipping cost variance, and capital exposure.',
    },
    supervisorDecisions: [],
    ragDocuments: buildDefaultSopDocuments(),
    ragChunks: [],
    ragConfig: buildDefaultRagConfig(),
    ragRuns: [],
    parallelRuns: [],
  };
}

function getBedrockStatus(): BedrockRuntimeStatus {
  const configured = Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );
  return {
    configured,
    region: process.env.AWS_REGION?.trim() || 'us-east-1',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

function withRuntimeStatus(state: SupplyChainState): SupplyChainState {
  return {
    ...state,
    analytics: computeAnalytics(state),
    bedrockStatus: getBedrockStatus(),
  };
}

function loadStore(): SupplyChainState {
  const defaults = buildInitialState();
  let loaded: SupplyChainState = defaults;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, {recursive: true});
    }
    if (!fs.existsSync(STORE_PATH)) {
      rebuildRagIndex(defaults);
      fs.writeFileSync(STORE_PATH, JSON.stringify(defaults, null, 2), 'utf8');
      return defaults;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SupplyChainState>;
    loaded = {
      ...defaults,
      ...parsed,
      supervisor: parsed.supervisor ? {...defaults.supervisor, ...parsed.supervisor} : defaults.supervisor,
      supervisorDecisions: Array.isArray(parsed.supervisorDecisions)
        ? parsed.supervisorDecisions
        : [],
      ragDocuments: Array.isArray(parsed.ragDocuments) && parsed.ragDocuments.length > 0
        ? parsed.ragDocuments
        : defaults.ragDocuments,
      ragChunks: Array.isArray(parsed.ragChunks) ? parsed.ragChunks : [],
      ragConfig: parsed.ragConfig ? {...defaults.ragConfig, ...parsed.ragConfig} : defaults.ragConfig,
      ragRuns: Array.isArray(parsed.ragRuns) ? parsed.ragRuns : [],
      parallelRuns: Array.isArray(parsed.parallelRuns) ? parsed.parallelRuns : [],
    };
  } catch {
    loaded = defaults;
  }
  if (loaded.ragChunks.length === 0) {
    rebuildRagIndex(loaded);
  }
  return loaded;
}

function saveStore(state: SupplyChainState): void {
  if (state.ragConfig?.autoIndexLiveLedger) {
    rebuildRagIndex(state);
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf8');
}

function totalStockForSku(sku: SkuItem): number {
  return Object.values(sku.stockByWarehouse).reduce((acc, qty) => acc + qty, 0);
}

function pickWarehouseForOrder(
  state: SupplyChainState,
  order: EcommerceOrder
): {warehouseId: string; fallback: boolean} | null {
  const regionalWh = state.warehouses.find((w) => w.region === order.destinationRegion);
  const hasStock = (whId: string) =>
    order.items.every((item) => {
      const sku = state.skus.find((s) => s.id === item.skuId);
      return sku ? (sku.stockByWarehouse[whId] ?? 0) >= item.qty : false;
    });

  if (regionalWh && hasStock(regionalWh.id)) {
    return {warehouseId: regionalWh.id, fallback: false};
  }

  for (const wh of state.warehouses) {
    if (hasStock(wh.id)) {
      return {warehouseId: wh.id, fallback: true};
    }
  }
  return null;
}

function pickCarrierForWarehouse(
  state: SupplyChainState,
  warehouseId: string,
  orderTotal: number
): {carrier: CarrierName; cost: number; tracking: string} {
  const wh = state.warehouses.find((w) => w.id === warehouseId);
  const randSuffix = Math.floor(100000000 + Math.random() * 899999999);
  if (wh?.region === 'Europe Central') {
    return {
      carrier: 'DHL Express',
      cost: 16.8,
      tracking: `JD0146${randSuffix}`,
    };
  }
  if (orderTotal >= 250) {
    return {
      carrier: 'FedEx Priority',
      cost: 13.9,
      tracking: `774${randSuffix}`,
    };
  }
  return {
    carrier: 'UPS Ground',
    cost: 10.6,
    tracking: `1Z999AA${randSuffix}`,
  };
}

function appendLog(
  state: SupplyChainState,
  entry: Omit<AutomationRunLog, 'id' | 'timestamp'>
): AutomationRunLog {
  const log: AutomationRunLog = {
    ...entry,
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
  };
  state.logs = [log, ...state.logs].slice(0, 60);
  return log;
}

function runLowStockReorderSweep(
  state: SupplyChainState,
  triggerLabel: string
): AutomationRunLog[] {
  const reorderSkill = state.skills.find((s) => s.slug === 'auto-reorder-low-stock');
  const ediSkill = state.skills.find((s) => s.slug === 'supplier-edi-dispatch');
  if (!reorderSkill || !reorderSkill.enabled) {
    return [];
  }

  const createdLogs: AutomationRunLog[] = [];
  reorderSkill.lastRunAt = new Date().toISOString();
  reorderSkill.runCount += 1;

  for (const sku of state.skus) {
    if (!sku.autoReorder) continue;
    const total = totalStockForSku(sku);
    if (total > sku.reorderPoint) continue;

    const hasOpenPo = state.purchaseOrders.some(
      (po) =>
        (po.status === 'Pending Approval' ||
          po.status === 'Dispatched' ||
          po.status === 'In Transit') &&
        po.items.some((i) => i.skuId === sku.id)
    );
    if (hasOpenPo) continue;

    const supplier = state.suppliers.find((s) => s.id === sku.supplierId);
    if (!supplier) continue;

    // Pick warehouse with lowest stock of this SKU
    let targetWh = state.warehouses[0].id;
    let lowestQty = Number.MAX_SAFE_INTEGER;
    for (const wh of state.warehouses) {
      const q = sku.stockByWarehouse[wh.id] ?? 0;
      if (q < lowestQty) {
        lowestQty = q;
        targetWh = wh.id;
      }
    }

    const qty = Math.max(sku.reorderQty, supplier.moqUnits);
    const totalCost = qty * sku.unitCost;
    const autoApproveLimit = reorderSkill.autoApproveLimitUsd ?? 5000;
    const canAutoDispatch = Boolean(ediSkill?.enabled) && totalCost <= autoApproveLimit;

    const nextNum = 413 + state.purchaseOrders.length;
    const po: PurchaseOrder = {
      id: `PO-2026-${nextNum}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      warehouseId: targetWh,
      items: [
        {
          skuId: sku.id,
          sku: sku.sku,
          name: sku.name,
          qty,
          unitCost: sku.unitCost,
        },
      ],
      totalCost,
      status: canAutoDispatch ? 'Dispatched' : 'Pending Approval',
      triggerSource: 'OpenClaw Auto-Reorder',
      expectedArrival: daysFromNow(supplier.avgLeadTimeDays),
      createdAt: new Date().toISOString(),
    };

    state.purchaseOrders.unshift(po);

    if (canAutoDispatch && ediSkill) {
      ediSkill.lastRunAt = new Date().toISOString();
      ediSkill.runCount += 1;
    }

    createdLogs.push(
      appendLog(state, {
        skillId: reorderSkill.id,
        skillName: reorderSkill.name,
        trigger: triggerLabel,
        summary: canAutoDispatch
          ? `Auto-dispatched ${po.id} for ${qty}x ${sku.sku} ($${totalCost.toLocaleString()}) to ${supplier.name}`
          : `Drafted ${po.id} for ${qty}x ${sku.sku} ($${totalCost.toLocaleString()} exceeds $${autoApproveLimit.toLocaleString()} auto-limit)`,
        affectedEntity: po.id,
        outcome: canAutoDispatch ? 'Success' : 'Approval Required',
        durationMs: 112 + Math.floor(Math.random() * 85),
      })
    );
  }

  return createdLogs;
}

function allocateAndShipQueuedOrders(
  state: SupplyChainState,
  triggerLabel: string
): AutomationRunLog[] {
  const routerSkill = state.skills.find((s) => s.slug === 'smart-warehouse-router');
  const carrierSkill = state.skills.find((s) => s.slug === 'carrier-rate-shopper');
  const logs: AutomationRunLog[] = [];

  for (const order of state.orders) {
    if (order.status === 'Queued' && routerSkill?.enabled) {
      const choice = pickWarehouseForOrder(state, order);
      routerSkill.lastRunAt = new Date().toISOString();
      routerSkill.runCount += 1;

      if (choice) {
        for (const item of order.items) {
          const sku = state.skus.find((s) => s.id === item.skuId);
          if (sku) {
            sku.stockByWarehouse[choice.warehouseId] = Math.max(
              0,
              (sku.stockByWarehouse[choice.warehouseId] ?? 0) - item.qty
            );
          }
        }
        order.assignedWarehouseId = choice.warehouseId;
        order.status = 'Allocated';
        order.automatedBySkill = routerSkill.slug;

        const whCode =
          state.warehouses.find((w) => w.id === choice.warehouseId)?.code ?? choice.warehouseId;

        logs.push(
          appendLog(state, {
            skillId: routerSkill.id,
            skillName: routerSkill.name,
            trigger: triggerLabel,
            summary: choice.fallback
              ? `Cross-region routed ${order.id} to ${whCode} (regional stock depleted)`
              : `Allocated ${order.id} to regional hub ${whCode}`,
            affectedEntity: order.id,
            outcome: 'Success',
            durationMs: 74 + Math.floor(Math.random() * 50),
          })
        );
      } else {
        order.status = 'Exception';
        logs.push(
          appendLog(state, {
            skillId: routerSkill.id,
            skillName: routerSkill.name,
            trigger: triggerLabel,
            summary: `Insufficient inventory across all warehouses for ${order.id}`,
            affectedEntity: order.id,
            outcome: 'Approval Required',
            durationMs: 68,
          })
        );
      }
    }

    if (order.status === 'Allocated' && order.assignedWarehouseId && carrierSkill?.enabled) {
      const label = pickCarrierForWarehouse(state, order.assignedWarehouseId, order.totalAmount);
      order.carrier = label.carrier;
      order.shippingCost = label.cost;
      order.trackingNumber = label.tracking;
      order.status = 'Dispatched';
      order.automatedBySkill = carrierSkill.slug;

      carrierSkill.lastRunAt = new Date().toISOString();
      carrierSkill.runCount += 1;

      logs.push(
        appendLog(state, {
          skillId: carrierSkill.id,
          skillName: carrierSkill.name,
          trigger: 'Order Allocated',
          summary: `Selected ${label.carrier} ($${label.cost.toFixed(2)}) for ${order.id} · Tracking ${label.tracking}`,
          affectedEntity: order.id,
          outcome: 'Success',
          durationMs: 95 + Math.floor(Math.random() * 45),
        })
      );
    }
  }

  return logs;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  let store = loadStore();

  app.get('/api/state', (_req, res) => {
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/orders', async (req, res) => {
    const {
      channel,
      customerName,
      destinationRegion,
      destinationCity,
      skuId,
      qty,
    } = req.body as {
      channel: SalesChannel;
      customerName: string;
      destinationRegion: Region;
      destinationCity: string;
      skuId: string;
      qty: number;
    };

    const sku = store.skus.find((s) => s.id === skuId);
    if (!sku || !customerName?.trim() || !qty || qty < 1) {
      res.status(400).json({error: 'Valid customer name, SKU, and quantity are required.'});
      return;
    }

    const orderNum = 90422 + store.orders.length;
    const newOrder: EcommerceOrder = {
      id: `ORD-${orderNum}`,
      channel: channel || 'Shopify',
      customerName: customerName.trim(),
      destinationRegion: destinationRegion || 'North America East',
      destinationCity: destinationCity?.trim() || 'New York, NY',
      items: [
        {
          skuId: sku.id,
          sku: sku.sku,
          name: sku.name,
          qty: Number(qty),
          unitPrice: sku.retailPrice,
        },
      ],
      totalAmount: sku.retailPrice * Number(qty),
      assignedWarehouseId: null,
      carrier: null,
      trackingNumber: null,
      shippingCost: 0,
      status: 'Queued',
      automatedBySkill: null,
      createdAt: new Date().toISOString(),
    };

    store.orders.unshift(newOrder);

    allocateAndShipQueuedOrders(store, `${newOrder.channel} Webhook`);
    const reorderLogs = runLowStockReorderSweep(store, 'Post-Order Stock Audit');
    if (
      newOrder.status === 'Exception' ||
      reorderLogs.some((l) => l.outcome === 'Approval Required')
    ) {
      await maybeRunAutomatedRagHook(
        `Assess fulfillment impact and replenishment options following ${newOrder.id} (${sku.sku}, qty=${qty}).`,
        'Automated Exception Hook'
      );
    }
    saveStore(store);

    res.status(201).json({order: newOrder, state: withRuntimeStatus(store)});
  });

  app.patch('/api/orders/:id/status', (req, res) => {
    const {id} = req.params;
    const {status} = req.body as {status: OrderStatus};
    const order = store.orders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({error: 'Order not found'});
      return;
    }
    order.status = status;
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/skus', (req, res) => {
    const {sku, name, category, unitCost, retailPrice, reorderPoint, reorderQty, supplierId, initialStock} =
      req.body as {
        sku: string;
        name: string;
        category: string;
        unitCost: number;
        retailPrice: number;
        reorderPoint: number;
        reorderQty: number;
        supplierId: string;
        initialStock: number;
      };

    if (!sku?.trim() || !name?.trim()) {
      res.status(400).json({error: 'SKU code and product name are required.'});
      return;
    }

    const supplier = store.suppliers.find((s) => s.id === supplierId) ?? store.suppliers[0];
    const perWh = Math.max(0, Math.round((Number(initialStock) || 60) / 3));

    const item: SkuItem = {
      id: `sku-${Date.now()}`,
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      category: category?.trim() || 'Hardware',
      unitCost: Number(unitCost) || 40,
      retailPrice: Number(retailPrice) || 110,
      stockByWarehouse: {
        'wh-ewr': perWh,
        'wh-rno': perWh,
        'wh-rtm': perWh,
      },
      reserved: 0,
      reorderPoint: Number(reorderPoint) || 50,
      reorderQty: Number(reorderQty) || 80,
      supplierId: supplier.id,
      leadTimeDays: supplier.avgLeadTimeDays,
      autoReorder: true,
    };

    store.skus.unshift(item);
    runLowStockReorderSweep(store, 'Catalog Addition Check');
    saveStore(store);
    res.status(201).json(withRuntimeStatus(store));
  });

  app.patch('/api/skus/:id', (req, res) => {
    const {id} = req.params;
    const sku = store.skus.find((s) => s.id === id);
    if (!sku) {
      res.status(404).json({error: 'SKU not found'});
      return;
    }

    const {warehouseId, delta, reorderPoint, reorderQty, autoReorder} = req.body as {
      warehouseId?: string;
      delta?: number;
      reorderPoint?: number;
      reorderQty?: number;
      autoReorder?: boolean;
    };

    if (warehouseId && typeof delta === 'number') {
      sku.stockByWarehouse[warehouseId] = Math.max(
        0,
        (sku.stockByWarehouse[warehouseId] ?? 0) + delta
      );
    }
    if (typeof reorderPoint === 'number') {
      sku.reorderPoint = Math.max(0, reorderPoint);
    }
    if (typeof reorderQty === 'number') {
      sku.reorderQty = Math.max(1, reorderQty);
    }
    if (typeof autoReorder === 'boolean') {
      sku.autoReorder = autoReorder;
    }

    runLowStockReorderSweep(store, 'Inventory Adjustment Trigger');
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/purchase-orders', (req, res) => {
    const {skuId, warehouseId, qty} = req.body as {
      skuId: string;
      warehouseId: string;
      qty: number;
    };

    const sku = store.skus.find((s) => s.id === skuId);
    if (!sku || !qty || qty < 1) {
      res.status(400).json({error: 'Valid SKU and quantity are required.'});
      return;
    }

    const supplier = store.suppliers.find((s) => s.id === sku.supplierId) ?? store.suppliers[0];
    const nextNum = 413 + store.purchaseOrders.length;
    const totalCost = Number(qty) * sku.unitCost;

    const po: PurchaseOrder = {
      id: `PO-2026-${nextNum}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      warehouseId: warehouseId || 'wh-ewr',
      items: [
        {
          skuId: sku.id,
          sku: sku.sku,
          name: sku.name,
          qty: Number(qty),
          unitCost: sku.unitCost,
        },
      ],
      totalCost,
      status: 'Pending Approval',
      triggerSource: 'Manual',
      expectedArrival: daysFromNow(supplier.avgLeadTimeDays),
      createdAt: new Date().toISOString(),
    };

    store.purchaseOrders.unshift(po);
    saveStore(store);
    res.status(201).json(withRuntimeStatus(store));
  });

  app.patch('/api/purchase-orders/:id/action', (req, res) => {
    const {id} = req.params;
    const {action} = req.body as {action: 'approve' | 'ship' | 'receive' | 'cancel'};
    const po = store.purchaseOrders.find((p) => p.id === id);
    if (!po) {
      res.status(404).json({error: 'Purchase order not found'});
      return;
    }

    const ediSkill = store.skills.find((s) => s.slug === 'supplier-edi-dispatch');

    if (action === 'approve' && po.status === 'Pending Approval') {
      po.status = 'Dispatched';
      if (ediSkill) {
        ediSkill.lastRunAt = new Date().toISOString();
        ediSkill.runCount += 1;
        appendLog(store, {
          skillId: ediSkill.id,
          skillName: ediSkill.name,
          trigger: 'Operator Approval',
          summary: `Transmitted ${po.id} ($${po.totalCost.toLocaleString()}) via EDI to ${po.supplierName}`,
          affectedEntity: po.id,
          outcome: 'Success',
          durationMs: 128,
        });
      }
    } else if (action === 'ship' && po.status === 'Dispatched') {
      po.status = 'In Transit';
    } else if (action === 'receive' && (po.status === 'In Transit' || po.status === 'Dispatched')) {
      po.status = 'Received';
      for (const item of po.items) {
        const sku = store.skus.find((s) => s.id === item.skuId);
        if (sku) {
          sku.stockByWarehouse[po.warehouseId] =
            (sku.stockByWarehouse[po.warehouseId] ?? 0) + item.qty;
        }
      }
      // Re-evaluate any queued orders now that stock arrived
      allocateAndShipQueuedOrders(store, 'Inbound ASN Received');
    } else if (action === 'cancel' && po.status !== 'Received') {
      po.status = 'Cancelled';
    }

    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.patch('/api/skills/:id', (req, res) => {
    const {id} = req.params;
    const skill = store.skills.find((s) => s.id === id);
    if (!skill) {
      res.status(404).json({error: 'Skill not found'});
      return;
    }

    const {enabled, autoApproveLimitUsd, thresholdValue, skillManifest} = req.body as Partial<OpenClawSkill>;
    if (typeof enabled === 'boolean') skill.enabled = enabled;
    if (autoApproveLimitUsd !== undefined) skill.autoApproveLimitUsd = autoApproveLimitUsd;
    if (thresholdValue !== undefined) skill.thresholdValue = thresholdValue;
    if (typeof skillManifest === 'string') skill.skillManifest = skillManifest;

    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/skills/:id/run', (req, res) => {
    const {id} = req.params;
    const skill = store.skills.find((s) => s.id === id);
    if (!skill) {
      res.status(404).json({error: 'Skill not found'});
      return;
    }

    let logs: AutomationRunLog[] = [];
    if (skill.slug === 'smart-warehouse-router' || skill.slug === 'carrier-rate-shopper') {
      logs = allocateAndShipQueuedOrders(store, 'Manual Skill Execution');
    } else if (skill.slug === 'auto-reorder-low-stock') {
      logs = runLowStockReorderSweep(store, 'Manual Skill Execution');
    } else if (skill.slug === 'supplier-edi-dispatch') {
      const pending = store.purchaseOrders.filter(
        (po) =>
          po.status === 'Pending Approval' &&
          po.totalCost <= (skill.autoApproveLimitUsd ?? 5000)
      );
      for (const po of pending) {
        po.status = 'Dispatched';
        logs.push(
          appendLog(store, {
            skillId: skill.id,
            skillName: skill.name,
            trigger: 'Manual Skill Execution',
            summary: `Auto-dispatched ${po.id} to ${po.supplierName}`,
            affectedEntity: po.id,
            outcome: 'Success',
            durationMs: 114,
          })
        );
      }
    } else if (skill.slug === 'exception-delay-escalator') {
      const stalled = store.orders.filter((o) => o.status === 'Exception');
      for (const ord of stalled) {
        if (ord.assignedWarehouseId) {
          const replacement = pickCarrierForWarehouse(
            store,
            ord.assignedWarehouseId,
            ord.totalAmount
          );
          ord.carrier = replacement.carrier;
          ord.trackingNumber = replacement.tracking;
          ord.status = 'Dispatched';
          logs.push(
            appendLog(stateRef(store), {
              skillId: skill.id,
              skillName: skill.name,
              trigger: 'Manual Skill Execution',
              summary: `Re-issued priority label ${replacement.tracking} (${replacement.carrier}) for stalled ${ord.id}`,
              affectedEntity: ord.id,
              outcome: 'Success',
              durationMs: 136,
            })
          );
        }
      }
    }

    skill.lastRunAt = new Date().toISOString();
    skill.runCount += 1;

    if (logs.length === 0) {
      logs.push(
        appendLog(store, {
          skillId: skill.id,
          skillName: skill.name,
          trigger: 'Manual Skill Execution',
          summary: `Completed scan with 0 pending items requiring intervention`,
          affectedEntity: skill.slug,
          outcome: 'Skipped',
          durationMs: 52,
        })
      );
    }

    saveStore(store);
    res.json({logs, state: withRuntimeStatus(store)});
  });

  async function runRagChainInternal(
    query: string,
    trigger: RagChainRun['trigger']
  ): Promise<RagChainRun> {
    const startMs = Date.now();
    if (store.ragConfig.autoIndexLiveLedger) {
      rebuildRagIndex(store);
    }
    const intent = classifyAnalyticsIntent(query);
    const retrievedHits = await retrieveTopChunksParallel(
      store.ragChunks,
      query,
      store.ragConfig.topK,
      store.ragConfig.parallelConcurrency
    );
    const analytics = computeAnalytics(store);

    const synth = await synthesizeRagResponse({
      state: store,
      query,
      intent,
      retrievedHits,
      analytics,
    });

    const run: RagChainRun = {
      id: `rag-${Date.now()}`,
      query,
      intent,
      trigger,
      provider: store.ragConfig.synthesisProvider,
      modelId: synth.modelId,
      retrievedHits,
      answer: synth.answer,
      recommendedAction: synth.recommendedAction,
      latencyMs: Date.now() - startMs,
      timestamp: new Date().toISOString(),
    };

    store.ragRuns = [run, ...store.ragRuns].slice(0, 30);
    appendLog(store, {
      skillId: 'openclaw-analytics-rag',
      skillName: 'OpenClaw Analytics & RAG',
      trigger,
      summary: `${intent}: ${synth.answer.slice(0, 110)}${synth.answer.length > 110 ? '...' : ''}`,
      affectedEntity: retrievedHits[0]?.docTitle || 'Corpus',
      outcome: 'Success',
      durationMs: run.latencyMs,
    });

    return run;
  }

  async function maybeRunAutomatedRagHook(
    query: string,
    trigger: RagChainRun['trigger']
  ): Promise<void> {
    if (!store.ragConfig.autoRunOnExceptions) return;
    const status = getBedrockStatus();
    const providerReady =
      store.ragConfig.synthesisProvider === 'gemini'
        ? Boolean(status.geminiConfigured)
        : Boolean(status.configured);
    if (!providerReady) return;
    try {
      await runRagChainInternal(query, trigger);
    } catch {
      // Do not interrupt operational mutations if upstream model call errors
    }
  }

  app.post('/api/automation/cycle', async (_req, res) => {
    const orderLogs = allocateAndShipQueuedOrders(store, 'OpenClaw Heartbeat');
    const reorderLogs = runLowStockReorderSweep(store, 'OpenClaw Heartbeat');
    const combined = [...orderLogs, ...reorderLogs];

    if (combined.length === 0) {
      const routerSkill = store.skills[0];
      combined.push(
        appendLog(store, {
          skillId: routerSkill.id,
          skillName: 'OpenClaw Heartbeat Cycle',
          trigger: 'Scheduled Cycle',
          summary: 'Verified all channels, inventory thresholds, and open POs nominal',
          affectedEntity: 'Global Ledger',
          outcome: 'Skipped',
          durationMs: 64,
        })
      );
    } else if (
      combined.some((l) => l.outcome === 'Approval Required') ||
      store.orders.some((o) => o.status === 'Exception')
    ) {
      await maybeRunAutomatedRagHook(
        'Analyze active order exceptions, low-stock SKUs, and pending purchase orders requiring approval.',
        'OpenClaw Heartbeat'
      );
    }

    saveStore(store);
    res.json({logs: combined, state: withRuntimeStatus(store)});
  });

  app.patch('/api/supervisor/config', (req, res) => {
    const body = req.body as Partial<SupervisorConfig>;
    if (typeof body.enabled === 'boolean') store.supervisor.enabled = body.enabled;
    if (typeof body.modelId === 'string' && ALLOWED_BEDROCK_MODELS.has(body.modelId)) {
      store.supervisor.modelId = body.modelId;
    }
    if (typeof body.autoSupervisePos === 'boolean') {
      store.supervisor.autoSupervisePos = body.autoSupervisePos;
    }
    if (typeof body.autoSuperviseExceptions === 'boolean') {
      store.supervisor.autoSuperviseExceptions = body.autoSuperviseExceptions;
    }
    if (typeof body.autoApplyApproved === 'boolean') {
      store.supervisor.autoApplyApproved = body.autoApplyApproved;
    }
    if (typeof body.maxAutoApproveUsd === 'number' && Number.isFinite(body.maxAutoApproveUsd)) {
      store.supervisor.maxAutoApproveUsd = Math.max(0, Math.min(500000, body.maxAutoApproveUsd));
    }
    if (typeof body.policyPrompt === 'string') {
      store.supervisor.policyPrompt = body.policyPrompt.slice(0, 2000);
    }

    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/supervisor/review', async (req, res) => {
    const status = getBedrockStatus();
    if (!status.configured) {
      res.status(412).json({
        error:
          'Amazon Bedrock credentials are not configured on the server. Set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION in environment Secrets.',
        state: withRuntimeStatus(store),
      });
      return;
    }

    if (!store.supervisor.enabled) {
      res.status(400).json({error: 'Amazon Bedrock Supervisor is currently paused.'});
      return;
    }

    const {targetType, targetId} = req.body as {
      targetType: SupervisorDecision['targetType'];
      targetId?: string;
    };

    const allowedTypes = new Set<SupervisorDecision['targetType']>([
      'Purchase Order',
      'Order Exception',
      'OpenClaw Audit',
    ]);
    if (!allowedTypes.has(targetType)) {
      res.status(400).json({error: 'Invalid supervision targetType.'});
      return;
    }

    let contextPayload: Record<string, unknown>;
    let resolvedTargetId = targetId || 'GLOBAL-PIPELINE';

    if (targetType === 'Purchase Order') {
      const po =
        store.purchaseOrders.find((p) => p.id === targetId) ??
        store.purchaseOrders.find((p) => p.status === 'Pending Approval');
      if (!po) {
        res.status(404).json({error: 'No matching Purchase Order found to supervise.'});
        return;
      }
      resolvedTargetId = po.id;
      const supplier = store.suppliers.find((s) => s.id === po.supplierId);
      const skuSnapshots = po.items.map((item) => {
        const sku = store.skus.find((s) => s.id === item.skuId);
        return {
          ...item,
          totalStock: sku ? totalStockForSku(sku) : 0,
          reorderPoint: sku?.reorderPoint ?? 0,
        };
      });
      contextPayload = {purchaseOrder: po, supplier, skuSnapshots};
    } else if (targetType === 'Order Exception') {
      const order =
        store.orders.find((o) => o.id === targetId) ??
        store.orders.find((o) => o.status === 'Exception' || o.status === 'Queued');
      if (!order) {
        res.status(404).json({error: 'No matching order exception or queued order found.'});
        return;
      }
      resolvedTargetId = order.id;
      const warehouseStock = store.warehouses.map((wh) => ({
        warehouseId: wh.id,
        code: wh.code,
        region: wh.region,
        canFulfill: order.items.every((it) => {
          const sku = store.skus.find((s) => s.id === it.skuId);
          return sku ? (sku.stockByWarehouse[wh.id] ?? 0) >= it.qty : false;
        }),
      }));
      contextPayload = {order, warehouseStock};
    } else {
      contextPayload = {
        lowStockSkus: store.skus
          .filter((s) => totalStockForSku(s) <= s.reorderPoint)
          .map((s) => ({
            sku: s.sku,
            name: s.name,
            totalStock: totalStockForSku(s),
            reorderPoint: s.reorderPoint,
          })),
        pendingPurchaseOrders: store.purchaseOrders.filter((p) => p.status === 'Pending Approval'),
        exceptionOrders: store.orders.filter(
          (o) => o.status === 'Exception' || o.status === 'Queued'
        ),
        enabledSkills: store.skills
          .filter((s) => s.enabled)
          .map((s) => ({slug: s.slug, runCount: s.runCount, autoApproveLimitUsd: s.autoApproveLimitUsd})),
      };
    }

    const startMs = Date.now();
    try {
      const client = new BedrockRuntimeClient({region: status.region});
      const systemPrompt = [
        'You are an Amazon Bedrock Supervisory Agent governing an OpenClaw e-commerce supply chain automation engine.',
        `Supervisory Policy: ${store.supervisor.policyPrompt}`,
        `Max autonomous PO approval ceiling: $${store.supervisor.maxAutoApproveUsd} USD.`,
        'Respond strictly with a single JSON object (no markdown fences) containing:',
        '{"decision":"Approved"|"Hold"|"Reroute"|"Flagged","summary":"short 1-sentence verdict","rationale":"2-3 concise sentences citing exact SKUs, costs, SLAs, or stock levels","recommendedAction":"concrete next step for OpenClaw"}',
      ].join('\n');

      const command = new ConverseCommand({
        modelId: store.supervisor.modelId,
        system: [{text: systemPrompt}],
        messages: [
          {
            role: 'user',
            content: [
              {
                text: `Evaluate ${targetType} (${resolvedTargetId}) using this live operational snapshot:\n${JSON.stringify(contextPayload)}`,
              },
            ],
          },
        ],
        inferenceConfig: {
          maxTokens: 500,
          temperature: 0.1,
        },
      });

      const response = await client.send(command);
      const rawText =
        response.output?.message?.content
          ?.map((block) => ('text' in block && block.text ? block.text : ''))
          .join('')
          .trim() || '';

      const jsonText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      let parsed: {
        decision?: SupervisorDecision['decision'];
        summary?: string;
        rationale?: string;
        recommendedAction?: string;
      } = {};
      try {
        parsed = JSON.parse(jsonText) as typeof parsed;
      } catch {
        parsed = {
          decision: 'Flagged',
          summary: rawText.slice(0, 140) || 'Bedrock returned an unstructured supervision note.',
          rationale: rawText || 'Model response could not be parsed as structured JSON.',
          recommendedAction: 'Review manually in Operations Console.',
        };
      }

      const validDecisions = new Set<SupervisorDecision['decision']>([
        'Approved',
        'Hold',
        'Reroute',
        'Flagged',
      ]);
      const decisionValue: SupervisorDecision['decision'] =
        parsed.decision && validDecisions.has(parsed.decision) ? parsed.decision : 'Flagged';

      let applied = false;
      if (store.supervisor.autoApplyApproved) {
        if (targetType === 'Purchase Order' && decisionValue === 'Approved') {
          const po = store.purchaseOrders.find((p) => p.id === resolvedTargetId);
          if (
            po &&
            po.status === 'Pending Approval' &&
            po.totalCost <= store.supervisor.maxAutoApproveUsd
          ) {
            po.status = 'Dispatched';
            applied = true;
          }
        } else if (targetType === 'Order Exception' && decisionValue === 'Reroute') {
          const ord = store.orders.find((o) => o.id === resolvedTargetId);
          if (ord && ord.assignedWarehouseId) {
            const label = pickCarrierForWarehouse(store, ord.assignedWarehouseId, ord.totalAmount);
            ord.carrier = label.carrier;
            ord.trackingNumber = label.tracking;
            ord.status = 'Dispatched';
            applied = true;
          }
        }
      }

      const entry: SupervisorDecision = {
        id: `sup-dec-${Date.now()}`,
        targetType,
        targetId: resolvedTargetId,
        modelId: store.supervisor.modelId,
        decision: decisionValue,
        summary: parsed.summary || `Bedrock evaluated ${resolvedTargetId} as ${decisionValue}.`,
        rationale: parsed.rationale || 'No additional rationale provided.',
        recommendedAction: parsed.recommendedAction || 'Proceed per OpenClaw policy.',
        applied,
        latencyMs: Date.now() - startMs,
        timestamp: new Date().toISOString(),
      };

      store.supervisorDecisions = [entry, ...store.supervisorDecisions].slice(0, 40);
      appendLog(store, {
        skillId: 'bedrock-supervisor',
        skillName: 'Amazon Bedrock Supervisor',
        trigger: targetType,
        summary: `${decisionValue}: ${entry.summary}`,
        affectedEntity: resolvedTargetId,
        outcome: decisionValue === 'Hold' || decisionValue === 'Flagged' ? 'Approval Required' : 'Success',
        durationMs: entry.latencyMs,
      });

      saveStore(store);
      res.json({decision: entry, state: withRuntimeStatus(store)});
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Amazon Bedrock invocation failed.';
      res.status(502).json({
        error: `Amazon Bedrock request failed: ${message}`,
        state: withRuntimeStatus(store),
      });
    }
  });

  app.post('/api/supervisor/decisions/:id/apply', (req, res) => {
    const {id} = req.params;
    const dec = store.supervisorDecisions.find((d) => d.id === id);
    if (!dec) {
      res.status(404).json({error: 'Supervisor decision not found'});
      return;
    }

    if (!dec.applied) {
      if (dec.targetType === 'Purchase Order') {
        const po = store.purchaseOrders.find((p) => p.id === dec.targetId);
        if (po && po.status === 'Pending Approval') {
          po.status = 'Dispatched';
          dec.applied = true;
        }
      } else if (dec.targetType === 'Order Exception') {
        const ord = store.orders.find((o) => o.id === dec.targetId);
        if (ord && (ord.status === 'Exception' || ord.status === 'Queued')) {
          if (ord.assignedWarehouseId) {
            const label = pickCarrierForWarehouse(store, ord.assignedWarehouseId, ord.totalAmount);
            ord.carrier = label.carrier;
            ord.trackingNumber = label.tracking;
            ord.status = 'Dispatched';
          } else {
            allocateAndShipQueuedOrders(store, 'Bedrock Supervisor Applied');
          }
          dec.applied = true;
        }
      }

      if (dec.applied) {
        appendLog(store, {
          skillId: 'bedrock-supervisor',
          skillName: 'Amazon Bedrock Supervisor',
          trigger: 'Supervisor Decision Applied',
          summary: `Executed ${dec.decision} action for ${dec.targetId}`,
          affectedEntity: dec.targetId,
          outcome: 'Success',
          durationMs: 42,
        });
      }
      saveStore(store);
    }

    res.json(withRuntimeStatus(store));
  });

  app.patch('/api/rag/config', (req, res) => {
    const body = req.body as Partial<RagChainConfig>;
    if (typeof body.autoIndexLiveLedger === 'boolean') {
      store.ragConfig.autoIndexLiveLedger = body.autoIndexLiveLedger;
    }
    if (typeof body.autoRunOnExceptions === 'boolean') {
      store.ragConfig.autoRunOnExceptions = body.autoRunOnExceptions;
    }
    if (body.synthesisProvider === 'gemini' || body.synthesisProvider === 'bedrock') {
      store.ragConfig.synthesisProvider = body.synthesisProvider;
    }
    if (
      typeof body.bedrockAnalyticsModelId === 'string' &&
      ALLOWED_BEDROCK_MODELS.has(body.bedrockAnalyticsModelId)
    ) {
      store.ragConfig.bedrockAnalyticsModelId = body.bedrockAnalyticsModelId;
    }
    if (
      typeof body.parallelConcurrency === 'number' &&
      Number.isFinite(body.parallelConcurrency)
    ) {
      store.ragConfig.parallelConcurrency = Math.max(
        1,
        Math.min(4, Math.round(body.parallelConcurrency))
      );
    }
    if (typeof body.topK === 'number' && Number.isFinite(body.topK)) {
      store.ragConfig.topK = Math.max(2, Math.min(8, Math.round(body.topK)));
    }
    if (typeof body.chunkSizeChars === 'number' && Number.isFinite(body.chunkSizeChars)) {
      store.ragConfig.chunkSizeChars = Math.max(240, Math.min(1000, Math.round(body.chunkSizeChars)));
    }
    rebuildRagIndex(store);
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/rag/reindex', (_req, res) => {
    rebuildRagIndex(store);
    appendLog(store, {
      skillId: 'openclaw-analytics-rag',
      skillName: 'OpenClaw Analytics & RAG',
      trigger: 'Manual Re-index',
      summary: `Re-indexed ${store.ragDocuments.length} knowledge documents into ${store.ragChunks.length} searchable chunks`,
      affectedEntity: 'RAG Corpus',
      outcome: 'Success',
      durationMs: 28,
    });
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/rag/documents', (req, res) => {
    const {title, sourceType, content} = req.body as {
      title: string;
      sourceType: RagSourceType;
      content: string;
    };
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({error: 'Document title and content are required.'});
      return;
    }
    const allowedSource: RagSourceType =
      sourceType === 'Supplier Contract' ? 'Supplier Contract' : 'Ops SOP';

    store.ragDocuments.push({
      id: `doc-user-${Date.now()}`,
      title: title.trim().slice(0, 120),
      sourceType: allowedSource,
      content: content.trim().slice(0, 12000),
      chunkCount: 1,
      updatedAt: new Date().toISOString(),
    });
    rebuildRagIndex(store);
    saveStore(store);
    res.status(201).json(withRuntimeStatus(store));
  });

  app.delete('/api/rag/documents/:id', (req, res) => {
    const {id} = req.params;
    const target = store.ragDocuments.find((d) => d.id === id);
    if (!target || (target.sourceType !== 'Ops SOP' && target.sourceType !== 'Supplier Contract')) {
      res.status(400).json({error: 'Only SOP and Supplier Contract documents can be removed.'});
      return;
    }
    store.ragDocuments = store.ragDocuments.filter((d) => d.id !== id);
    rebuildRagIndex(store);
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  app.post('/api/rag/query', async (req, res) => {
    const {query} = req.body as {query: string};
    if (!query?.trim()) {
      res.status(400).json({error: 'Analytics query is required.'});
      return;
    }
    const cleanQuery = query.trim().slice(0, 800);
    if (store.ragConfig.autoIndexLiveLedger) {
      rebuildRagIndex(store);
    }
    const intent = classifyAnalyticsIntent(cleanQuery);
    const previewHits = await retrieveTopChunksParallel(
      store.ragChunks,
      cleanQuery,
      store.ragConfig.topK,
      store.ragConfig.parallelConcurrency
    );

    try {
      const run = await runRagChainInternal(cleanQuery, 'Manual Query');
      saveStore(store);
      res.json({run, state: withRuntimeStatus(store)});
    } catch (err) {
      const statusCode =
        (err as Error & {statusCode?: number}).statusCode || 502;
      const message =
        err instanceof Error ? err.message : 'Automated RAG synthesis failed.';
      res.status(statusCode).json({
        error: message,
        intent,
        retrievedHits: previewHits,
        state: withRuntimeStatus(store),
      });
    }
  });

  app.post('/api/analytics/parallel', async (req, res) => {
    const {mode} = req.body as {mode?: 'bedrock' | 'deterministic'};
    if (store.ragConfig.autoIndexLiveLedger) {
      rebuildRagIndex(store);
    }

    try {
      const run =
        mode === 'bedrock'
          ? await executeParallelBedrockAnalytics(store)
          : await executeDeterministicParallelShards(store);

      store.parallelRuns = [run, ...store.parallelRuns].slice(0, 20);
      appendLog(store, {
        skillId: 'openclaw-parallel-analytics',
        skillName:
          mode === 'bedrock'
            ? 'Amazon Bedrock Parallel Analytics'
            : 'OpenClaw Parallel Shard Engine',
        trigger: `${run.concurrency}-Worker Fan-Out`,
        summary: run.executiveSummary,
        affectedEntity: `${run.workers.length} Shards`,
        outcome: run.workers.some((w) => w.status === 'Failed') ? 'Approval Required' : 'Success',
        durationMs: run.wallClockMs,
      });

      saveStore(store);
      res.json({run, state: withRuntimeStatus(store)});
    } catch (err) {
      const statusCode = (err as Error & {statusCode?: number}).statusCode || 502;
      const message =
        err instanceof Error ? err.message : 'Parallel analytics computation failed.';
      res.status(statusCode).json({
        error: message,
        state: withRuntimeStatus(store),
      });
    }
  });

  app.post('/api/reset', (_req, res) => {
    store = buildInitialState();
    rebuildRagIndex(store);
    saveStore(store);
    res.json(withRuntimeStatus(store));
  });

  // Vite middleware in development, static files in production
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`OpenClaw Supply Chain server listening on port ${port}`);
  });
}

function stateRef(state: SupplyChainState): SupplyChainState {
  return state;
}

startServer();
