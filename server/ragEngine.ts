import {BedrockRuntimeClient, ConverseCommand} from '@aws-sdk/client-bedrock-runtime';
import {GoogleGenAI, Type} from '@google/genai';
import type {
  AnalyticsSnapshot,
  ParallelAnalyticsRun,
  ParallelWorkerResult,
  RagChainConfig,
  RagChunk,
  RagDocument,
  RagRetrievedHit,
  RagSourceType,
  SalesChannel,
  SupplyChainState,
} from '../src/types/supply.ts';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'are',
  'was',
  'were',
  'which',
  'what',
  'when',
  'where',
  'how',
  'into',
  'across',
  'about',
  'have',
  'has',
  'had',
  'our',
  'your',
  'all',
  'any',
  'can',
  'will',
  'should',
]);

export function buildDefaultSopDocuments(): RagDocument[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'doc-sop-routing',
      title: 'Carrier Cutoff & Cross-Region Split Policy',
      sourceType: 'Ops SOP',
      content: [
        'All Shopify, Amazon, WooCommerce, and TikTok Shop orders must be allocated to the regional primary warehouse whenever available stock covers 100% of line items.',
        'Regional cutoffs: US-EWR (Newark East) dispatches same-day until 17:30 EST; US-RNO (Reno West) until 16:30 PST; EU-RTM (Rotterdam) until 18:00 CET.',
        'If the regional facility is depleted, OpenClaw Smart Warehouse Router fails over to the highest-stock facility, provided incremental parcel freight does not exceed 18% of order GMV. EU destinations should default to DHL Express.',
      ].join('\n\n'),
      chunkCount: 1,
      updatedAt: now,
    },
    {
      id: 'doc-sop-procurement',
      title: 'Supplier Replenishment & Spend Escalation Policy',
      sourceType: 'Supplier Contract',
      content: [
        'SKUs with autoReorder enabled trigger replenishment when combined global stock drops at or below reorderPoint. Minimum order quantities (MOQ) must be honored: Kanso Precision 40 units (9d lead time, 97.8% SLA), Nordic Anodized 25 units (6d lead time, 95.4% SLA), Alpine Textile 30 units (11d lead time, 94.1% SLA), Meridian Burr 20 units (8d lead time, 98.2% SLA).',
        'Purchase Orders totaling $5,000 or less may auto-dispatch via Supplier EDI Dispatch. Orders exceeding $5,000 require either operator sign-off or Amazon Bedrock Supervisor review under the $10,000 supervisory ceiling.',
      ].join('\n\n'),
      chunkCount: 1,
      updatedAt: now,
    },
    {
      id: 'doc-sop-exceptions',
      title: 'E-Commerce Exception & Delay Recovery Playbook',
      sourceType: 'Ops SOP',
      content: [
        'Any Dispatched shipment with zero carrier scan movement for more than 24 hours transitions to Exception status via Exception & Delay Escalator.',
        'For high-priority Amazon and Shopify orders under $400, operators or Bedrock Supervisor may issue a replacement FedEx Priority or UPS Ground label from the primary regional hub while opening a carrier claim on the original tracking number.',
      ].join('\n\n'),
      chunkCount: 1,
      updatedAt: now,
    },
  ];
}

export function buildDefaultRagConfig(): RagChainConfig {
  return {
    autoIndexLiveLedger: true,
    autoRunOnExceptions: true,
    synthesisProvider: 'bedrock',
    bedrockAnalyticsModelId:
      process.env.BEDROCK_MODEL_ID || 'us.anthropic.claude-3-7-sonnet-20250219-v1:0',
    parallelConcurrency: 4,
    topK: 4,
    chunkSizeChars: 480,
  };
}

