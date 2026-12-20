import { t } from '../i18n';

const TABS = [
  { id: 'map', icon: '🗺️', label: t.tabs.map },
  { id: 'list', icon: '📋', label: t.tabs.list },
  { id: 'random', icon: '🎲', label: t.tabs.random },
  { id: 'add', icon: '➕', label: t.tabs.add },
] as const;

export function TabBar({ current }: { current: string }) {
  return (
    <nav class="tabbar" aria-label={t.aria.mainNav}>
      {TABS.map((tab) => (
        <a key={tab.id} href={`#/${tab.id}`} class={'tab' + (current === tab.id ? ' active' : '')} aria-current={current === tab.id ? 'page' : undefined}>
          <span class="tab-icon" aria-hidden="true">{tab.icon}</span>
          <span class="tab-label">{tab.label}</span>
        </a>
      ))}
    </nav>
  );
}
