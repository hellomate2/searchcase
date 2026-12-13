import type { ReactNode } from 'react';

type Icon = 'chart' | 'table' | 'deal' | 'list' | 'data' | 'search';

const PATHS: Record<Icon, ReactNode> = {
  chart: <path d="M4 19h16M7 16v-5M12 16V8M17 16v-3" />,
  table: <path d="M4 6h16v12H4zM4 10h16M9 10v8" />,
  deal: <path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16" />,
  list: <path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01" />,
  data: <path d="M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />,
  search: <path d="M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM16 16l4 4" />,
};

/** One empty state for every view: icon, title, one or two sentences, optional actions. */
export function EmptyState({ title, children, actions, icon = 'chart', big = false, testid }: { title: string; children?: ReactNode; actions?: ReactNode; icon?: Icon; big?: boolean; testid?: string }) {
  return (
    <div className={'card state' + (big ? ' state--big' : '')} data-testid={testid}>
      <svg className="state__icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {PATHS[icon]}
      </svg>
      <div className="state__body">
        <h2 className="state__title">{title}</h2>
        {children && <div className="state__text">{children}</div>}
        {actions && <div className="state__actions">{actions}</div>}
      </div>
    </div>
  );
}

/** Loading placeholder with a shimmer, announced politely. */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="card state state--loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="state__text">{label}</span>
    </div>
  );
}

/** Inline error for a failed import or action. Always role=alert, always says what to do next. */
export function ErrorNote({ children, testid }: { children: ReactNode; testid?: string }) {
  return (
    <p className="notice notice--error" role="alert" data-testid={testid}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6M12 16.5v.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}
