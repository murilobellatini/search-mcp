import { useState } from 'react';
import { AlertTriangle, Check, Copy, Lock } from 'lucide-react';

interface OwnerTabBannerProps {
  tabName: string;
  reason: string;
  filesToRemove: string[];
  isHostLocked?: boolean;
  onEnableLock?: () => void;
}

export function OwnerTabBanner({
  tabName,
  reason,
  filesToRemove,
  isHostLocked = true,
  onEnableLock,
}: OwnerTabBannerProps) {
  const [copiedGitCmd, setCopiedGitCmd] = useState(false);

  const scrubCmd = [
    '# Option A: Start a clean public branch with zero prior git history',
    'git checkout --orphan public-release && git add -A && git commit -m "Initial public release"',
    '',
    '# Option B: Purge specific owner-only files from all past git commits',
    `git filter-repo --invert-paths ${filesToRemove.map((f) => `--path ${f}`).join(' ')}`,
  ].join('\n');

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(scrubCmd);
      setCopiedGitCmd(true);
      setTimeout(() => setCopiedGitCmd(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="rounded-xl border border-amber-300/90 bg-amber-50/70 p-4 text-xs dark:border-amber-800/70 dark:bg-amber-950/30 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-amber-400/80 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-900 dark:border-amber-700 dark:bg-amber-900/60 dark:text-amber-200">
                Owner · Remove Before Public
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {tabName} — Confidential / Pre-Publish Workspace
              </span>
            </div>
            <p className="max-w-3xl leading-relaxed text-slate-700 dark:text-slate-300">
              {reason}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
              <span className="font-sans font-medium text-slate-600 dark:text-slate-400">
                Files to delete before publishing:
              </span>
              {filesToRemove.map((file) => (
                <code
                  key={file}
                  className="rounded border border-amber-200 bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-800 dark:border-amber-900/60 dark:bg-slate-900 dark:text-slate-200"
                >
                  {file}
                </code>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isHostLocked && onEnableLock && (
            <button
              type="button"
              onClick={onEnableLock}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Enable Login Lock</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void copyCommand()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedGitCmd ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedGitCmd ? 'Copied Git Cleanup' : 'Copy Git History Cleanup'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
