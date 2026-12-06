import {Plus, Search, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  OrderStatus,
  Region,
  SalesChannel,
  SupplyChainState,
} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface OrdersViewProps {
  state: SupplyChainState;
  onCreateOrder: (payload: {
    channel: SalesChannel;
    customerName: string;
    destinationRegion: Region;
    destinationCity: string;
    skuId: string;
    qty: number;
  }) => Promise<void>;
  onUpdateStatus: (orderId: string, status: OrderStatus) => Promise<void>;
}

const CHANNELS: Array<'All' | SalesChannel> = [
  'All',
  'Shopify',
  'Amazon',
  'WooCommerce',
  'TikTok Shop',
];

const STATUS_FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Queued',
  'Dispatched',
  'In Transit',
  'Delivered',
  'Exception',
];

const NEXT_STATUS: Partial<Record<OrderStatus, {label: string; next: OrderStatus}>> = {
  Dispatched: {label: 'Mark In Transit', next: 'In Transit'},
  'In Transit': {label: 'Mark Delivered', next: 'Delivered'},
  Exception: {label: 'Re-queue Order', next: 'Queued'},
};

export function OrdersView({state, onCreateOrder, onUpdateStatus}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'All' | SalesChannel>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [channel, setChannel] = useState<SalesChannel>('Shopify');
  const [customerName, setCustomerName] = useState('');
  const [destinationRegion, setDestinationRegion] = useState<Region>('North America East');
  const [destinationCity, setDestinationCity] = useState('Chicago, IL');
  const [skuId, setSkuId] = useState(state.skus[0]?.id ?? '');
  const [qty, setQty] = useState(2);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.orders.filter((order) => {
      if (channelFilter !== 'All' && order.channel !== channelFilter) return false;
      if (statusFilter !== 'All' && order.status !== statusFilter) return false;
      if (!q) return true;
      return (
        order.id.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.destinationCity.toLowerCase().includes(q) ||
        order.items.some((i) => i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
      );
    });
  }, [state.orders, search, channelFilter, statusFilter]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !skuId) return;
    setSubmitting(true);
    try {
      await onCreateOrder({
        channel,
        customerName: customerName.trim(),
        destinationRegion,
        destinationCity: destinationCity.trim() || 'New York, NY',
        skuId,
        qty: Math.max(1, Number(qty)),
      });
      setCustomerName('');
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Workspace Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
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
              placeholder="Search order ID, customer, SKU..."
              aria-label="Search orders"
              className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 w-64"
            />
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto"
            role="group"
            aria-label="Filter by channel"
          >
            {CHANNELS.map((ch) => (
              <button
                key={ch}
                onClick={() => setChannelFilter(ch)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  channelFilter === ch
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | OrderStatus)}
            aria-label="Filter by order status"
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
          >
            {STATUS_FILTERS.map((st) => (
              <option key={st} value={st}>
                {st === 'All' ? 'All Statuses' : st}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ingest Storefront Order</span>
        </button>
      </div>

      {/* Orders Ledger */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No matching e-commerce orders
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clear active filters or ingest a storefront webhook order to trigger OpenClaw routing.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Order & Customer</th>
                  <th className="py-3 px-3">Channel</th>
                  <th className="py-3 px-3">Line Items</th>
                  <th className="py-3 px-3">Warehouse</th>
                  <th className="py-3 px-3">Carrier & Tracking</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredOrders.map((order) => {
                  const wh = state.warehouses.find((w) => w.id === order.assignedWarehouseId);
                  const transition = NEXT_STATUS[order.status];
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
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                        {order.items.map((item) => (
                          <div key={item.skuId} className="whitespace-nowrap">
                            <span className="font-mono">{item.qty}x</span> {item.sku}
                          </div>
                        ))}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {wh ? wh.code : 'Pending'}
                      </td>
                      <td className="py-3 px-3">
                        {order.carrier ? (
                          <div>
                            <div className="text-xs text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              {order.carrier} · ${order.shippingCost.toFixed(2)}
                            </div>
                            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {order.trackingNumber}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Awaiting rate shop</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel status={order.status} />
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        ${order.totalAmount.toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {transition ? (
                          <button
                            onClick={() => onUpdateStatus(order.id, transition.next)}
                            className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            {transition.label}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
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

      {/* Simulate Incoming Storefront Order Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ingest-order-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3
                  id="ingest-order-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Ingest Storefront Order
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Triggers OpenClaw warehouse routing, carrier rate shopping, and auto-reorder checks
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

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Sales Channel
                  </label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as SalesChannel)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="Shopify">Shopify</option>
                    <option value="Amazon">Amazon</option>
                    <option value="WooCommerce">WooCommerce</option>
                    <option value="TikTok Shop">TikTok Shop</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Elena Rostova"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Destination Region
                  </label>
                  <select
                    value={destinationRegion}
                    onChange={(e) => setDestinationRegion(e.target.value as Region)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="North America East">North America East</option>
                    <option value="North America West">North America West</option>
                    <option value="Europe Central">Europe Central</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Destination City
                  </label>
                  <input
                    type="text"
                    value={destinationCity}
                    onChange={(e) => setDestinationCity(e.target.value)}
                    placeholder="Chicago, IL"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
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
                        {s.sku} — {s.name} (${s.retailPrice})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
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
                  {submitting ? 'Routing...' : 'Submit & Run OpenClaw'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
