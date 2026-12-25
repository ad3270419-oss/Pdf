import React, { useEffect, useState } from 'react';

interface PresetOption {
  value: number | null; // in KB (null = No limit)
  label: string;
}

interface TargetSizeControlProps {
  label?: string;
  valueKb: number | null;
  onChangeKb: (nextKb: number | null) => void;
  presets: PresetOption[];
  minKb: number;
  maxKb: number;
  allowUnlimited?: boolean;
}

export function TargetSizeControl({
  label = 'Target Max Size',
  valueKb,
  onChangeKb,
  presets,
  minKb,
  maxKb,
  allowUnlimited = false,
}: TargetSizeControlProps) {
  const [unit, setUnit] = useState<'KB' | 'MB'>(valueKb != null && valueKb >= 1024 ? 'MB' : 'KB');
  const [textValue, setTextValue] = useState<string>(() => {
    if (valueKb == null) return '';
    return unit === 'MB' ? String(Number((valueKb / 1024).toFixed(2))) : String(Math.round(valueKb));
  });

  useEffect(() => {
    if (valueKb == null) {
      setTextValue('');
      return;
    }
    const parsed = Number(textValue.trim());
    const currentKb =
      textValue.trim() && Number.isFinite(parsed) && parsed > 0
        ? unit === 'MB'
          ? Math.round(parsed * 1024)
          : Math.round(parsed)
        : null;
    if (currentKb === Math.round(valueKb)) {
      return;
    }
    if (unit === 'MB') {
      setTextValue(String(Number((valueKb / 1024).toFixed(2))));
    } else {
      setTextValue(String(Math.round(valueKb)));
    }
  }, [valueKb, unit]);

  const applyTypedValue = (raw: string, activeUnit: 'KB' | 'MB') => {
    setTextValue(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      if (allowUnlimited) onChangeKb(null);
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) return;
    const kb = activeUnit === 'MB' ? Math.round(num * 1024) : Math.round(num);
    const clamped = Math.max(minKb, Math.min(maxKb * 4, kb));
    onChangeKb(clamped);
  };

  const handleUnitChange = (nextUnit: 'KB' | 'MB') => {
    if (nextUnit === unit) return;
    setUnit(nextUnit);
  };

  const sliderVal = valueKb != null ? Math.max(minKb, Math.min(maxKb, valueKb)) : Math.min(maxKb, 500);
  const sliderDisplay =
    valueKb == null
      ? 'No limit'
      : valueKb >= 1024
        ? `${Number((valueKb / 1024).toFixed(2))} MB`
        : `${Math.round(valueKb)} KB`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
          {label}
        </span>
        <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
          {sliderDisplay}
        </span>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-2">
        {presets.map((opt) => {
          const isActive = valueKb === opt.value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => {
                if (opt.value != null && opt.value >= 1024) setUnit('MB');
                else if (opt.value != null) setUnit('KB');
                onChangeKb(opt.value);
              }}
              className={`px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Manual Slider */}
      <div className="flex items-center gap-3 px-0.5">
        <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
          {minKb >= 1024 ? `${(minKb / 1024).toFixed(1)}MB` : `${minKb}KB`}
        </span>
        <input
          type="range"
          min={minKb}
          max={maxKb}
          step={minKb >= 20 ? 10 : 5}
          value={sliderVal}
          onChange={(e) => {
            const nextKb = Number(e.target.value);
            if (nextKb >= 1024 && unit === 'KB') {
              // Keep user's chosen unit while showing clean label above
            }
            onChangeKb(nextKb);
          }}
          className="flex-1 accent-[#F43F5E] cursor-pointer"
        />
        <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
          {maxKb >= 1024 ? `${Math.round(maxKb / 1024)}MB` : `${maxKb}KB`}
        </span>
      </div>

      {/* Manual Number / Text Input with KB / MB toggle */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 px-3.5">
          <input
            type="number"
            inputMode="decimal"
            min={0.1}
            step={unit === 'MB' ? '0.1' : '1'}
            value={textValue}
            onChange={(e) => applyTypedValue(e.target.value, unit)}
            placeholder={allowUnlimited ? 'Custom size (optional)' : 'Enter size'}
            aria-label="Custom target size"
            className="flex-1 min-w-0 py-2.5 bg-transparent text-sm font-mono font-bold text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal focus:outline-none tabular-nums"
          />
        </div>

        <div className="flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 shrink-0">
          {(['KB', 'MB'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => handleUnitChange(u)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                unit === u
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
