import {
  BarChart3,
  Boxes,
  Factory,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Workflow,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {AnalyticsRagView} from './components/AnalyticsRagView';
import {InventoryView} from './components/InventoryView';
import {OrdersView} from './components/OrdersView';
import {OverviewView} from './components/OverviewView';
import {SupervisorView} from './components/SupervisorView';
import {SuppliersView} from './components/SuppliersView';
import {WorkflowsView} from './components/WorkflowsView';
import type {
  OpenClawSkill,
  OrderStatus,
  RagChainConfig,
  RagRetrievedHit,
  RagSourceType,
  Region,
  SalesChannel,
  SupervisorConfig,
  SupervisorDecision,
  SupplyChainState,
} from './types/supply';

type NavTab =
  | 'overview'
  | 'orders'
  | 'inventory'
  | 'suppliers'
  | 'workflows'
  | 'supervisor'
  | 'analytics';

const NAV_ITEMS: Array<{id: NavTab; label: string; icon: typeof LayoutDashboard}> = [
  {id: 'overview', label: 'Overview', icon: LayoutDashboard},
  {id: 'orders', label: 'Orders & Channels', icon: ShoppingBag},
  {id: 'inventory', label: 'Inventory & SKUs', icon: Boxes},
  {id: 'suppliers', label: 'Suppliers & POs', icon: Factory},
  {id: 'workflows', label: 'OpenClaw Skills', icon: Workflow},
  {id: 'supervisor', label: 'Bedrock Supervisor', icon: ShieldCheck},
  {id: 'analytics', label: 'Analytics & RAG', icon: BarChart3},
];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Operations Overview',
  orders: 'E-Commerce Orders & Routing',
  inventory: 'Multi-Warehouse Inventory',
  suppliers: 'Suppliers & Purchase Orders',
  workflows: 'OpenClaw Automation Skills',
  supervisor: 'Amazon Bedrock Supervisor',
  analytics: 'OpenClaw Analytics & Automated RAG',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [state, setState] = useState<SupplyChainState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningCycle, setRunningCycle] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Failed to load supply chain state');
      const data = (await res.json()) as SupplyChainState;
      setState(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  function notify(msg: string) {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  async function handleRunCycle() {
    setRunningCycle(true);
    try {
      const res = await fetch('/api/automation/cycle', {method: 'POST'});
      if (!res.ok) throw new Error('Automation cycle failed');
      const data = (await res.json()) as {logs: Array<{summary: string}>; state: SupplyChainState};
      setState(data.state);
      notify(data.logs[0]?.summary ?? 'OpenClaw automation cycle completed.');
    } catch {
      notify('Unable to execute OpenClaw automation cycle.');
    } finally {
      setRunningCycle(false);
    }
  }

  async function handleCreateOrder(payload: {
    channel: SalesChannel;
    customerName: string;
    destinationRegion: Region;
    destinationCity: string;
    skuId: string;
    qty: number;
  }) {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Failed to ingest order');
    const data = (await res.json()) as {order: {id: string}; state: SupplyChainState};
    setState(data.state);
    notify(`Ingested ${data.order.id} and executed OpenClaw fulfillment pipeline.`);
  }

  async function handleUpdateOrderStatus(orderId: string, status: OrderStatus) {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({status}),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify(`Updated ${orderId} to ${status}.`);
  }

  async function handleAdjustStock(skuId: string, warehouseId: string, delta: number) {
    const res = await fetch(`/api/skus/${skuId}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({warehouseId, delta}),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
  }

  async function handleToggleAutoReorder(skuId: string, enabled: boolean) {
    const res = await fetch(`/api/skus/${skuId}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({autoReorder: enabled}),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
  }

  async function handleCreateSku(payload: {
    sku: string;
    name: string;
    category: string;
    unitCost: number;
    retailPrice: number;
    reorderPoint: number;
    reorderQty: number;
    supplierId: string;
    initialStock: number;
  }) {
    const res = await fetch('/api/skus', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify(`Added ${payload.sku.toUpperCase()} across all fulfillment hubs.`);
  }

  async function handleCreatePo(payload: {skuId: string; warehouseId: string; qty: number}) {
    const res = await fetch('/api/purchase-orders', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Created new Purchase Order.');
  }

  async function handlePoAction(
    poId: string,
    action: 'approve' | 'ship' | 'receive' | 'cancel'
  ) {
    const res = await fetch(`/api/purchase-orders/${poId}/action`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action}),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify(`Updated ${poId} (${action}).`);
  }

  async function handleRunSkill(skillId: string) {
    const res = await fetch(`/api/skills/${skillId}/run`, {method: 'POST'});
    if (!res.ok) return;
    const data = (await res.json()) as {logs: Array<{summary: string}>; state: SupplyChainState};
    setState(data.state);
    notify(data.logs[0]?.summary ?? 'Skill executed.');
  }

  async function handleUpdateSkill(skillId: string, patch: Partial<OpenClawSkill>) {
    const res = await fetch(`/api/skills/${skillId}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Saved OpenClaw skill configuration.');
  }

  async function handleResetDemo() {
    const res = await fetch('/api/reset', {method: 'POST'});
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Restored baseline supply chain workspace.');
  }

  async function handleUpdateSupervisorConfig(patch: Partial<SupervisorConfig>) {
    const res = await fetch('/api/supervisor/config', {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Saved Amazon Bedrock Supervisor policy.');
  }

  async function handleRunSupervisorReview(
    targetType: SupervisorDecision['targetType'],
    targetId?: string
  ): Promise<{ok: boolean; error?: string}> {
    const res = await fetch('/api/supervisor/review', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({targetType, targetId}),
    });
    const data = (await res.json()) as {
      error?: string;
      decision?: SupervisorDecision;
      state?: SupplyChainState;
    };
    if (data.state) {
      setState(data.state);
    }
    if (!res.ok) {
      return {ok: false, error: data.error || 'Amazon Bedrock review failed.'};
    }
    notify(`Bedrock Supervisor issued ${data.decision?.decision ?? 'verdict'} for ${data.decision?.targetId ?? targetType}.`);
    return {ok: true};
  }

  async function handleApplySupervisorDecision(decisionId: string) {
    const res = await fetch(`/api/supervisor/decisions/${decisionId}/apply`, {
      method: 'POST',
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Applied Bedrock Supervisor recommendation to OpenClaw.');
  }

  async function handleUpdateRagConfig(patch: Partial<RagChainConfig>) {
    const res = await fetch('/api/rag/config', {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Updated OpenClaw RAG pipeline configuration.');
  }

  async function handleReindexCorpus() {
    const res = await fetch('/api/rag/reindex', {method: 'POST'});
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify(`Indexed ${nextState.ragChunks.length} RAG chunks across ${nextState.ragDocuments.length} documents.`);
  }

  async function handleAddRagDocument(payload: {
    title: string;
    sourceType: RagSourceType;
    content: string;
  }) {
    const res = await fetch('/api/rag/documents', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify(`Added "${payload.title}" to the RAG corpus.`);
  }

  async function handleDeleteRagDocument(docId: string) {
    const res = await fetch(`/api/rag/documents/${docId}`, {method: 'DELETE'});
    if (!res.ok) return;
    const nextState = (await res.json()) as SupplyChainState;
    setState(nextState);
    notify('Removed document from RAG corpus.');
  }

  async function handleRunRagQuery(query: string): Promise<{
    ok: boolean;
    error?: string;
    intent?: string;
    retrievedHits?: RagRetrievedHit[];
  }> {
    const res = await fetch('/api/rag/query', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({query}),
    });
    const data = (await res.json()) as {
      error?: string;
      intent?: string;
      retrievedHits?: RagRetrievedHit[];
      state?: SupplyChainState;
    };
    if (data.state) {
      setState(data.state);
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || 'RAG query failed.',
        intent: data.intent,
        retrievedHits: data.retrievedHits,
      };
    }
    notify('OpenClaw Analytics Agent completed RAG synthesis.');
    return {ok: true};
  }

  async function handleRunParallelAnalytics(
    mode: 'bedrock' | 'deterministic'
  ): Promise<{ok: boolean; error?: string}> {
    const res = await fetch('/api/analytics/parallel', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({mode}),
    });
    const data = (await res.json()) as {
      error?: string;
      run?: {executiveSummary?: string};
      state?: SupplyChainState;
    };
    if (data.state) {
      setState(data.state);
    }
    if (!res.ok) {
      return {ok: false, error: data.error || 'Parallel analytics run failed.'};
    }
    notify(data.run?.executiveSummary || 'Parallel analytics completed.');
    return {ok: true};
  }

  const pendingApprovals =
    state?.purchaseOrders.filter((po) => po.status === 'Pending Approval').length ?? 0;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Single-Element Brand Wordmark */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
              OpenClaw Supply
            </span>
            <button
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 lg:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav aria-label="Primary Sidebar Navigation" className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'suppliers' && pendingApprovals > 0 && (
                    <span className="font-mono text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                      {pendingApprovals}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Operator Profile + Theme Switch */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/src/assets/images/avatar_ops_lead_1796530627668.jpg"
              alt="Maya Lin"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                Maya Lin
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Fulfillment Ops
              </div>
            </div>
          </div>

          <button
            onClick={() => setDarkMode((d) => !d)}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar with Contextual Breadcrumbs & Single Primary Action */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                OpenClaw Supply
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={handleRunCycle}
              disabled={runningCycle || !state}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{runningCycle ? 'Running Cycle...' : 'Run Automation Cycle'}</span>
            </button>
          </div>
        </header>

        {/* Action Feedback Banner */}
        {bannerMessage && (
          <div className="bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-6 py-2.5 text-xs font-medium flex items-center justify-between gap-4">
            <span>{bannerMessage}</span>
            <button
              onClick={() => setBannerMessage(null)}
              aria-label="Dismiss notification"
              className="opacity-75 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Viewport Workspace */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-6" aria-busy="true" aria-label="Loading supply chain data">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : error || !state ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {error ?? 'Supply chain state unavailable.'}
              </p>
              <button
                onClick={fetchState}
                className="px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  state={state}
                  runningCycle={runningCycle}
                  onRunCycle={handleRunCycle}
                  onNavigate={setActiveTab}
                  onApprovePo={(poId) => handlePoAction(poId, 'approve')}
                />
              )}
              {activeTab === 'orders' && (
                <OrdersView
                  state={state}
                  onCreateOrder={handleCreateOrder}
                  onUpdateStatus={handleUpdateOrderStatus}
                />
              )}
              {activeTab === 'inventory' && (
                <InventoryView
                  state={state}
                  onAdjustStock={handleAdjustStock}
                  onToggleAutoReorder={handleToggleAutoReorder}
                  onCreateSku={handleCreateSku}
                  onDraftPo={(skuId, warehouseId, qty) =>
                    handleCreatePo({skuId, warehouseId, qty})
                  }
                />
              )}
              {activeTab === 'suppliers' && (
                <SuppliersView
                  state={state}
                  onPoAction={handlePoAction}
                  onCreatePo={handleCreatePo}
                />
              )}
              {activeTab === 'workflows' && (
                <WorkflowsView
                  state={state}
                  runningCycle={runningCycle}
                  onRunCycle={handleRunCycle}
                  onRunSkill={handleRunSkill}
                  onUpdateSkill={handleUpdateSkill}
                  onResetDemo={handleResetDemo}
                />
              )}
              {activeTab === 'supervisor' && (
                <SupervisorView
                  state={state}
                  onUpdateConfig={handleUpdateSupervisorConfig}
                  onRunReview={handleRunSupervisorReview}
                  onApplyDecision={handleApplySupervisorDecision}
                />
              )}
              {activeTab === 'analytics' && (
                <AnalyticsRagView
                  state={state}
                  onUpdateRagConfig={handleUpdateRagConfig}
                  onReindexCorpus={handleReindexCorpus}
                  onAddDocument={handleAddRagDocument}
                  onDeleteDocument={handleDeleteRagDocument}
                  onRunRagQuery={handleRunRagQuery}
                  onRunParallelAnalytics={handleRunParallelAnalytics}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
