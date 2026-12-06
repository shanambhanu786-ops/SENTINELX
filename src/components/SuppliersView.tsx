import {Plus, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {POStatus, SupplyChainState} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface SuppliersViewProps {
  state: SupplyChainState;
  onPoAction: (poId: string, action: 'approve' | 'ship' | 'receive' | 'cancel') => Promise<void>;
  onCreatePo: (payload: {skuId: string; warehouseId: string; qty: number}) => Promise<void>;
}

const PO_TABS: Array<'All' | POStatus> = [
  'All',
  'Pending Approval',
  'Dispatched',
  'In Transit',
  'Received',
];

export function SuppliersView({state, onPoAction, onCreatePo}: SuppliersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | POStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [skuId, setSkuId] = useState(state.skus[0]?.id ?? '');
  const [warehouseId, setWarehouseId] = useState(state.warehouses[0]?.id ?? 'wh-ewr');
  const [qty, setQty] = useState(80);

  const filteredPos = useMemo(() => {
    if (statusFilter === 'All') return state.purchaseOrders;
    return state.purchaseOrders.filter((po) => po.status === statusFilter);
  }, [state.purchaseOrders, statusFilter]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!skuId || !warehouseId) return;
    setSubmitting(true);
    try {
      await onCreatePo({skuId, warehouseId, qty: Math.max(1, Number(qty))});
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Purchase Orders Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mr-2">
              Purchase Orders
            </h2>
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto"
              role="group"
              aria-label="Filter purchase orders"
            >
              {PO_TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Purchase Order</span>
          </button>
        </div>

        {filteredPos.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No purchase orders match the selected lifecycle stage.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">PO Number</th>
                  <th className="py-3 px-3">Supplier</th>
                  <th className="py-3 px-3">Target Hub</th>
                  <th className="py-3 px-3">Items</th>
                  <th className="py-3 px-3">ETA</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Total Cost</th>
                  <th className="py-3 px-5 text-right">Workflow Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredPos.map((po) => {
                  const wh = state.warehouses.find((w) => w.id === po.warehouseId);
                  return (
                    <tr
                      key={po.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {po.id}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {po.triggerSource}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {po.supplierName}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {wh?.code ?? po.warehouseId}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                        {po.items.map((item) => (
                          <div key={item.skuId} className="whitespace-nowrap">
                            <span className="font-mono">{item.qty}x</span> {item.sku}
                          </div>
                        ))}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {po.expectedArrival}
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel status={po.status} />
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        ${po.totalCost.toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {po.status === 'Pending Approval' && (
                          <button
                            onClick={() => onPoAction(po.id, 'approve')}
                            className="px-2.5 py-1 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            Approve & Dispatch
                          </button>
                        )}
                        {po.status === 'Dispatched' && (
                          <button
                            onClick={() => onPoAction(po.id, 'ship')}
                            className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            Mark In Transit
                          </button>
                        )}
                        {po.status === 'In Transit' && (
                          <button
                            onClick={() => onPoAction(po.id, 'receive')}
                            className="px-2.5 py-1 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            Receive Into Stock
                          </button>
                        )}
                        {(po.status === 'Received' || po.status === 'Cancelled') && (
                          <span className="text-xs text-slate-400">Completed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Supplier EDI Endpoints Directory */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Supplier EDI Directory
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automated purchase order webhook endpoints and SLA benchmarks
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Supplier</th>
                <th className="py-3 px-3">EDI Webhook Endpoint</th>
                <th className="py-3 px-3 text-right">Lead Time</th>
                <th className="py-3 px-3 text-right">On-Time SLA</th>
                <th className="py-3 px-3 text-right">MOQ</th>
                <th className="py-3 px-5 text-right">Terms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {state.suppliers.map((sup) => (
                <tr
                  key={sup.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3 px-5">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {sup.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {sup.location} · {sup.contactEmail}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {sup.ediEndpoint}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                    {sup.avgLeadTimeDays}d
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {sup.onTimeRate.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                    {sup.moqUnits} units
                  </td>
                  <td className="py-3 px-5 text-right text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {sup.paymentTerms}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* New Purchase Order Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-po-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3
                  id="create-po-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Create Purchase Order
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Routes replenishment order to the SKU&apos;s designated vendor
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Product SKU
                </label>
                <select
                  value={skuId}
                  onChange={(e) => setSkuId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {state.skus.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sku} — {s.name} (${s.unitCost}/unit)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Destination Warehouse
                  </label>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {state.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Order Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Creating...' : 'Submit Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
