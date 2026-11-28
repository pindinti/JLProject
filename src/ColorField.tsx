import { useState } from "react";
import { ganttPresetColors } from "./design/gantt-colors";
import { messages } from "./locales/pt-BR";
import { readRecentCustomColors } from "./recent-color-history";

export function ColorField({ id, label, value, disabled = false, userId, inheritance, onChange }: {
  id: string;
  label: string;
  inheritance?: string;
  value: string;
  disabled?: boolean;
  userId?: string | null;
  onChange: (color: string) => void;
}) {
  const [hexDraft, setHexDraft] = useState<{ base: string; value: string } | null>(null);
  const hex = hexDraft?.base === value ? hexDraft.value : value;
  const recentColors = readRecentCustomColors(userId);

  return (
    <fieldset className="color-field" disabled={disabled}>
      <legend>{label}{inheritance && <small>{inheritance}</small>}</legend>
      <details className="color-field__disclosure">
        <summary aria-label={messages.colorPicker(label)} aria-disabled={disabled || undefined}
          tabIndex={disabled ? -1 : undefined} onClick={(event) => { if (disabled) event.preventDefault(); }}>
          <span className="color-field__current" style={{ backgroundColor: value }} aria-hidden="true" />
          <span>{value.toUpperCase()}</span>
        </summary>
        <div className="color-field__options">
          <div className="color-field__swatches color-field__presets" role="group" aria-label={label}>
            {ganttPresetColors.map((color) => <button key={color} type="button"
              className="color-field__swatch" style={{ backgroundColor: color }}
              aria-label={messages.colorPreset(color)} aria-pressed={value.toUpperCase() === color}
              title={color} onClick={() => onChange(color)} />)}
          </div>
          {recentColors.length > 0 && <section className="color-field__recent" aria-label={messages.recentColors}>
            <span>{messages.recentColors}</span>
            <div className="color-field__swatches" role="group" aria-label={messages.recentColors}>
              {recentColors.map((color) => <button key={color} type="button"
                className="color-field__swatch color-field__swatch--recent" style={{ backgroundColor: color }}
                aria-label={messages.colorPreset(color)} aria-pressed={value.toUpperCase() === color}
                title={color} onClick={() => onChange(color)} />)}
            </div>
          </section>}
          <div className="color-field__custom">
            <div className="color-field__custom-row">
              <label htmlFor={`${id}-picker`}>{messages.customColor}</label>
              <input id={`${id}-picker`} className="color-field__picker" type="color" value={value}
                aria-label={messages.colorPicker(label)} onChange={(event) => onChange(event.target.value)} />
            </div>
            <div className="color-field__custom-row">
              <label htmlFor={id}>{messages.hexadecimalColor}</label>
              <input id={id} className="color-field__hex" type="text" inputMode="text" autoComplete="off"
                maxLength={7} required pattern="#[0-9A-Fa-f]{6}" value={hex}
                aria-describedby={`${id}-hint`} onChange={(event) => {
                  const next = event.target.value;
                  if (/^#[0-9A-Fa-f]{6}$/.test(next)) {
                    setHexDraft(null);
                    onChange(next);
                  } else setHexDraft({ base: value, value: next });
                }} />
            </div>
            <small id={`${id}-hint`}>{messages.hexadecimalColorHint}</small>
          </div>
        </div>
      </details>
    </fieldset>
  );
}
