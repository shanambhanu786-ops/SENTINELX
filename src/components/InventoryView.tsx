import {Minus, Plus, Search, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {SupplyChainState} from '../types/supply';
import {SkuThumbnail} from './SkuThumbnail';
import {StatusLabel} from './StatusLabel';

interface InventoryViewProps {
  state: SupplyChainState;
  onAdjustStock: (skuId: string, warehouseId: string, delta: number) => Promise<void>;
  onToggleAutoReorder: (skuId: string, enabled: boolean) => Promise<void>;
  onCreateSku: (payload: {
    sku: string;
    name: string;
    category: string;
    unitCost: number;
    retailPrice: number;
    reorderPoint: number;
    reorderQty: number;
    supplierId: string;
    initialStock: number;
  }) => Promise<void>;
  onDraftPo: (skuId: string, warehouseId: string, qty: number) => Promise<void>;
}

export function InventoryView({
  state,
  onAdjustStock,
  onToggleAutoReorder,
  onCreateSku,
  onDraftPo,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<'all' | 'low' | 'auto'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [skuCode, setSkuCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Coffee Equipment');
  const [unitCost, setUnitCost] = useState(45);
  const [retailPrice, setRetailPrice] = useState(125);
  const [reorderPoint, setReorderPoint] = useState(60);
  const [reorderQty, setReorderQty] = useState(90);
  const [supplierId, setSupplierId] = useState(state.suppliers[0]?.id ?? '');
  const [initialStock, setInitialStock] = useState(120);

  const filteredSkus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.skus.filter((item) => {
      const total = Object.values(item.stockByWarehouse).reduce((a, b) => a + b, 0);
      if (healthFilter === 'low' && total > item.reorderPoint) return false;
      if (healthFilter === 'auto' && !item.autoReorder) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [state.skus, search, healthFilter]);

  async function handleAddSku(e: React.FormEvent) {
    e.preventDefault();
    if (!skuCode.trim() || !name.trim()) return;
    setSubmitting(true);
    try {
      await onCreateSku({
        sku: skuCode.trim(),
        name: name.trim(),
        category,
        unitCost: Number(unitCost),
        retailPrice: Number(retailPrice),
        reorderPoint: Number(reorderPoint),
        reorderQty: Number(reorderQty),
        supplierId,
        initialStock: Number(initialStock),
      });
      setSkuCode('');
      setName('');
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter SKU code, product, category..."
              aria-label="Filter inventory SKUs"
              className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 w-64"
            />
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
            role="group"
            aria-label="Filter inventory health"
          >
            {[
              {id: 'all', label: 'All SKUs'},
              {id: 'low', label: 'Below Reorder'},
              {id: 'auto', label: 'Auto-Reorder'},
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setHealthFilter(tab.id as 'all' | 'low' | 'auto')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  healthFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add SKU</span>
        </button>
      </div>

      {/* Multi-Warehouse Inventory Grid */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredSkus.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No matching SKUs found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust your search filter or add a new SKU to the warehouse ledger.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Product & SKU</th>
                  {state.warehouses.map((wh) => (
                    <th key={wh.id} className="py-3 px-3 text-right font-mono">
                      {wh.code}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right">Total / Threshold</th>
                  <th className="py-3 px-3">Stock State</th>
                  <th className="py-3 px-3">Auto-Reorder</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredSkus.map((sku) => {
                  const total = Object.values(sku.stockByWarehouse).reduce((a, b) => a + b, 0);
                  const isLow = total <= sku.reorderPoint;
                  const lowestWh = state.warehouses.reduce((prev, curr) =>
                    (sku.stockByWarehouse[curr.id] ?? 0) < (sku.stockByWarehouse[prev.id] ?? 0)
                      ? curr
                      : prev
                  );

                  return (
                    <tr
                      key={sku.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <SkuThumbnail src={sku.imageUrl} alt={sku.name} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                              {sku.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              {sku.sku} · ${sku.unitCost} cost / ${sku.retailPrice} retail
                            </div>
                          </div>
                        </div>
                      </td>

                      {state.warehouses.map((wh) => {
                        const qty = sku.stockByWarehouse[wh.id] ?? 0;
                        return (
                          <td key={wh.id} className="py-3 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => onAdjustStock(sku.id, wh.id, -15)}
                                title={`Deduct 15 units from ${wh.code}`}
                                aria-label={`Deduct 15 units from ${sku.sku} at ${wh.code}`}
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums w-8 text-right">
                                {qty}
                              </span>
                              <button
                                onClick={() => onAdjustStock(sku.id, wh.id, 15)}
                                title={`Add 15 units to ${wh.code}`}
                                aria-label={`Add 15 units to ${sku.sku} at ${wh.code}`}
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {total}
                        </span>
                        <span className="text-slate-400"> / {sku.reorderPoint}</span>
                      </td>

                      <td className="py-3 px-3">
                        <StatusLabel status={isLow ? 'Queued' : 'Active'} />
                      </td>

                      <td className="py-3 px-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={sku.autoReorder}
                          onClick={() => onToggleAutoReorder(sku.id, !sku.autoReorder)}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                            sku.autoReorder
                              ? 'bg-teal-700 dark:bg-teal-600'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              sku.autoReorder ? 'translate-x-4.5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </td>

                      <td className="py-3 px-5 text-right">
                        <button
                          onClick={() => onDraftPo(sku.id, lowestWh.id, sku.reorderQty)}
                          className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          Draft PO ({lowestWh.code})
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add SKU Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-sku-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3
                  id="add-sku-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Add Catalog SKU
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Registers SKU across US-EWR, US-RNO, and EU-RTM with OpenClaw threshold monitoring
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

            <form onSubmit={handleAddSku} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    SKU Code
                  </label>
                  <input
                    type="text"
                    required
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value)}
                    placeholder="CLW-MUG-08"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Double-Wall Ceramic Tasting Tumbler"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Unit Cost ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={unitCost}
                    onChange={(e) => setUnitCost(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Retail ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={retailPrice}
                    onChange={(e) => setRetailPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Reorder At
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={reorderPoint}
                    onChange={(e) => setReorderPoint(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Initial Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={initialStock}
                    onChange={(e) => setInitialStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Primary Supplier
                  </label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {state.suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name} ({sup.location})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Auto-Reorder Batch Qty
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={reorderQty}
                    onChange={(e) => setReorderQty(Number(e.target.value))}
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
                  {submitting ? 'Saving...' : 'Create SKU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
