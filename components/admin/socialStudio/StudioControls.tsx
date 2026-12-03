/** Small accessible form controls shared by the two studio panels. */
import React, { useId } from 'react';
import type { ControlDef } from './studioConfig';

export const Section: React.FC<{ title: string; tag?: string; children: React.ReactNode }> = ({ title, tag, children }) => (
  <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
    {tag && <span className="inline-block text-[10px] font-black tracking-[0.16em] text-orange-700 bg-orange-50 rounded px-1.5 py-0.5">{tag}</span>}
    <h3 className="text-sm font-black text-slate-900">{title}</h3>
    {children}
  </section>
);

export const Slider: React.FC<{ def: ControlDef; value: number; onChange: (v: number) => void; disabled?: boolean; hint?: string }> = ({ def, value, onChange, disabled, hint }) => {
  const id = useId();
  const hintId = useId();
  const showHint = disabled && !!hint; // why it is off, in plain sight (a tooltip never shows on touch)
  return (
    <div>
      <label htmlFor={id} className={`flex items-center justify-between text-xs font-semibold text-slate-700 ${disabled ? 'opacity-50' : ''}`}>
        <span>{def.label}</span>
        <output htmlFor={id} className="tabular-nums font-bold text-slate-900">{value} {def.unit}</output>
      </label>
      <input
        id={id}
        type="range"
        min={def.min}
        max={def.max}
        step={def.step}
        value={value}
        disabled={disabled}
        aria-describedby={showHint ? hintId : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-orange-600"
      />
      {showHint && <p id={hintId} className="text-xs text-slate-600">{hint}</p>}
    </div>
  );
};

export const Toggle: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }> = ({ label, checked, onChange, disabled }) => (
  <label className={`flex items-center gap-2 text-sm text-slate-700 ${disabled ? 'opacity-50' : ''}`}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 accent-orange-600" />
    {label}
  </label>
);

export const Field: React.FC<{ label: string; children: (id: string) => React.ReactNode; hint?: string }> = ({ label, children, hint }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      {children(id)}
      {hint && <p className="text-[11px] text-slate-500 mt-1">{hint}</p>}
    </div>
  );
};

export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 read-only:bg-slate-50 read-only:text-slate-600 disabled:bg-slate-50';

export const ColorField: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <Field label={label}>
    {(id) => (
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-8 w-12 rounded border border-slate-300" />
        <span className="text-xs tabular-nums text-slate-600">{value.toUpperCase()}</span>
      </div>
    )}
  </Field>
);

export const SmallButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'plain' | 'danger' }> = ({ tone = 'plain', className = '', ...rest }) => {
  // hover: mouse only (hoverOnlyWhenSupported); enabled:active: = under the finger, on touch too.
  const tones = {
    primary: 'bg-orange-600 text-white hover:bg-orange-700 enabled:active:bg-orange-800 border-orange-600',
    plain: 'bg-white text-slate-800 hover:bg-slate-50 enabled:active:bg-slate-100 border-slate-300',
    danger: 'bg-white text-red-700 hover:bg-red-50 enabled:active:bg-red-100 border-red-200',
  } as const;
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-bold transition duration-100 ease-out enabled:active:scale-[0.97] motion-reduce:enabled:active:scale-100 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${tones[tone]} ${className}`}
    />
  );
};
