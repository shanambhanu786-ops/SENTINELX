import {ArrowRight, Play} from 'lucide-react';
import type {SupplyChainState} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface OverviewViewProps {
  state: SupplyChainState;
  runningCycle: boolean;
  onRunCycle: () => void;
  onNavigate: (
    tab: 'orders' | 'inventory' | 'suppliers' | 'workflows' | 'supervisor' | 'analytics'
  ) => void;
  onApprovePo: (poId: string) => void;
}

function formatTimeAgo(iso: string): string {
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function OverviewView({
  state,
  runningCycle,
  onRunCycle,
  onNavigate,
  onApprovePo,
}: OverviewViewProps) {
  const totalUnits = state.skus.reduce(
    (sum, sku) => sum + Object.values(sku.stockByWarehouse).reduce((a, b) => a + b, 0),
    0
  );

  const lowStockSkus = state.skus.filter((sku) => {
    const total = Object.values(sku.stockByWarehouse).reduce((a, b) => a + b, 0);
    return total <= sku.reorderPoint;
  });

  const activeOrders = state.orders.filter((o) => o.status !== 'Delivered');
  const attentionOrders = state.orders.filter(
    (o) => o.status === 'Queued' || o.status === 'Exception'
  );

  const openPos = state.purchaseOrders.filter(
    (po) => po.status !== 'Received' && po.status !== 'Cancelled'
  );
  const openPoSpend = openPos.reduce((sum, po) => sum + po.totalCost, 0);
  const pendingApprovalPos = openPos.filter((po) => po.status === 'Pending Approval');

  const totalAutomationRuns = state.skills.reduce((sum, s) => sum + s.runCount, 0);
  const activeSkillsCount = state.skills.filter((s) => s.enabled).length;

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section
        aria-label="Key Supply Chain Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active E-Commerce Orders
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {activeOrders.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {attentionOrders.length} requiring action · {state.orders.length} total orders
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Global On-Hand Units
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {totalUnits.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {lowStockSkus.length} SKUs below reorder point · 3 hubs
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Purchase Orders
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            ${openPoSpend.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {openPos.length} active POs · {pendingApprovalPos.length} awaiting sign-off
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            OpenClaw Skill Runs
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {totalAutomationRuns.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {activeSkillsCount} of {state.skills.length} workflows enabled
          </p>
        </div>
      </section>

      {/* Main 12-Column Asymmetric Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Fulfillment Queue + Warehouse Capacity */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent Storefront Orders
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automated warehouse allocation and carrier rate selection
                </p>
              </div>
              <button
                onClick={() => onNavigate('orders')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 transition-colors whitespace-nowrap shrink-0"
              >
                <span>View all orders</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Order</th>
                    <th className="py-2.5 px-3">Channel</th>
                    <th className="py-2.5 px-3">Hub</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {state.orders.slice(0, 5).map((order) => {
                    const wh = state.warehouses.find((w) => w.id === order.assignedWarehouseId);
                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                            {order.id}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {order.customerName} · {order.destinationCity}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {order.channel}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {wh ? wh.code : 'Unassigned'}
                        </td>
                        <td className="py-3 px-3">
                          <StatusLabel status={order.status} />
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          ${order.totalAmount.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Replenishment & Low-Stock Watchlist */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Warehouse Nodes & Replenishment
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Same-day carrier cutoff windows and pending supplier approvals
                </p>
              </div>
              <button
                onClick={() => onNavigate('suppliers')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Manage POs</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {state.warehouses.map((wh) => (
                <div key={wh.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs text-teal-700 dark:text-teal-400">
                        {wh.code}
                      </span>
                      <span className="truncate">{wh.name}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {wh.region} · Cutoff {wh.cutoffTime}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 w-40">
                    <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 dark:bg-teal-500 rounded-full"
                        style={{width: `${wh.capacityPct}%`}}
                      />
                    </div>
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums w-9 text-right">
                      {wh.capacityPct}%
                    </span>
                  </div>
                </div>
              ))}

              {pendingApprovalPos.length > 0 && (
                <div className="px-5 py-4 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pending Purchase Order Approvals
                  </p>
                  {pendingApprovalPos.map((po) => (
                    <div
                      key={po.id}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {po.id} · ${po.totalCost.toLocaleString()}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {po.supplierName} · {po.items.map((i) => `${i.qty}x ${i.sku}`).join(', ')}
                        </div>
                      </div>
                      <button
                        onClick={() => onApprovePo(po.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Approve & Dispatch
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right 5 Cols: OpenClaw Automation Execution Feed */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                OpenClaw Automation Log
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live skill executions across channels and suppliers
              </p>
            </div>
            <button
              onClick={onRunCycle}
              disabled={runningCycle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>{runningCycle ? 'Running...' : 'Run Cycle'}</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[520px] overflow-y-auto">
            {state.logs.slice(0, 10).map((log) => (
              <div key={log.id} className="px-5 py-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {log.skillName}
                  </span>
                  <StatusLabel status={log.outcome} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {log.summary}
                </p>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{log.trigger}</span>
                  <span aria-hidden="true">·</span>
                  <span>{log.affectedEntity}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimeAgo(log.timestamp)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <button
              onClick={() => onNavigate('supervisor')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>Bedrock Supervisor ({state.supervisorDecisions.length})</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              onClick={() => onNavigate('workflows')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Configure OpenClaw skills</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
