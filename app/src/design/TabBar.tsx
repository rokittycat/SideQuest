export interface Tab { id: string; label: string; icon: string; badge?: number }

/** Floating glass tab bar. */
export function TabBar({ tabs, active, onChange }: { tabs: Tab[]; active: string; onChange: (id: string) => void }) {
  return (
    <nav className="tabbar glass" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === active} className="tab" onClick={() => onChange(t.id)}>
          <span className="tab-icon" dangerouslySetInnerHTML={{ __html: t.icon }} />
          <span className="tab-label">{t.label}</span>
          {t.badge ? <span className="tab-badge">{t.badge}</span> : null}
        </button>
      ))}
    </nav>
  )
}