export function computeAnalytics(state: SupplyChainState): AnalyticsSnapshot {
  let totalRevenueUsd = 0;
  let totalShippingUsd = 0;
  let automatedCount = 0;

  const channels: SalesChannel[] = ['Shopify', 'Amazon', 'WooCommerce', 'TikTok Shop'];
  const channelMap = new Map<
    SalesChannel,
    {orders: number; revenueUsd: number; shippingUsd: number}
  >();
  for (const ch of channels) {
    channelMap.set(ch, {orders: 0, revenueUsd: 0, shippingUsd: 0});
  }

  for (const ord of state.orders) {
    totalRevenueUsd += ord.totalAmount;
    totalShippingUsd += ord.shippingCost;
    if (ord.automatedBySkill) automatedCount += 1;
    const entry = channelMap.get(ord.channel);
    if (entry) {
      entry.orders += 1;
      entry.revenueUsd += ord.totalAmount;
      entry.shippingUsd += ord.shippingCost;
    }
  }

  let grossInventoryCostUsd = 0;
  let grossInventoryRetailUsd = 0;

  const skuMarginRisk = state.skus.map((sku) => {
    const totalStock = Object.values(sku.stockByWarehouse).reduce((a, b) => a + b, 0);
    const costVal = totalStock * sku.unitCost;
    const retailVal = totalStock * sku.retailPrice;
    grossInventoryCostUsd += costVal;
    grossInventoryRetailUsd += retailVal;

    const marginPct =
      sku.retailPrice > 0
        ? Math.round(((sku.retailPrice - sku.unitCost) / sku.retailPrice) * 1000) / 10
        : 0;

    let riskLevel: 'Nominal' | 'Watch' | 'Critical' = 'Nominal';
    if (totalStock <= Math.round(sku.reorderPoint * 0.75)) {
      riskLevel = 'Critical';
    } else if (totalStock <= sku.reorderPoint) {
      riskLevel = 'Watch';
    }

    return {
      skuId: sku.id,
      sku: sku.sku,
      name: sku.name,
      totalStock,
      reorderPoint: sku.reorderPoint,
      marginPct,
      inventoryValueUsd: retailVal,
      riskLevel,
    };
  });

  const supplierPerformance = state.suppliers.map((sup) => {
    const openPoSpendUsd = state.purchaseOrders
      .filter(
        (po) =>
          po.supplierId === sup.id &&
          po.status !== 'Received' &&
          po.status !== 'Cancelled'
      )
      .reduce((acc, po) => acc + po.totalCost, 0);
    return {
      supplierId: sup.id,
      name: sup.name,
      onTimeRate: sup.onTimeRate,
      avgLeadTimeDays: sup.avgLeadTimeDays,
      openPoSpendUsd,
    };
  });

  return {
    totalRevenueUsd,
    totalShippingUsd: Math.round(totalShippingUsd * 100) / 100,
    grossInventoryCostUsd,
    grossInventoryRetailUsd,
    avgOrderValueUsd:
      state.orders.length > 0 ? Math.round(totalRevenueUsd / state.orders.length) : 0,
    automationCoveragePct:
      state.orders.length > 0
        ? Math.round((automatedCount / state.orders.length) * 100)
        : 100,
    channelBreakdown: channels.map((ch) => {
      const c = channelMap.get(ch)!;
      return {
        channel: ch,
        orders: c.orders,
        revenueUsd: c.revenueUsd,
        shippingUsd: Math.round(c.shippingUsd * 100) / 100,
        avgShipCostUsd:
          c.orders > 0 ? Math.round((c.shippingUsd / c.orders) * 100) / 100 : 0,
      };
    }),
    skuMarginRisk,
    supplierPerformance,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\-_.]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function splitTextIntoChunks(text: string, maxChars: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n{2,}/);
  const result: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    const p = para.trim();
    if (!p) continue;
    if (buffer && buffer.length + p.length + 2 > maxChars) {
      result.push(buffer.trim());
      buffer = p;
    } else {
      buffer = buffer ? `${buffer}\n\n${p}` : p;
    }
    while (buffer.length > maxChars) {
      const cut = buffer.lastIndexOf(' ', maxChars);
      const splitAt = cut > maxChars * 0.5 ? cut : maxChars;
      result.push(buffer.slice(0, splitAt).trim());
      buffer = buffer.slice(Math.max(0, splitAt - 60)).trim();
      if (result.length > 24) break;
    }
  }
  if (buffer.trim()) {
    result.push(buffer.trim());
  }
  return result;
}

