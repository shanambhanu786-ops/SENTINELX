export type SalesChannel = 'Shopify' | 'Amazon' | 'WooCommerce' | 'TikTok Shop';

export type Region = 'North America East' | 'North America West' | 'Europe Central';

export type OrderStatus =
  | 'Queued'
  | 'Allocated'
  | 'Dispatched'
  | 'In Transit'
  | 'Delivered'
  | 'Exception';

export type POStatus =
  | 'Pending Approval'
  | 'Dispatched'
  | 'In Transit'
  | 'Received'
  | 'Cancelled';

export type CarrierName = 'UPS Ground' | 'FedEx Priority' | 'DHL Express' | 'USPS Priority';

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  region: Region;
  capacityPct: number;
  cutoffTime: string;
}

export interface SkuItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  imageUrl?: string;
  unitCost: number;
  retailPrice: number;
  stockByWarehouse: Record<string, number>;
  reserved: number;
  reorderPoint: number;
  reorderQty: number;
  supplierId: string;
  leadTimeDays: number;
  autoReorder: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  location: string;
  contactEmail: string;
  ediEndpoint: string;
  avgLeadTimeDays: number;
  onTimeRate: number;
  moqUnits: number;
  paymentTerms: string;
}

export interface OrderLineItem {
  skuId: string;
  sku: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface EcommerceOrder {
  id: string;
  channel: SalesChannel;
  customerName: string;
  destinationRegion: Region;
  destinationCity: string;
  items: OrderLineItem[];
  totalAmount: number;
  assignedWarehouseId: string | null;
  carrier: CarrierName | null;
  trackingNumber: string | null;
  shippingCost: number;
  status: OrderStatus;
  automatedBySkill: string | null;
  createdAt: string;
}

export interface PurchaseOrderItem {
  skuId: string;
  sku: string;
  name: string;
  qty: number;
  unitCost: number;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  items: PurchaseOrderItem[];
  totalCost: number;
  status: POStatus;
  triggerSource: 'Manual' | 'OpenClaw Auto-Reorder';
  expectedArrival: string;
  createdAt: string;
}

export interface OpenClawSkill {
  id: string;
  slug: string;
  name: string;
  triggerType: string;
  description: string;
  enabled: boolean;
  autoApproveLimitUsd: number | null;
  thresholdValue: number | null;
  lastRunAt: string | null;
  runCount: number;
  skillManifest: string;
}

export interface AutomationRunLog {
  id: string;
  skillId: string;
  skillName: string;
  trigger: string;
  summary: string;
  affectedEntity: string;
  outcome: 'Success' | 'Approval Required' | 'Skipped';
  durationMs: number;
  timestamp: string;
}

export interface SupervisorConfig {
  enabled: boolean;
  modelId: string;
  autoSupervisePos: boolean;
  autoSuperviseExceptions: boolean;
  autoApplyApproved: boolean;
  maxAutoApproveUsd: number;
  policyPrompt: string;
}

export interface SupervisorDecision {
  id: string;
  targetType: 'Purchase Order' | 'Order Exception' | 'OpenClaw Audit';
  targetId: string;
  modelId: string;
  decision: 'Approved' | 'Hold' | 'Reroute' | 'Flagged';
  summary: string;
  rationale: string;
  recommendedAction: string;
  applied: boolean;
  latencyMs: number;
  timestamp: string;
}

export interface BedrockRuntimeStatus {
  configured: boolean;
  region: string;
  geminiConfigured?: boolean;
}

export type RagSourceType =
  | 'Live Ledger'
  | 'OpenClaw Skill'
  | 'Supplier Contract'
  | 'Ops SOP';

export interface RagDocument {
  id: string;
  title: string;
  sourceType: RagSourceType;
  content: string;
  chunkCount: number;
  updatedAt: string;
}

export interface RagChunk {
  id: string;
  docId: string;
  docTitle: string;
  sourceType: RagSourceType;
  text: string;
  tokenCount: number;
}

export interface RagRetrievedHit {
  chunkId: string;
  docTitle: string;
  sourceType: RagSourceType;
  score: number;
  excerpt: string;
}

export interface RagChainConfig {
  autoIndexLiveLedger: boolean;
  autoRunOnExceptions: boolean;
  synthesisProvider: 'gemini' | 'bedrock';
  bedrockAnalyticsModelId: string;
  parallelConcurrency: number;
  topK: number;
  chunkSizeChars: number;
}

export interface ParallelWorkerResult {
  workerId: string;
  domain:
    | 'Inventory & Stockout'
    | 'Channel & Freight'
    | 'Supplier & Capital'
    | 'Fulfillment & SLA';
  status: 'Completed' | 'Failed';
  modelId: string;
  retrievedChunkCount: number;
  startOffsetMs: number;
  durationMs: number;
  finding: string;
  recommendedAction: string;
  error?: string;
}

export interface ParallelAnalyticsRun {
  id: string;
  mode: 'Amazon Bedrock Parallel Fan-Out' | 'Deterministic Parallel Shards';
  modelId: string;
  concurrency: number;
  wallClockMs: number;
  sequentialEquivalentMs: number;
  speedupFactor: number;
  workers: ParallelWorkerResult[];
  executiveSummary: string;
  timestamp: string;
}

export interface RagChainRun {
  id: string;
  query: string;
  intent: string;
  trigger: 'Manual Query' | 'Automated Exception Hook' | 'OpenClaw Heartbeat';
  provider: 'gemini' | 'bedrock';
  modelId: string;
  retrievedHits: RagRetrievedHit[];
  answer: string;
  recommendedAction: string;
  latencyMs: number;
  timestamp: string;
}

export interface AnalyticsSnapshot {
  totalRevenueUsd: number;
  totalShippingUsd: number;
  grossInventoryCostUsd: number;
  grossInventoryRetailUsd: number;
  avgOrderValueUsd: number;
  automationCoveragePct: number;
  channelBreakdown: Array<{
    channel: SalesChannel;
    orders: number;
    revenueUsd: number;
    shippingUsd: number;
    avgShipCostUsd: number;
  }>;
  skuMarginRisk: Array<{
    skuId: string;
    sku: string;
    name: string;
    totalStock: number;
    reorderPoint: number;
    marginPct: number;
    inventoryValueUsd: number;
    riskLevel: 'Nominal' | 'Watch' | 'Critical';
  }>;
  supplierPerformance: Array<{
    supplierId: string;
    name: string;
    onTimeRate: number;
    avgLeadTimeDays: number;
    openPoSpendUsd: number;
  }>;
}

export interface SupplyChainState {
  warehouses: Warehouse[];
  skus: SkuItem[];
  suppliers: Supplier[];
  orders: EcommerceOrder[];
  purchaseOrders: PurchaseOrder[];
  skills: OpenClawSkill[];
  logs: AutomationRunLog[];
  supervisor: SupervisorConfig;
  supervisorDecisions: SupervisorDecision[];
  ragDocuments: RagDocument[];
  ragChunks: RagChunk[];
  ragConfig: RagChainConfig;
  ragRuns: RagChainRun[];
  parallelRuns: ParallelAnalyticsRun[];
  analytics?: AnalyticsSnapshot;
  bedrockStatus?: BedrockRuntimeStatus;
}
