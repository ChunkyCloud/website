"use client";

import type { ReactNode } from "react";
import styles from "./SegmentedSelector.module.css";

export type SelectorOption<Value extends string> = {
  value: Value;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  title?: string;
};

type SegmentedSelectorProps<Value extends string> = {
  label: string;
  options: readonly SelectorOption<Value>[];
  value: Value | readonly Value[];
  onChange: (value: Value) => void;
};

export default function SegmentedSelector<Value extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedSelectorProps<Value>) {
  const selected = new Set(typeof value === "string" ? [value] : value);

  return (
    <div
      className={`join flex flex-wrap items-center gap-1 rounded-box p-1 ${styles.root}`}
      role="group"
      aria-label={label}
    >
      {options.map((option) => {
        const active = selected.has(option.value);
        return (
          <button
            key={option.value}
            type="button"
            className={`btn btn-sm border-0 shadow-none ${styles.option} ${active ? styles.selected : "btn-ghost text-white/90"}`}
            aria-pressed={active}
            disabled={option.disabled}
            title={option.title}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
