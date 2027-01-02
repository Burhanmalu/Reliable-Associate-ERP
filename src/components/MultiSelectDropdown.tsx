"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X, Check } from "lucide-react";

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectDropdownProps {
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
  allLabel: string;
  noneLabel: string;
  singularLabel: string;
  pluralLabel: string;
  searchPlaceholder: string;
  emptyMessage?: string;
  ariaLabel: string;
  disabled?: boolean;
}

export function MultiSelectDropdown({
  options,
  selectedValues,
  onChange,
  allLabel,
  noneLabel,
  singularLabel,
  pluralLabel,
  searchPlaceholder,
  emptyMessage = "No matching options",
  ariaLabel,
  disabled = false,
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((o) => o.label.toLowerCase().includes(trimmed));
  }, [options, query]);

  const validSelectedCount = useMemo(
    () => options.filter((o) => selectedSet.has(o.value)).length,
    [options, selectedSet]
  );

  const triggerText = useMemo(() => {
    if (options.length === 0) return noneLabel;
    if (validSelectedCount === 0) return noneLabel;
    if (validSelectedCount === options.length) return allLabel;
    if (validSelectedCount === 1) {
      const found = options.find((o) => selectedSet.has(o.value));
      return found ? found.label : `1 ${singularLabel}`;
    }
    return `${validSelectedCount} ${pluralLabel}`;
  }, [
    options,
    validSelectedCount,
    selectedSet,
    allLabel,
    noneLabel,
    singularLabel,
    pluralLabel,
  ]);

  const toggleOption = (value: string) => {
    if (selectedSet.has(value)) {
      onChange(selectedValues.filter((v) => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const handleSelectAll = () => {
    onChange(options.map((o) => o.value));
  };

  const handleClearAll = () => {
    onChange([]);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen((prev) => {
            if (prev) setQuery("");
            return !prev;
          });
        }}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm transition focus:outline-none focus:ring-2 focus:ring-olive/20 ${
          disabled
            ? "cursor-not-allowed border-border-warm bg-slate-50 text-slate-400"
            : open
            ? "border-olive bg-white text-brown ring-2 ring-olive/20"
            : validSelectedCount > 0 && validSelectedCount < options.length
            ? "border-[#0082C8]/50 bg-[#F0F8FC] text-[#22354A] hover:border-[#0082C8]"
            : "border-border-warm bg-white text-brown hover:border-[#94A3B8]"
        }`}
      >
        <span className="truncate">{triggerText}</span>
        <span className="flex shrink-0 items-center gap-1">
          {options.length > 0 &&
            validSelectedCount > 0 &&
            validSelectedCount < options.length && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#0082C8] px-1.5 text-[10px] font-semibold text-white">
                {validSelectedCount}
              </span>
            )}
          <ChevronDown
            className={`h-4 w-4 text-brown-muted transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && !disabled && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 z-40 mt-1.5 min-w-[230px] overflow-hidden rounded-xl border border-border-warm bg-white shadow-lg sm:min-w-[250px]"
        >
          {/* Search Input */}
          <div className="border-b border-border-warm p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brown-muted" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-border-warm bg-white pl-8 pr-7 text-xs text-brown placeholder:text-[#94A3B8] focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-brown-muted hover:text-brown"
                  aria-label="Clear filter search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Select All / Clear All Actions */}
            <div className="mt-2 flex items-center justify-between px-0.5 text-[11px]">
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={options.length === 0 || validSelectedCount === options.length}
                className="font-semibold text-[#0082C8] hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
              >
                Select All
              </button>
              <span className="text-brown-muted">
                {validSelectedCount} / {options.length}
              </span>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={validSelectedCount === 0}
                className="font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-brown-muted">
                {emptyMessage}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    onClick={() => toggleOption(opt.value)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      checked
                        ? "bg-[#F0F8FC] font-medium text-[#22354A]"
                        : "text-brown hover:bg-cream-soft"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        checked
                          ? "border-[#0082C8] bg-[#0082C8] text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
