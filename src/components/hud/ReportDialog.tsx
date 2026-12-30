'use client';

import { ExternalLink, X } from 'lucide-react';
import type { Report } from '@/lib/report';
import RouteMap from './RouteMap';

/** News and reports; full screen on phones. */
export default function ReportDialog({ report, onClose }: { report: Report; onClose: () => void }) {
  return (
    <dialog
      key={report.id}
      ref={(element) => {
        if (element && !element.open) element.showModal();
      }}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dimmed area hits the dialog element itself
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      aria-labelledby="report-title"
      className="hud-dialog m-auto h-dvh max-h-dvh w-screen max-w-none overflow-hidden bg-transparent text-stone-50 sm:h-auto sm:max-h-[86dvh] sm:w-[min(960px,calc(100vw-3rem))]"
    >
      <div className="hud-frame flex h-full max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-white/10 p-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div className="min-w-0">
            <p className="hud-callout">{report.kind === 'news' ? 'Live headlines' : 'Report ready'}</p>
            <h2 id="report-title" className="mt-2.5 break-words font-[family-name:var(--font-display)] text-xl font-bold sm:text-2xl">
              {report.title}
            </h2>
            {report.summary && <p className="mt-1.5 text-sm text-stone-200/80">{report.summary}</p>}
          </div>
          <form method="dialog">
            <button aria-label="Close report" className="hud-icon-button">
              <X size={18} />
            </button>
          </form>
        </header>

        {report.map && <RouteMap map={report.map} />}

        <ol className={`grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 ${report.items.length > 1 ? 'md:grid-cols-2' : ''}`}>
          {report.items.map((item, index) => (
            <li key={index} className="hud-item" style={{ animationDelay: `${350 + index * 90}ms` }}>
              <span className="font-mono text-xs text-amber-400">{String(index + 1).padStart(2, '0')}</span>
              <div className="min-w-0">
                <h3 className="break-words text-[15px] font-semibold leading-snug">{item.heading}</h3>
                {item.text && (
                  <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-stone-200/75">{item.text}</p>
                )}
                {item.url && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1.5 font-mono text-[11px] text-orange-400 underline-offset-4 hover:underline">
                    <span className="truncate">{item.source || 'Source'}</span>
                    {item.date && <span className="shrink-0">· {new Date(item.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
                    <ExternalLink size={11} className="shrink-0" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </dialog>
  );
}