export function rebuildRagIndex(state: SupplyChainState): void {
  const now = new Date().toISOString();
  const chunkSize = Math.max(240, Math.min(1000, state.ragConfig?.chunkSizeChars || 480));

  const ledgerLines = [
    'LIVE WAREHOUSE & SKU INVENTORY LEDGER:',
    ...state.skus.map((sku) => {
      const total = Object.values(sku.stockByWarehouse).reduce((a, b) => a + b, 0);
      const whDetail = state.warehouses
        .map((w) => `${w.code}=${sku.stockByWarehouse[w.id] ?? 0}`)
        .join(', ');
      return `${sku.sku} (${sku.name}): total=${total} units (${whDetail}), reorderPoint=${sku.reorderPoint}, reorderQty=${sku.reorderQty}, unitCost=$${sku.unitCost}, retail=$${sku.retailPrice}, autoReorder=${sku.autoReorder}.`;
    }),
    '',
    'LIVE E-COMMERCE ORDERS & EXCEPTIONS:',
    ...state.orders.map((o) => {
      const wh = state.warehouses.find((w) => w.id === o.assignedWarehouseId)?.code ?? 'Unassigned';
      const items = o.items.map((i) => `${i.qty}x ${i.sku}`).join(', ');
      return `${o.id} [${o.channel}] status=${o.status}, customer=${o.customerName} (${o.destinationCity}), warehouse=${wh}, carrier=${o.carrier ?? 'None'} ($${o.shippingCost}), total=$${o.totalAmount}, items=[${items}].`;
    }),
    '',
    'OPEN & RECENT PURCHASE ORDERS:',
    ...state.purchaseOrders.map(
      (po) =>
        `${po.id} [${po.status}] supplier=${po.supplierName}, hub=${po.warehouseId}, totalCost=$${po.totalCost}, source=${po.triggerSource}, eta=${po.expectedArrival}, items=${po.items.map((i) => `${i.qty}x ${i.sku}`).join(', ')}.`
    ),
  ].join('\n');

  const skillsText = state.skills
    .map(
      (s) =>
        `Skill ${s.name} (${s.slug}) [${s.enabled ? 'Enabled' : 'Paused'}] trigger="${s.triggerType}" runs=${s.runCount}: ${s.description}\n${s.skillManifest}`
    )
    .join('\n\n');

  const suppliersText = state.suppliers
    .map(
      (sup) =>
        `Supplier ${sup.name} (${sup.location}): EDI=${sup.ediEndpoint}, avgLeadTime=${sup.avgLeadTimeDays}d, onTimeSLA=${sup.onTimeRate}%, MOQ=${sup.moqUnits} units, terms=${sup.paymentTerms}.`
    )
    .join('\n\n');

  const persistentUserDocs = (state.ragDocuments || []).filter(
    (d) => d.sourceType === 'Ops SOP' || d.sourceType === 'Supplier Contract'
  );

  const virtualDocs: Array<{
    id: string;
    title: string;
    sourceType: RagSourceType;
    content: string;
  }> = [
    {
      id: 'doc-live-ledger',
      title: 'Live Supply Chain & Order Snapshot',
      sourceType: 'Live Ledger',
      content: ledgerLines,
    },
    {
      id: 'doc-openclaw-skills',
      title: 'OpenClaw Automation Skills Registry',
      sourceType: 'OpenClaw Skill',
      content: skillsText,
    },
    {
      id: 'doc-supplier-slas',
      title: 'Supplier EDI & Lead-Time Schedule',
      sourceType: 'Supplier Contract',
      content: suppliersText,
    },
  ];

  const allDocs: RagDocument[] = [];
  const allChunks: RagChunk[] = [];

  const combinedSource = [
    ...virtualDocs.map((v) => ({...v, updatedAt: now})),
    ...persistentUserDocs,
  ];

  for (const doc of combinedSource) {
    const pieces = splitTextIntoChunks(doc.content, chunkSize);
    pieces.forEach((piece, idx) => {
      allChunks.push({
        id: `${doc.id}-c${idx + 1}`,
        docId: doc.id,
        docTitle: doc.title,
        sourceType: doc.sourceType,
        text: piece,
        tokenCount: tokenize(piece).length,
      });
    });
    allDocs.push({
      id: doc.id,
      title: doc.title,
      sourceType: doc.sourceType,
      content: doc.content,
      chunkCount: pieces.length,
      updatedAt: doc.updatedAt || now,
    });
  }

  state.ragDocuments = allDocs;
  state.ragChunks = allChunks;
}

