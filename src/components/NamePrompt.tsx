import { useState } from 'preact/hooks';
import { settings } from '../state';
import { isBadName } from '../lib/ratings';
import { t } from '../i18n';

/** Inline "what is your name?" form, shown the first time someone rates. Saves the name, then runs `onDone`. */
export function NamePrompt({ onDone, onCancel }: { onDone: (name: string) => void; onCancel: () => void }) {
  const [v, setV] = useState('');
  const name = v.trim();
  const ok = !isBadName(name);
  const save = () => {
    if (!ok) return;
    settings.value = { ...settings.value, name };
    onDone(name);
  };
  return (
    <div class="name-prompt">
      <label class="field-label" for="name-prompt-in">{t.namePrompt.ask}</label>
      <input
        id="name-prompt-in"
        autoFocus
        autocomplete="off"
        maxLength={40}
        value={v}
        placeholder={t.namePrompt.placeholder}
        onInput={(e) => setV((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          else if (e.key === 'Escape') { e.stopPropagation(); onCancel(); }
        }}
      />
      <div class="muted">{t.namePrompt.note}</div>
      <div class="field-actions">
        <button class="btn primary" disabled={!ok} onClick={save}>{t.random.save}</button>
        <button class="btn ghost" onClick={onCancel}>{t.random.cancel}</button>
      </div>
    </div>
  );
}
