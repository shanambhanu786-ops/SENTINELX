import {Play, RotateCcw, Save} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {OpenClawSkill, SupplyChainState} from '../types/supply';
import {StatusLabel} from './StatusLabel';

interface WorkflowsViewProps {
  state: SupplyChainState;
  runningCycle: boolean;
  onRunCycle: () => Promise<void>;
  onRunSkill: (skillId: string) => Promise<void>;
  onUpdateSkill: (skillId: string, patch: Partial<OpenClawSkill>) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function WorkflowsView({
  state,
  runningCycle,
  onRunCycle,
  onRunSkill,
  onUpdateSkill,
  onResetDemo,
}: WorkflowsViewProps) {
  const [selectedId, setSelectedId] = useState(state.skills[0]?.id ?? '');
  const selectedSkill = state.skills.find((s) => s.id === selectedId) ?? state.skills[0];

  const [manifestDraft, setManifestDraft] = useState(selectedSkill?.skillManifest ?? '');
  const [limitDraft, setLimitDraft] = useState<string>(
    selectedSkill?.autoApproveLimitUsd !== null && selectedSkill?.autoApproveLimitUsd !== undefined
      ? String(selectedSkill.autoApproveLimitUsd)
      : ''
  );
  const [saving, setSaving] = useState(false);
  const [runningSkillId, setRunningSkillId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedSkill) {
      setManifestDraft(selectedSkill.skillManifest);
      setLimitDraft(
        selectedSkill.autoApproveLimitUsd !== null
          ? String(selectedSkill.autoApproveLimitUsd)
          : ''
      );
    }
  }, [selectedSkill?.id, selectedSkill?.skillManifest, selectedSkill?.autoApproveLimitUsd]);

  async function handleSaveSkill() {
    if (!selectedSkill) return;
    setSaving(true);
    try {
      await onUpdateSkill(selectedSkill.id, {
        skillManifest: manifestDraft,
        autoApproveLimitUsd: limitDraft === '' ? null : Number(limitDraft),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRunSingle(skillId: string) {
    setRunningSkillId(skillId);
    try {
      await onRunSkill(skillId);
    } finally {
      setRunningSkillId(null);
    }
  }

  const skillLogs = state.logs.filter((l) =>
    selectedSkill ? l.skillId === selectedSkill.id : true
  );

  return (
    <div className="space-y-5">
      {/* OpenClaw Engine Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            OpenClaw Automation Runtime
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure autonomous webhook skills, approval thresholds, and SKILL.md manifests
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Baseline</span>
          </button>

          <button
            onClick={onRunCycle}
            disabled={runningCycle}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{runningCycle ? 'Executing Cycle...' : 'Run Full Heartbeat Cycle'}</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Skill Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Registered OpenClaw Skills */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          <div className="px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Registered Skills ({state.skills.length})
            </h3>
          </div>

          {state.skills.map((skill) => {
            const isSelected = selectedSkill?.id === skill.id;
            return (
              <div
                key={skill.id}
                className={`p-4 transition-colors ${
                  isSelected
                    ? 'bg-slate-50 dark:bg-slate-800/60'
                    : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    onClick={() => setSelectedId(skill.id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {skill.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      {skill.triggerType} · {skill.runCount} runs
                    </div>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={skill.enabled}
                    aria-label={`Toggle ${skill.name}`}
                    onClick={() => onUpdateSkill(skill.id, {enabled: !skill.enabled})}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                      skill.enabled
                        ? 'bg-teal-700 dark:bg-teal-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        skill.enabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {skill.description}
                </p>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {skill.slug}
                  </span>
                  <button
                    onClick={() => handleRunSingle(skill.id)}
                    disabled={!skill.enabled || runningSkillId === skill.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-md transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>{runningSkillId === skill.id ? 'Running...' : 'Run Skill'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* Right 7 Cols: Selected Skill Manifest & Execution Audit */}
        {selectedSkill && (
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {selectedSkill.name}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                    skills/{selectedSkill.slug}/SKILL.md · {selectedSkill.triggerType}
                  </p>
                </div>

                <button
                  onClick={handleSaveSkill}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save Skill Config'}</span>
                </button>
              </div>

              {selectedSkill.autoApproveLimitUsd !== null && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                  <div>
                    <label
                      htmlFor="auto-approve-limit"
                      className="text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      Autonomous Spend Approval Limit (USD)
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Orders above this value pause in Pending Approval for human sign-off
                    </p>
                  </div>
                  <input
                    id="auto-approve-limit"
                    type="number"
                    min={0}
                    step={250}
                    value={limitDraft}
                    onChange={(e) => setLimitDraft(e.target.value)}
                    className="w-36 px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 text-right"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="skill-manifest-editor"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2"
                >
                  OpenClaw Skill Manifest (SKILL.md)
                </label>
                <textarea
                  id="skill-manifest-editor"
                  rows={10}
                  value={manifestDraft}
                  onChange={(e) => setManifestDraft(e.target.value)}
                  className="w-full p-3.5 text-xs font-mono leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                />
              </div>
            </section>

            {/* Skill Audit History */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Execution History — {selectedSkill.name}
                </h4>
              </div>

              {skillLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No execution logs recorded yet for this skill. Click &quot;Run Skill&quot; to test it now.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-64 overflow-y-auto">
                  {skillLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-800 dark:text-slate-200">{log.summary}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          {log.trigger} · {log.affectedEntity} · {log.durationMs}ms
                        </p>
                      </div>
                      <StatusLabel status={log.outcome} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