export function classifyAnalyticsIntent(query: string): string {
  const q = query.toLowerCase();
  if (/stock|inventory|reorder|sku|warehouse|shortage|deplet/.test(q)) {
    return 'Inventory & Replenishment';
  }
  if (/margin|revenue|shipping|freight|shopify|amazon|woocommerce|tiktok|channel|cost/.test(q)) {
    return 'Channel & Freight Economics';
  }
  if (/supplier|vendor|lead time|moq|po-|purchase order|edi|sla/.test(q)) {
    return 'Supplier SLA & Procurement';
  }
  if (/exception|delay|stall|carrier|route|reroute|ord-|tracking/.test(q)) {
    return 'Fulfillment & Exceptions';
  }
  return 'General Supply Operations';
}

export function retrieveTopChunks(
  chunks: RagChunk[],
  query: string,
  topK: number
): RagRetrievedHit[] {
  if (chunks.length === 0) return [];
  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) {
    return chunks.slice(0, topK).map((c) => ({
      chunkId: c.id,
      docTitle: c.docTitle,
      sourceType: c.sourceType,
      score: 0.5,
      excerpt: c.text.slice(0, 260),
    }));
  }

  const N = chunks.length;
  const avgLen =
    chunks.reduce((sum, c) => sum + Math.max(1, c.tokenCount), 0) / Math.max(1, N);
  const k1 = 1.4;
  const b = 0.75;

  const docFreq = new Map<string, number>();
  const tokenizedChunks = chunks.map((c) => {
    const tokens = tokenize(`${c.docTitle} ${c.text}`);
    const unique = new Set(tokens);
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
    return {chunk: c, tokens};
  });

  const scored = tokenizedChunks.map(({chunk, tokens}) => {
    const tf = new Map<string, number>();
    for (const t of tokens) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }
    const dl = Math.max(1, tokens.length);
    let score = 0;

    for (const qt of queryTerms) {
      const f = tf.get(qt) ?? 0;
      if (f === 0) continue;
      const df = docFreq.get(qt) ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const num = f * (k1 + 1);
      const den = f + k1 * (1 - b + (b * dl) / avgLen);
      score += idf * (num / den);
    }

    // Boost exact SKU, PO, or Order ID mentions
    const upperQuery = query.toUpperCase();
    const upperText = chunk.text.toUpperCase();
    const idMatches = upperQuery.match(/(CLW-[A-Z0-9-]+|PO-\d+-\d+|ORD-\d+)/g) ?? [];
    for (const code of idMatches) {
      if (upperText.includes(code)) {
        score += 3.5;
      }
    }

    return {chunk, score};
  });

  scored.sort((aItem, bItem) => bItem.score - aItem.score);
  const maxScore = Math.max(0.001, scored[0]?.score ?? 1);

  return scored.slice(0, topK).map((entry) => ({
    chunkId: entry.chunk.id,
    docTitle: entry.chunk.docTitle,
    sourceType: entry.chunk.sourceType,
    score: Math.min(0.99, Math.max(0.12, Math.round((entry.score / maxScore) * 100) / 100)),
    excerpt: entry.chunk.text.length > 260 ? `${entry.chunk.text.slice(0, 257)}...` : entry.chunk.text,
  }));
}

