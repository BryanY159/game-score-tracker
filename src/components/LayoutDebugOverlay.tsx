import { useLocation } from 'react-router-dom';
import { useLayoutDebug, useLayoutLog } from '../debug/layoutDebug';

/** Layout debug's on-screen log (Settings › Advanced): the latest switches and resizes, newest last. On the table only. */
export function LayoutDebugOverlay() {
  const on = useLayoutDebug();
  const log = useLayoutLog();
  const { pathname } = useLocation();
  if (!on || !pathname.endsWith('/table')) return null;
  const shown = log.slice(-8);
  return (
    <div
      role="log"
      aria-label="Layout debug log"
      data-layout-debug=""
      className="pointer-events-none fixed top-2 left-2 z-50 flex max-w-[calc(100vw-16px)] flex-col gap-0.5 rounded-xl bg-btn/85 px-2 py-1.5 font-mono text-[11px] leading-tight text-btn-text"
    >
      <span className="font-sans font-extrabold">{`Layout debug · ${log.length} events`}</span>
      {shown.map((e) => (
        <span key={e.id} className="truncate" data-layout-event={e.kind}>
          {`${(e.at / 1000).toFixed(2)}s ${e.area} ${e.kind === 'switch' ? '⇄' : '↔'} ${e.detail}`}
        </span>
      ))}
    </div>
  );
}
