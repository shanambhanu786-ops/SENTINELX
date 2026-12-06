import {AlertCircle, Check, Play, Save, ShieldCheck} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import type {SupervisorConfig, SupervisorDecision, SupplyChainState} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface SupervisorViewProps {
  state: SupplyChainState;
  onUpdateConfig: (patch: Partial<SupervisorConfig>) => Promise<void>;
  onRunReview: (
    targetType: SupervisorDecision['targetType'],
    targetId?: string
  ) => Promise<{ok: boolean; error?: string}>;
  onApplyDecision: (decisionId: string) => Promise<void>;
}

const BEDROCK_MODELS = [
  {id: 'us.anthropic.claude-3-7-sonnet-20250219-v1:0', label: 'Claude 3.7 Sonnet (Bedrock)'},
  {id: 'us.anthropic.claude-3-5-haiku-20241022-v1:0', label: 'Claude 3.5 Haiku (Bedrock)'},
  {id: 'amazon.nova-pro-v1:0', label: 'Amazon Nova Pro'},
  {id: 'amazon.nova-lite-v1:0', label: 'Amazon Nova Lite'},
  {id: 'us.meta.llama3-3-70b-instruct-v1:0', label: 'Meta Llama 3.3 70B Instruct'},
];

export function SupervisorView({
  state,
  onUpdateConfig,
  onRunReview,
  onApplyDecision,
}: SupervisorViewProps) {
  const {supervisor, supervisorDecisions, bedrockStatus} = state;

  const [modelId, setModelId] = useState(supervisor.modelId);
  const [maxUsd, setMaxUsd] = useState(String(supervisor.maxAutoApproveUsd));
  const [policyPrompt, setPolicyPrompt] = useState(supervisor.policyPrompt);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const reviewTargets = useMemo(() => {
    const items: Array<{
      key: string;
      targetType: SupervisorDecision['targetType'];
      targetId?: string;
      label: string;
    }> = [
      {
        key: 'audit:global',
        targetType: 'OpenClaw Audit',
        label: 'Full OpenClaw Pipeline Audit',
      },
    ];

    for (const po of state.purchaseOrders) {
      if (po.status === 'Pending Approval') {
        items.push({
          key: `po:${po.id}`,
          targetType: 'Purchase Order',
          targetId: po.id,
          label: `${po.id} — ${po.supplierName} ($${po.totalCost.toLocaleString()})`,
        });
      }
    }

    for (const ord of state.orders) {
      if (ord.status === 'Exception' || ord.status === 'Queued') {
        items.push({
          key: `ord:${ord.id}`,
          targetType: 'Order Exception',
          targetId: ord.id,
          label: `${ord.id} — ${ord.status} (${ord.channel} · ${ord.destinationCity})`,
        });
      }
    }

    return items;
  }, [state.purchaseOrders, state.orders]);

  const [selectedTargetKey, setSelectedTargetKey] = useState(reviewTargets[0]?.key ?? 'audit:global');
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    setModelId(supervisor.modelId);
    setMaxUsd(String(supervisor.maxAutoApproveUsd));
    setPolicyPrompt(supervisor.policyPrompt);
  }, [supervisor.modelId, supervisor.maxAutoApproveUsd, supervisor.policyPrompt]);

  useEffect(() => {
    if (!reviewTargets.some((t) => t.key === selectedTargetKey)) {
      setSelectedTargetKey(reviewTargets[0]?.key ?? 'audit:global');
    }
  }, [reviewTargets, selectedTargetKey]);

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await onUpdateConfig({
        modelId,
        maxAutoApproveUsd: Math.max(0, Number(maxUsd) || 0),
        policyPrompt,
      });
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleTriggerReview() {
    const target = reviewTargets.find((t) => t.key === selectedTargetKey) ?? reviewTargets[0];
    if (!target) return;
    setReviewing(true);
    setReviewError(null);
    try {
      const result = await onRunReview(target.targetType, target.targetId);
      if (!result.ok && result.error) {
        setReviewError(result.error);
      }
    } finally {
      setReviewing(false);
    }
  }

  const isConfigured = Boolean(bedrockStatus?.configured);

  return (
    <div className="space-y-5">
      {/* Server-Side Credentials Readiness Notice (No API Key Inputs) */}
      {!isConfigured && (
        <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle
            className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              Amazon Bedrock Runtime credentials required on server
            </p>
            <p>
              Configure <span className="font-mono">AWS_ACCESS_KEY_ID</span>,{' '}
              <span className="font-mono">AWS_SECRET_ACCESS_KEY</span>, and{' '}
              <span className="font-mono">AWS_REGION</span> in AI Studio Secrets to invoke live
              Amazon Bedrock supervision over OpenClaw actions.
            </p>
          </div>
        </div>
      )}

      {/* Supervision Dispatch Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-3 min-w-0">
          <ShieldCheck
            className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Amazon Bedrock Supervisor Agent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
              Region {bedrockStatus?.region ?? 'us-east-1'} ·{' '}
              {isConfigured ? 'Credentials Ready' : 'Credentials Unset'} ·{' '}
              {supervisor.enabled ? 'Supervision Active' : 'Supervision Paused'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          <select
            value={selectedTargetKey}
            onChange={(e) => setSelectedTargetKey(e.target.value)}
            aria-label="Select OpenClaw item to supervise"
            className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 max-w-xs"
          >
            {reviewTargets.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>

          <button
            onClick={handleTriggerReview}
            disabled={reviewing || !supervisor.enabled}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{reviewing ? 'Evaluating via Bedrock...' : 'Run Bedrock Review'}</span>
          </button>
        </div>
      </div>

      {reviewError && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 text-xs text-red-800 dark:text-red-300">
          {reviewError}
        </div>
      )}

      {/* 12-Column Split: Policy Config & Decisions Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Bedrock Guardrails & Model Policy */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Supervisory Policy & Guardrails
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Controls how Amazon Bedrock governs OpenClaw
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={supervisor.enabled}
              aria-label="Toggle Amazon Bedrock Supervisor"
              onClick={() => onUpdateConfig({enabled: !supervisor.enabled})}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                supervisor.enabled
                  ? 'bg-teal-700 dark:bg-teal-600'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  supervisor.enabled ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div>
              <label
                htmlFor="bedrock-model-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Amazon Bedrock Foundation Model
              </label>
              <select
                id="bedrock-model-select"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {BEDROCK_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="bedrock-max-usd"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Supervisory Auto-Approval Ceiling (USD)
              </label>
              <input
                id="bedrock-max-usd"
                type="number"
                min={0}
                step={500}
                value={maxUsd}
                onChange={(e) => setMaxUsd(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-3 pt-1">
              {[
                {
                  key: 'autoSupervisePos' as const,
                  label: 'Supervise high-value Purchase Orders',
                  value: supervisor.autoSupervisePos,
                },
                {
                  key: 'autoSuperviseExceptions' as const,
                  label: 'Supervise carrier & routing exceptions',
                  value: supervisor.autoSuperviseExceptions,
                },
                {
                  key: 'autoApplyApproved' as const,
                  label: 'Auto-execute Bedrock Approved verdicts',
                  value: supervisor.autoApplyApproved,
                },
              ].map((toggle) => (
                <div key={toggle.key} className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-700 dark:text-slate-300">{toggle.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={toggle.value}
                    onClick={() => onUpdateConfig({[toggle.key]: !toggle.value})}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                      toggle.value
                        ? 'bg-teal-700 dark:bg-teal-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        toggle.value ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>

            <div>
              <label
                htmlFor="bedrock-policy-prompt"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Supervisor Governance Mandate
              </label>
              <textarea
                id="bedrock-policy-prompt"
                rows={4}
                value={policyPrompt}
                onChange={(e) => setPolicyPrompt(e.target.value)}
                className="w-full p-3 text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingPolicy ? 'Saving...' : 'Save Policy'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right 7 Cols: Bedrock Supervision Decisions */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Supervisory Verdicts & Audit Trail
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Structured evaluations issued by Amazon Bedrock Converse API
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {supervisorDecisions.length} reviews
            </span>
          </div>

          {supervisorDecisions.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No Amazon Bedrock reviews recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Select an OpenClaw pipeline audit, pending Purchase Order, or order exception above
                and click &quot;Run Bedrock Review&quot; to inspect a live supervisory verdict.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {supervisorDecisions.map((dec) => {
                const canApply =
                  !dec.applied &&
                  (dec.targetType === 'Purchase Order' || dec.targetType === 'Order Exception');
                return (
                  <div key={dec.id} className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-mono text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {dec.targetId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{dec.targetType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{dec.latencyMs}ms</span>
                      </div>
                      <StatusLabel status={dec.decision} />
                    </div>

                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {dec.summary}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {dec.rationale}
                    </p>

                    <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Recommended:
                        </span>{' '}
                        {dec.recommendedAction}
                      </div>

                      {dec.applied ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Applied to OpenClaw</span>
                        </span>
                      ) : (
                        canApply && (
                          <button
                            onClick={() => onApplyDecision(dec.id)}
                            className="px-3 py-1.5 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            Apply Recommendation
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