export async function synthesizeRagResponse(params: {
  state: SupplyChainState;
  query: string;
  intent: string;
  retrievedHits: RagRetrievedHit[];
  analytics: AnalyticsSnapshot;
}): Promise<{answer: string; recommendedAction: string; modelId: string}> {
  const {state, query, intent, retrievedHits, analytics} = params;
  const provider = state.ragConfig.synthesisProvider;

  const contextBlock = retrievedHits
    .map(
      (hit, i) =>
        `[Source ${i + 1}: ${hit.docTitle} (${hit.sourceType}, relevance=${hit.score})]\n${hit.excerpt}`
    )
    .join('\n\n');

  const prompt = [
    `Intent Classification: ${intent}`,
    `User / Trigger Query: ${query}`,
    '',
    `Live Analytics Metrics: ${JSON.stringify({
      totalRevenueUsd: analytics.totalRevenueUsd,
      totalShippingUsd: analytics.totalShippingUsd,
      avgOrderValueUsd: analytics.avgOrderValueUsd,
      automationCoveragePct: analytics.automationCoveragePct,
      channelBreakdown: analytics.channelBreakdown,
      criticalOrWatchSkus: analytics.skuMarginRisk.filter((s) => s.riskLevel !== 'Nominal'),
    })}`,
    '',
    'Retrieved RAG Corpus Context:',
    contextBlock,
    '',
    'Provide a concise, grounded analytical answer citing exact SKUs, PO numbers, channels, or warehouse codes from the retrieved context, and one concrete recommended OpenClaw action.',
  ].join('\n');

  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      const err = new Error(
        'GEMINI_API_KEY is not configured in Settings > Secrets. Add GEMINI_API_KEY or switch synthesis provider to Amazon Bedrock.'
      );
      (err as Error & {statusCode?: number}).statusCode = 412;
      throw err;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const modelId = 'gemini-4-hydrogen';
    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction:
          'You are the OpenClaw Supply Chain Analytics & RAG Agent. Answer strictly from the provided live metrics and retrieved RAG chunks. Never invent figures or SKUs.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answer: {
              type: Type.STRING,
              description: 'Grounded 2-4 sentence analytical response with exact numbers and citations.',
            },
            recommendedAction: {
              type: Type.STRING,
              description: 'Concrete next operational step for OpenClaw or the operator.',
            },
          },
          required: ['answer', 'recommendedAction'],
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as {answer?: string; recommendedAction?: string};
    return {
      answer: parsed.answer || 'Analytics synthesis completed.',
      recommendedAction: parsed.recommendedAction || 'Review OpenClaw queue.',
      modelId,
    };
  }

  // Amazon Bedrock synthesis
  const awsReady = Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );
  if (!awsReady) {
    const err = new Error(
      'Amazon Bedrock credentials (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) are not configured in server Secrets. Configure AWS credentials or switch provider to Gemini.'
    );
    (err as Error & {statusCode?: number}).statusCode = 412;
    throw err;
  }

  const region = process.env.AWS_REGION?.trim() || 'us-east-1';
  const modelId = state.ragConfig.bedrockAnalyticsModelId || state.supervisor.modelId;
  const client = new BedrockRuntimeClient({region});

  const command = new ConverseCommand({
    modelId,
    system: [
      {
        text: [
          'You are the OpenClaw Supply Chain Analytics & RAG Agent powered by Amazon Bedrock.',
          'Respond strictly with a single JSON object (no markdown fences):',
          '{"answer":"2-4 grounded sentences citing exact SKUs, POs, or channels","recommendedAction":"one concrete next OpenClaw action"}',
        ].join('\n'),
      },
    ],
    messages: [{role: 'user', content: [{text: prompt}]}],
    inferenceConfig: {maxTokens: 500, temperature: 0.1},
  });

  const resp = await client.send(command);
  const rawText =
    resp.output?.message?.content
      ?.map((b) => ('text' in b && b.text ? b.text : ''))
      .join('')
      .trim() || '';
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as {answer?: string; recommendedAction?: string};
  return {
    answer: parsed.answer || rawText || 'Bedrock RAG synthesis completed.',
    recommendedAction: parsed.recommendedAction || 'Review OpenClaw queue.',
    modelId,
  };
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const safeLimit = Math.max(1, Math.min(8, Math.floor(limit) || 1));
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function nextTask(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const poolSize = Math.min(safeLimit, items.length);
  await Promise.all(Array.from({length: poolSize}, () => nextTask()));
  return results;
}

