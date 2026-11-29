import { withBase } from '../lib/base.ts';
import { ExternalLink, GitBranch, Globe, UserRound } from 'lucide-react';

interface CreatorLinkItem {
  label: string;
  href: string;
  kind: 'about' | 'linkedin' | 'github';
}

const CREATOR_LINKS: CreatorLinkItem[] = [
  {
    label: 'About me',
    href: 'https://muriloapps.dpdns.org/me/',
    kind: 'about',
  },
  {
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/mbellatini',
    kind: 'linkedin',
  },
  {
    label: 'GitHub',
    href: 'https://github.com/murilobellatini',
    kind: 'github',
  },
];

function LinkGlyph({ kind }: { kind: CreatorLinkItem['kind'] }) {
  if (kind === 'about') {
    return <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (kind === 'linkedin') {
    return <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

export function CreatorCard() {
  return (
    <section
      aria-labelledby="creator-card-heading"
      className="theme-surface rounded-xl border border-slate-200 p-5 dark:border-slate-800 sm:p-6"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4 sm:items-center">
          <img
            src={withBase('/creator.jpg')}
            alt="Murilo Bellatini"
            width={96}
            height={96}
            className="h-20 w-20 max-h-[96px] max-w-[96px] shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700 sm:h-24 sm:w-24"
          />

          <div className="min-w-0 space-y-1">
            <h2
              id="creator-card-heading"
              className="text-base font-semibold tracking-tight text-slate-900 dark:text-white sm:text-lg"
            >
              Murilo Bellatini
            </h2>
            <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
              Creator and owner of Search MCP
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              AI engineer in Munich
            </p>
            <blockquote className="pt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              Free forever and open source. My contribution to the community. Murilo Bellatini
            </blockquote>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          {CREATOR_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:focus-visible:ring-sky-400"
            >
              <LinkGlyph kind={item.kind} />
              <span>{item.label}</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
