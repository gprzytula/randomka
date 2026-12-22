import { t } from '../i18n';
import { Icon, type IconName } from './Icon';

const TABS = [
  { id: 'random', icon: 'dice', label: t.tabs.random },
  { id: 'map', icon: 'map', label: t.tabs.map },
  { id: 'list', icon: 'list', label: t.tabs.list },
  { id: 'add', icon: 'plus', label: t.tabs.add },
] as const satisfies readonly { id: string; icon: IconName; label: string }[];

export function TabBar({ current, inert }: { current: string; inert?: boolean }) {
  return (
    <nav class="tabbar" aria-label={t.aria.mainNav} {...({ inert } as object)}>
      {TABS.map((tab) => (
        <a key={tab.id} href={`#/${tab.id}`} class={'tab' + (current === tab.id ? ' active' : '')} aria-current={current === tab.id ? 'page' : undefined}>
          <span class="tab-icon"><Icon name={tab.icon} /></span>
          <span class="tab-label">{tab.label}</span>
        </a>
      ))}
    </nav>
  );
}