export async function retrieveTopChunksParallel(
  chunks: RagChunk[],
  query: string,
  topK: number,
  concurrency = 4
): Promise<RagRetrievedHit[]> {
  if (chunks.length <= 6) {
    return retrieveTopChunks(chunks, query, topK);
  }
  const shardCount = Math.max(2, Math.min(concurrency, Math.ceil(chunks.length / 4)));
  const shardSize = Math.ceil(chunks.length / shardCount);
  const shards: RagChunk[][] = [];
  for (let i = 0; i < chunks.length; i += shardSize) {
    shards.push(chunks.slice(i, i + shardSize));
  }

  const shardHits = await runWithConcurrency(shards, shardCount, async (shard) =>
    retrieveTopChunks(shard, query, topK)
  );
  const merged = shardHits.flat().sort((aItem, bItem) => bItem.score - aItem.score);
  const seen = new Set<string>();
  const deduped: RagRetrievedHit[] = [];
  for (const hit of merged) {
    if (seen.has(hit.chunkId)) continue;
    seen.add(hit.chunkId);
    deduped.push(hit);
    if (deduped.length >= topK) break;
  }
  return deduped;
}

interface ParallelDomainSpec {
  workerId: string;
  domain: ParallelWorkerResult['domain'];
  ragQuery: string;
}

const PARALLEL_DOMAINS: ParallelDomainSpec[] = [
  {
    workerId: 'w-inventory',
    domain: 'Inventory & Stockout',
    ragQuery: 'SKU stock levels reorderPoint warehouse depletion autoReorder',
  },
  {
    workerId: 'w-channel',
    domain: 'Channel & Freight',
    ragQuery: 'Shopify Amazon WooCommerce TikTok shippingCost carrier rate GMV',
  },
  {
    workerId: 'w-supplier',
    domain: 'Supplier & Capital',
    ragQuery: 'Purchase Order supplier lead time MOQ SLA Pending Approval totalCost',
  },
  {
    workerId: 'w-fulfillment',
    domain: 'Fulfillment & SLA',
    ragQuery: 'Order Exception Queued carrier cutoff routing US-EWR US-RNO EU-RTM',
  },
];

