import {Cpu, Database, FilePlus2, Play, RefreshCw, Search, Trash2, X} from 'lucide-react';
import {useState} from 'react';
import type {
  RagChainConfig,
  RagRetrievedHit,
  RagSourceType,
  SupplyChainState,
} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface AnalyticsRagViewProps {
  state: SupplyChainState;
  onUpdateRagConfig: (patch: Partial<RagChainConfig>) => Promise<void>;
  onReindexCorpus: () => Promise<void>;
  onAddDocument: (payload: {
    title: string;
    sourceType: RagSourceType;
    content: string;
  }) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onRunRagQuery: (query: string) => Promise<{
    ok: boolean;
    error?: string;
    intent?: string;
    retrievedHits?: RagRetrievedHit[];
  }>;
  onRunParallelAnalytics: (mode: 'bedrock' | 'deterministic') => Promise<{
    ok: boolean;
    error?: string;
  }>;
}

const BEDROCK_ANALYTICS_MODELS = [
  {id: 'us.anthropic.claude-3-7-sonnet-20250219-v1:0', label: 'Claude 3.7 Sonnet (Bedrock)'},
  {id: 'us.anthropic.claude-3-5-haiku-20241022-v1:0', label: 'Claude 3.5 Haiku (Bedrock)'},
  {id: 'amazon.nova-pro-v1:0', label: 'Amazon Nova Pro'},
  {id: 'amazon.nova-lite-v1:0', label: 'Amazon Nova Lite'},
  {id: 'us.meta.llama3-3-70b-instruct-v1:0', label: 'Meta Llama 3.3 70B Instruct'},
];

const PRESET_QUERIES = [
  'Which SKUs are at stockout risk and what replenishment POs are pending?',
  'Compare shipping cost efficiency across Shopify, Amazon, WooCommerce, and TikTok Shop.',
  'How should OpenClaw resolve stalled order ORD-90418 under our exception playbook?',
];