export async function executeDeterministicParallelShards(
  state: SupplyChainState
): Promise<ParallelAnalyticsRun> {
  const runStart = Date.now();
  const concurrency = Math.max(1, Math.min(4, state.ragConfig.parallelConcurrency || 4));
  const analytics = computeAnalytics(state);

  const workers = await runWithConcurrency(PARALLEL_DOMAINS, concurrency, async (spec) => {
    const wStart = Date.now();
    const startOffsetMs = wStart - runStart;
    const hits = await retrieveTopChunksParallel(
      state.ragChunks,
      spec.ragQuery,
      state.ragConfig.topK,
      concurrency
    );

    let finding = '';
    let recommendedAction = '';

    if (spec.domain === 'Inventory & Stockout') {
      const risky = analytics.skuMarginRisk.filter((s) => s.riskLevel !== 'Nominal');
      const critical = risky.filter((s) => s.riskLevel === 'Critical');
      finding =
        risky.length === 0
          ? `All ${analytics.skuMarginRisk.length} SKUs hold nominal safety stock above reorder thresholds.`
          : `${risky.length} SKUs below reorder threshold (${critical.length} critical: ${critical.map((c) => `${c.sku} @ ${c.totalStock}/${c.reorderPoint}`).join(', ') || 'none'}).`;
      recommendedAction =
        risky.length > 0
          ? `Trigger Auto-Reorder Low Stock or expedite inbound POs for ${risky.map((r) => r.sku).join(', ')}.`
          : 'Maintain scheduled 15-minute reorder sweeps.';
    } else if (spec.domain === 'Channel & Freight') {
      const activeChannels = analytics.channelBreakdown.filter((c) => c.orders > 0);
      const highestShip = [...activeChannels].sort(
        (aItem, bItem) => bItem.avgShipCostUsd - aItem.avgShipCostUsd
      )[0];
      const shipPct =
        analytics.totalRevenueUsd > 0
          ? ((analytics.totalShippingUsd / analytics.totalRevenueUsd) * 100).toFixed(1)
          : '0.0';
      finding = `Processed $${analytics.totalRevenueUsd.toLocaleString()} GMV across ${activeChannels.length} channels with ${shipPct}% freight ratio${highestShip ? ` (highest avg label: ${highestShip.channel} at $${highestShip.avgShipCostUsd.toFixed(2)})` : ''}.`;
      recommendedAction = highestShip
        ? `Audit ${highestShip.channel} parcel carrier tiers against regional hub cutoffs.`
        : 'Monitor channel freight variance.';
    } else if (spec.domain === 'Supplier & Capital') {
      const pendingPos = state.purchaseOrders.filter((p) => p.status === 'Pending Approval');
      const openSpend = analytics.supplierPerformance.reduce((sum, s) => sum + s.openPoSpendUsd, 0);
      const lowestSla = [...analytics.supplierPerformance].sort(
        (aItem, bItem) => aItem.onTimeRate - bItem.onTimeRate
      )[0];
      finding = `$${openSpend.toLocaleString()} committed in open POs (${pendingPos.length} awaiting approval). Lowest vendor SLA: ${lowestSla?.name ?? 'N/A'} (${lowestSla?.onTimeRate ?? 0}% on-time, ${lowestSla?.avgLeadTimeDays ?? 0}d lead).`;
      recommendedAction =
        pendingPos.length > 0
          ? `Review ${pendingPos.map((p) => p.id).join(', ')} via Bedrock Supervisor or Supplier queue.`
          : 'Vendor capital exposure within policy.';
    } else {
      const exceptions = state.orders.filter(
        (o) => o.status === 'Exception' || o.status === 'Queued'
      );
      finding =
        exceptions.length === 0
          ? `100% of active orders routed with ${analytics.automationCoveragePct}% OpenClaw automation coverage.`
          : `${exceptions.length} orders need routing/recovery (${exceptions.map((o) => `${o.id} [${o.status}]`).join(', ')}).`;
      recommendedAction =
        exceptions.length > 0
          ? `Run Exception & Delay Escalator or Smart Warehouse Router on ${exceptions.map((o) => o.id).join(', ')}.`
          : 'All regional hubs meeting cutoff SLAs.';
    }

    const durationMs = Math.max(1, Date.now() - wStart);
    return {
      workerId: spec.workerId,
      domain: spec.domain,
      status: 'Completed' as const,
      modelId: 'parallel-bm25-shard-engine',
      retrievedChunkCount: hits.length,
      startOffsetMs,
      durationMs,
      finding,
      recommendedAction,
    };
  });

  const wallClockMs = Math.max(1, Date.now() - runStart);
  const sequentialEquivalentMs = workers.reduce((sum, w) => sum + w.durationMs, 0);
  const speedupFactor = Math.max(
    1,
    Math.round((sequentialEquivalentMs / wallClockMs) * 100) / 100
  );

  return {
    id: `par-${Date.now()}`,
    mode: 'Deterministic Parallel Shards',
    modelId: 'parallel-bm25-shard-engine',
    concurrency,
    wallClockMs,
    sequentialEquivalentMs,
    speedupFactor,
    workers,
    executiveSummary: `Executed ${workers.length} parallel operational & BM25 RAG shards across ${state.ragChunks.length} chunks in ${wallClockMs}ms.`,
    timestamp: new Date().toISOString(),
  };
}

export async function executeParallelBedrockAnalytics(
  state: SupplyChainState
): Promise<ParallelAnalyticsRun> {
  const awsReady = Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );
  if (!awsReady) {
    const err = new Error(
      'Amazon Bedrock credentials (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION) are not configured in server Secrets.'
    );
    (err as Error & {statusCode?: number}).statusCode = 412;
    throw err;
  }

  const runStart = Date.now();
  const region = process.env.AWS_REGION?.trim() || 'us-east-1';
  const modelId = state.ragConfig.bedrockAnalyticsModelId || state.supervisor.modelId;
  const concurrency = Math.max(1, Math.min(4, state.ragConfig.parallelConcurrency || 4));
  const analytics = computeAnalytics(state);
  const client = new BedrockRuntimeClient({region});

  const workers = await runWithConcurrency(PARALLEL_DOMAINS, concurrency, async (spec) => {
    const wStart = Date.now();
    const startOffsetMs = wStart - runStart;
    const hits = await retrieveTopChunksParallel(
      state.ragChunks,
      spec.ragQuery,
      state.ragConfig.topK,
      concurrency
    );

    let domainContext: unknown = {};
    if (spec.domain === 'Inventory & Stockout') {
      domainContext = {skuMarginRisk: analytics.skuMarginRisk, warehouses: state.warehouses};
    } else if (spec.domain === 'Channel & Freight') {
      domainContext = {
        totalRevenueUsd: analytics.totalRevenueUsd,
        totalShippingUsd: analytics.totalShippingUsd,
        channelBreakdown: analytics.channelBreakdown,
      };
    } else if (spec.domain === 'Supplier & Capital') {
      domainContext = {
        supplierPerformance: analytics.supplierPerformance,
        purchaseOrders: state.purchaseOrders,
      };
    } else {
      domainContext = {
        orders: state.orders,
        warehouses: state.warehouses,
        skills: state.skills.map((s) => ({slug: s.slug, enabled: s.enabled, runCount: s.runCount})),
      };
    }

    const prompt = [
      `Domain Shard: ${spec.domain}`,
      `Live Metrics Slice: ${JSON.stringify(domainContext)}`,
      `Retrieved RAG Context:\n${hits.map((h) => `[${h.docTitle} (${h.score})] ${h.excerpt}`).join('\n')}`,
      'Respond strictly with a single JSON object (no markdown fences):',
      '{"finding":"1-2 crisp analytical sentences with exact SKUs/IDs/numbers","recommendedAction":"1 concrete OpenClaw action"}',
    ].join('\n\n');

    try {
      const resp = await client.send(
        new ConverseCommand({
          modelId,
          system: [
            {
              text: `You are the ${spec.domain} parallel analytics worker for OpenClaw Supply Chain powered by Amazon Bedrock. Cite exact SKUs, POs, or orders from the provided snapshot.`,
            },
          ],
          messages: [{role: 'user', content: [{text: prompt}]}],
          inferenceConfig: {maxTokens: 280, temperature: 0.1},
        })
      );

      const rawText =
        resp.output?.message?.content
          ?.map((b) => ('text' in b && b.text ? b.text : ''))
          .join('')
          .trim() || '';
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {finding?: string; recommendedAction?: string};

      return {
        workerId: spec.workerId,
        domain: spec.domain,
        status: 'Completed' as const,
        modelId,
        retrievedChunkCount: hits.length,
        startOffsetMs,
        durationMs: Math.max(1, Date.now() - wStart),
        finding: parsed.finding || rawText || `${spec.domain} analysis completed.`,
        recommendedAction: parsed.recommendedAction || 'Review OpenClaw queue.',
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bedrock worker failed.';
      return {
        workerId: spec.workerId,
        domain: spec.domain,
        status: 'Failed' as const,
        modelId,
        retrievedChunkCount: hits.length,
        startOffsetMs,
        durationMs: Math.max(1, Date.now() - wStart),
        finding: 'Amazon Bedrock worker execution failed.',
        recommendedAction: 'Verify AWS Bedrock model access and region permissions.',
        error: message,
      };
    }
  });

  const wallClockMs = Math.max(1, Date.now() - runStart);
  const sequentialEquivalentMs = workers.reduce((sum, w) => sum + w.durationMs, 0);
  const speedupFactor = Math.max(
    1,
    Math.round((sequentialEquivalentMs / wallClockMs) * 100) / 100
  );
  const succeeded = workers.filter((w) => w.status === 'Completed').length;

  return {
    id: `par-${Date.now()}`,
    mode: 'Amazon Bedrock Parallel Fan-Out',
    modelId,
    concurrency,
    wallClockMs,
    sequentialEquivalentMs,
    speedupFactor,
    workers,
    executiveSummary: `${succeeded}/${workers.length} Amazon Bedrock analytics workers completed concurrently in ${wallClockMs}ms (${speedupFactor}x parallel speedup vs ${sequentialEquivalentMs}ms sequential).`,
    timestamp: new Date().toISOString(),
  };
}