export function AnalyticsRagView({
  state,
  onUpdateRagConfig,
  onReindexCorpus,
  onAddDocument,
  onDeleteDocument,
  onRunRagQuery,
  onRunParallelAnalytics,
}: AnalyticsRagViewProps) {
  const analytics = state.analytics;
  const {ragConfig, ragDocuments, ragChunks, ragRuns, parallelRuns, bedrockStatus} = state;

  const [query, setQuery] = useState('');
  const [runningQuery, setRunningQuery] = useState(false);
  const [runningParallel, setRunningParallel] = useState<'bedrock' | 'deterministic' | null>(null);
  const [parallelError, setParallelError] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [fallbackPreview, setFallbackPreview] = useState<{
    intent: string;
    hits: RagRetrievedHit[];
  } | null>(null);

  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docSourceType, setDocSourceType] = useState<RagSourceType>('Ops SOP');
  const [docContent, setDocContent] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);

  const shipRatioPct =
    analytics && analytics.totalRevenueUsd > 0
      ? ((analytics.totalShippingUsd / analytics.totalRevenueUsd) * 100).toFixed(1)
      : '0.0';

  async function submitRagQuery(textToRun: string) {
    const clean = textToRun.trim();
    if (!clean) return;
    setQuery(clean);
    setRunningQuery(true);
    setQueryError(null);
    setFallbackPreview(null);
    try {
      const res = await onRunRagQuery(clean);
      if (!res.ok) {
        setQueryError(res.error || 'RAG Chain execution failed.');
        if (res.retrievedHits && res.retrievedHits.length > 0) {
          setFallbackPreview({
            intent: res.intent || 'Supply Operations',
            hits: res.retrievedHits,
          });
        }
      }
    } finally {
      setRunningQuery(false);
    }
  }

  async function handleReindex() {
    setReindexing(true);
    try {
      await onReindexCorpus();
    } finally {
      setReindexing(false);
    }
  }

  async function handleAddDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) return;
    setSavingDoc(true);
    try {
      await onAddDocument({
        title: docTitle.trim(),
        sourceType: docSourceType,
        content: docContent.trim(),
      });
      setDocTitle('');
      setDocContent('');
      setDocModalOpen(false);
    } finally {
      setSavingDoc(false);
    }
  }

  const providerReady =
    ragConfig.synthesisProvider === 'gemini'
      ? Boolean(bedrockStatus?.geminiConfigured)
      : Boolean(bedrockStatus?.configured);

  async function triggerParallel(mode: 'bedrock' | 'deterministic') {
    setRunningParallel(mode);
    setParallelError(null);
    try {
      const res = await onRunParallelAnalytics(mode);
      if (!res.ok && res.error) {
        setParallelError(res.error);
      }
    } finally {
      setRunningParallel(null);
    }
  }

  const latestParallel = parallelRuns[0] ?? null;

  return (
    <div className="space-y-6">
      {/* 4-Column Analytics KPI Strip */}
      <section
        aria-label="Supply Chain Analytics Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Storefront GMV
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            ${(analytics?.totalRevenueUsd ?? 0).toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            ${analytics?.avgOrderValueUsd ?? 0} avg order · {analytics?.automationCoveragePct ?? 0}% automated
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Parcel Freight Spend
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            ${(analytics?.totalShippingUsd ?? 0).toFixed(2)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {shipRatioPct}% of gross order revenue
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inventory Retail Value
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            ${(analytics?.grossInventoryRetailUsd ?? 0).toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            ${(analytics?.grossInventoryCostUsd ?? 0).toLocaleString()} landed cost basis
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Indexed RAG Corpus
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {ragChunks.length} chunks
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ragDocuments.length} documents · {ragRuns.length} chain runs
          </p>
        </div>
      </section>

      {/* Channel Economics & SKU Margin/Risk Grids */}
      {analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Channel Unit Economics
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Order revenue vs. parcel label spend by storefront
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Channel</th>
                    <th className="py-2.5 px-3 text-right">Orders</th>
                    <th className="py-2.5 px-3 text-right">GMV</th>
                    <th className="py-2.5 px-5 text-right">Avg Ship</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {analytics.channelBreakdown.map((row) => (
                    <tr
                      key={row.channel}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                        {row.channel}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.orders}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        ${row.revenueUsd.toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        ${row.avgShipCostUsd.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                SKU Margin & Replenishment Risk
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live inventory depth vs. safety reorder thresholds
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">SKU</th>
                    <th className="py-2.5 px-3 text-right">Stock / Threshold</th>
                    <th className="py-2.5 px-3 text-right">Gross Margin</th>
                    <th className="py-2.5 px-3 text-right">Retail Value</th>
                    <th className="py-2.5 px-5 text-right">Risk State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {analytics.skuMarginRisk.map((row) => (
                    <tr
                      key={row.skuId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {row.sku}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {row.name}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.totalStock} / {row.reorderPoint}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.marginPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        ${row.inventoryValueUsd.toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <StatusLabel status={row.riskLevel} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Parallel Computation & Amazon Bedrock Analytics Fan-Out */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Cpu className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Parallel Computation & Amazon Bedrock Analytics
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Concurrent multi-shard BM25 retrieval and parallel Amazon Bedrock worker fan-out · Region {bedrockStatus?.region ?? 'us-east-1'} ({bedrockStatus?.configured ? 'Bedrock Ready' : 'Bedrock Credentials Unset'})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              value={ragConfig.bedrockAnalyticsModelId}
              onChange={(e) =>
                onUpdateRagConfig({bedrockAnalyticsModelId: e.target.value})
              }
              aria-label="Amazon Bedrock Analytics Model"
              className="px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
            >
              {BEDROCK_ANALYTICS_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              value={ragConfig.parallelConcurrency}
              onChange={(e) =>
                onUpdateRagConfig({parallelConcurrency: Number(e.target.value)})
              }
              aria-label="Parallel Worker Concurrency"
              className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value={2}>2 Parallel Workers</option>
              <option value={3}>3 Parallel Workers</option>
              <option value={4}>4 Parallel Workers</option>
            </select>

            <button
              onClick={() => triggerParallel('deterministic')}
              disabled={runningParallel !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {runningParallel === 'deterministic' ? 'Computing...' : 'Run Parallel Shards'}
              </span>
            </button>

            <button
              onClick={() => triggerParallel('bedrock')}
              disabled={runningParallel !== null}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {runningParallel === 'bedrock'
                  ? 'Running Bedrock Fan-Out...'
                  : 'Run Parallel Bedrock'}
              </span>
            </button>
          </div>
        </div>

        {parallelError && (
          <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
            {parallelError}
          </div>
        )}

        {!latestParallel ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No parallel analytics runs executed yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Run 4 concurrent domain workers (Inventory, Channel Freight, Supplier Capital, and
              Fulfillment SLA) using Parallel Shards or Amazon Bedrock Fan-Out.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {latestParallel.mode}
                </span>{' '}
                · <span className="font-mono">{latestParallel.modelId}</span>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {latestParallel.executiveSummary}
                </div>
              </div>
              <div className="flex items-center gap-5 font-mono text-xs tabular-nums shrink-0">
                <div>
                  <span className="text-slate-400">Wall:</span>{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {latestParallel.wallClockMs}ms
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Sequential:</span>{' '}
                  <span className="text-slate-700 dark:text-slate-300">
                    {latestParallel.sequentialEquivalentMs}ms
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Speedup:</span>{' '}
                  <span className="font-semibold text-teal-700 dark:text-teal-400">
                    {latestParallel.speedupFactor.toFixed(2)}x
                  </span>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {latestParallel.workers.map((w) => {
                const denom = Math.max(1, latestParallel.wallClockMs);
                const leftPct = Math.min(92, Math.round((w.startOffsetMs / denom) * 100));
                const widthPct = Math.max(6, Math.min(100 - leftPct, Math.round((w.durationMs / denom) * 100)));
                return (
                  <div key={w.workerId} className="px-5 py-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {w.domain}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          +{w.startOffsetMs}ms · {w.durationMs}ms · {w.retrievedChunkCount} chunks
                        </span>
                      </div>
                      <StatusLabel status={w.status === 'Completed' ? 'Success' : 'Flagged'} />
                    </div>

                    {/* Parallel Execution Timeline Bar */}
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full relative overflow-hidden">
                      <div
                        className={`h-full rounded-full absolute top-0 ${
                          w.status === 'Completed'
                            ? 'bg-teal-600 dark:bg-teal-500'
                            : 'bg-red-600 dark:bg-red-500'
                        }`}
                        style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                      />
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {w.finding}
                    </p>
                    <p className="text-xs text-teal-800 dark:text-teal-300 font-medium">
                      Action: {w.recommendedAction}
                      {w.error ? ` (${w.error})` : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Automated RAG Chain & Knowledge Base Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Analytics Agent & RAG Chain Runner */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                OpenClaw Analytics Agent & RAG Chain
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                BM25 retrieval over live ledger + SOPs with grounded synthesis ({providerReady ? 'Provider Ready' : 'Provider Key Required'})
              </p>
            </div>

            <select
              value={ragConfig.synthesisProvider}
              onChange={(e) =>
                onUpdateRagConfig({
                  synthesisProvider: e.target.value as 'gemini' | 'bedrock',
                })
              }
              aria-label="RAG Synthesis Provider"
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 shrink-0"
            >
              <option value="gemini">Gemini 4 Hydrogen (Server)</option>
              <option value="bedrock">Amazon Bedrock (Converse)</option>
            </select>
          </div>

          <div className="p-5 space-y-4 border-b border-slate-200 dark:border-slate-800">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitRagQuery(query);
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Query inventory risk, channel margin, supplier SLAs, or SOPs..."
                  aria-label="OpenClaw RAG Analytics Query"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                />
              </div>
              <button
                type="submit"
                disabled={runningQuery || !query.trim()}
                className="px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {runningQuery ? 'Running RAG Chain...' : 'Run RAG Query'}
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              {PRESET_QUERIES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => submitRagQuery(preset)}
                  className="px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md transition-colors text-left"
                >
                  {preset}
                </button>
              ))}
            </div>

            {queryError && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-medium">{queryError}</p>
                {fallbackPreview && (
                  <div className="pt-2 border-t border-amber-200/70 dark:border-amber-900/70 space-y-1.5">
                    <p className="font-mono text-xs text-amber-800 dark:text-amber-300">
                      Intent: {fallbackPreview.intent} · Retrieved {fallbackPreview.hits.length} chunks
                    </p>
                    {fallbackPreview.hits.map((hit) => (
                      <div key={hit.chunkId} className="text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-mono font-medium">
                          [{hit.score.toFixed(2)}] {hit.docTitle}
                        </span>
                        : {hit.excerpt}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RAG Execution Traces */}
          {ragRuns.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No RAG analytics briefs generated yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Run a query above or trigger an OpenClaw Heartbeat Cycle with Automated Exception
                Hooks enabled to produce grounded supply chain briefs.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {ragRuns.map((run) => (
                <div key={run.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {run.intent} · {run.trigger} · {run.modelId} · {run.latencyMs}ms
                    </div>
                    <StatusLabel status="Success" />
                  </div>

                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Query: {run.query}
                  </p>
                  <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                    {run.answer}
                  </p>
                  <p className="text-xs text-teal-800 dark:text-teal-300 font-medium">
                    Recommended Action: {run.recommendedAction}
                  </p>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Retrieved Context Chunks ({run.retrievedHits.length})
                    </p>
                    {run.retrievedHits.map((hit) => (
                      <div
                        key={hit.chunkId}
                        className="text-xs text-slate-600 dark:text-slate-400 leading-snug"
                      >
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          [{hit.score.toFixed(2)}] {hit.docTitle} ({hit.sourceType})
                        </span>{' '}
                        — {hit.excerpt}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right 5 Cols: Automated RAG Chain Pipeline Settings & Corpus */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Database
                  className="w-4 h-4 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  RAG Pipeline Automation
                </h3>
              </div>

              <button
                onClick={handleReindex}
                disabled={reindexing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{reindexing ? 'Indexing...' : 'Re-index Corpus'}</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Auto-index live ledger on mutations
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Re-chunks SKUs, orders, and POs whenever state changes
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ragConfig.autoIndexLiveLedger}
                  onClick={() =>
                    onUpdateRagConfig({
                      autoIndexLiveLedger: !ragConfig.autoIndexLiveLedger,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    ragConfig.autoIndexLiveLedger
                      ? 'bg-teal-700 dark:bg-teal-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      ragConfig.autoIndexLiveLedger ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Auto-run RAG brief on exceptions
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Generates grounded mitigation brief on stalled orders or PO alerts
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ragConfig.autoRunOnExceptions}
                  onClick={() =>
                    onUpdateRagConfig({
                      autoRunOnExceptions: !ragConfig.autoRunOnExceptions,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    ragConfig.autoRunOnExceptions
                      ? 'bg-teal-700 dark:bg-teal-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      ragConfig.autoRunOnExceptions ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label
                  htmlFor="rag-topk-select"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Retrieved Top-K Chunks
                </label>
                <select
                  id="rag-topk-select"
                  value={ragConfig.topK}
                  onChange={(e) => onUpdateRagConfig({topK: Number(e.target.value)})}
                  className="px-2.5 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option value={3}>3 chunks</option>
                  <option value={4}>4 chunks</option>
                  <option value={6}>6 chunks</option>
                  <option value={8}>8 chunks</option>
                </select>
              </div>
            </div>
          </section>

          {/* Knowledge Base Documents */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Knowledge Corpus ({ragDocuments.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Live ledger snapshots, SKILL.md manifests, and Ops SOPs
                </p>
              </div>
              <button
                onClick={() => setDocModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add SOP</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-96 overflow-y-auto">
              {ragDocuments.map((doc) => {
                const removable = doc.id.startsWith('doc-user-');
                return (
                  <div
                    key={doc.id}
                    className="px-5 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {doc.title}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {doc.sourceType} · {doc.chunkCount} chunks
                      </div>
                    </div>
                    {removable && (
                      <button
                        onClick={() => onDeleteDocument(doc.id)}
                        aria-label={`Delete ${doc.title}`}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Add SOP / Supplier Contract Document Modal */}
      {docModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-sop-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3
                  id="add-sop-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Ingest Knowledge Base Document
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automatically chunked and indexed into the OpenClaw RAG retrieval pipeline
                </p>
              </div>
              <button
                onClick={() => setDocModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddDoc} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Document Title
                  </label>
                  <input
                    type="text"
                    required
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="e.g. Q4 Holiday Peak Carrier Surcharge Policy"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Source Type
                  </label>
                  <select
                    value={docSourceType}
                    onChange={(e) => setDocSourceType(e.target.value as RagSourceType)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="Ops SOP">Ops SOP</option>
                    <option value="Supplier Contract">Supplier Contract</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Policy / Contract Content
                </label>
                <textarea
                  rows={6}
                  required
                  value={docContent}
                  onChange={(e) => setDocContent(e.target.value)}
                  placeholder="Paste carrier rate rules, customs thresholds, or supplier SLA terms..."
                  className="w-full p-3 text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDocModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {savingDoc ? 'Indexing...' : 'Index into RAG'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
