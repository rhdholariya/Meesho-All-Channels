"use client";

import { useState, useEffect, useRef } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "./button";
import { controlClass } from "./form";

export interface DateRangePickerProps {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  period: string;    // preset key: all, today, yesterday, thisWeek, last7, last30, thisMonth, lastMonth, thisYear, lastYear, custom
  onApply: (start: string, end: string, periodKey: string, label: string) => void;
  onClear: () => void;
}

interface PresetOption {
  key: string;
  label: string;
  getRange: () => { start: string; end: string };
}

// Format Date object to YYYY-MM-DD in Asia/Kolkata timezone
function toIstYmd(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  return parts; // format is YYYY-MM-DD
}

// Format for display: e.g. "23 Nov 2026"
function toDisplayDate(ymd: string): string {
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

// Compute presets in IST
function getIstPresets(): PresetOption[] {
  const now = new Date();
  const todayStr = toIstYmd(now);
  const [curY, curM, curD] = todayStr.split("-").map(Number);

  return [
    {
      key: "today",
      label: "Today",
      getRange: () => ({ start: todayStr, end: todayStr }),
    },
    {
      key: "yesterday",
      label: "Yesterday",
      getRange: () => {
        const yDate = new Date(Date.UTC(curY, curM - 1, curD - 1));
        const yStr = toIstYmd(yDate);
        return { start: yStr, end: yStr };
      },
    },
    {
      key: "thisWeek",
      label: "This Week",
      getRange: () => {
        const curDate = new Date(Date.UTC(curY, curM - 1, curD));
        // Day of week in UTC: 0=Sun, 1=Mon...
        const day = curDate.getUTCDay();
        const diffToMon = day === 0 ? -6 : 1 - day;
        const mon = new Date(Date.UTC(curY, curM - 1, curD + diffToMon));
        const sun = new Date(Date.UTC(curY, curM - 1, curD + diffToMon + 6));
        return { start: toIstYmd(mon), end: toIstYmd(sun) };
      },
    },
    {
      key: "last7",
      label: "Last 7 Days",
      getRange: () => {
        const past7 = new Date(Date.UTC(curY, curM - 1, curD - 6));
        return { start: toIstYmd(past7), end: todayStr };
      },
    },
    {
      key: "last30",
      label: "Last 30 Days",
      getRange: () => {
        const past30 = new Date(Date.UTC(curY, curM - 1, curD - 29));
        return { start: toIstYmd(past30), end: todayStr };
      },
    },
    {
      key: "thisMonth",
      label: "This Month",
      getRange: () => {
        const start = `${curY}-${String(curM).padStart(2, "0")}-01`;
        const lastDay = new Date(curY, curM, 0).getDate();
        const end = `${curY}-${String(curM).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
        return { start, end };
      },
    },
    {
      key: "lastMonth",
      label: "Last Month",
      getRange: () => {
        const prevM = curM === 1 ? 12 : curM - 1;
        const prevY = curM === 1 ? curY - 1 : curY;
        const start = `${prevY}-${String(prevM).padStart(2, "0")}-01`;
        const lastDay = new Date(prevY, prevM, 0).getDate();
        const end = `${prevY}-${String(prevM).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
        return { start, end };
      },
    },
    {
      key: "thisYear",
      label: "This Year",
      getRange: () => ({ start: `${curY}-01-01`, end: `${curY}-12-31` }),
    },
    {
      key: "lastYear",
      label: "Last Year",
      getRange: () => ({ start: `${curY - 1}-01-01`, end: `${curY - 1}-12-31` }),
    },
    {
      key: "custom",
      label: "Custom Range",
      getRange: () => ({ start: todayStr, end: todayStr }),
    },
  ];
}

export function DateRangePicker({
  startDate,
  endDate,
  period,
  onApply,
  onClear,
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const presets = getIstPresets();

  // Internal draft state when modal is open
  const [selectedPreset, setSelectedPreset] = useState<string>(period || "all");
  const [tempStart, setTempStart] = useState<string>(startDate || "");
  const [tempEnd, setTempEnd] = useState<string>(endDate || "");

  // Calendar view navigation (Year and Month)
  const [viewYear, setViewYear] = useState<number>(2026);
  const [viewMonth, setViewMonth] = useState<number>(11); // 1-12 (Nov = 11)

  // Initialize or sync with incoming props
  useEffect(() => {
    setSelectedPreset(period || "all");
    setTempStart(startDate || "");
    setTempEnd(endDate || "");

    if (startDate) {
      const [y, m] = startDate.split("-").map(Number);
      if (y && m) {
        setViewYear(y);
        setViewMonth(m);
      }
    } else {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth() + 1);
    }
  }, [startDate, endDate, period, isOpen]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleEscape);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleSelectPreset = (p: PresetOption) => {
    setSelectedPreset(p.key);
    if (p.key === "custom") {
      // Keep existing custom dates or default to today
      return;
    }
    const range = p.getRange();
    setTempStart(range.start);
    setTempEnd(range.end);

    // Update calendar view to range start
    const [y, m] = range.start.split("-").map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m);
    }
  };

  const handleDateClick = (dateStr: string) => {
    setSelectedPreset("custom");

    if (!tempStart || (tempStart && tempEnd)) {
      // First click: set start date
      setTempStart(dateStr);
      setTempEnd("");
    } else if (tempStart && !tempEnd) {
      // Second click: set end date
      if (dateStr < tempStart) {
        setTempEnd(tempStart);
        setTempStart(dateStr);
      } else {
        setTempEnd(dateStr);
      }
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleApply = () => {
    let finalStart = tempStart;
    let finalEnd = tempEnd;

    if (tempStart && !tempEnd) {
      finalEnd = tempStart;
    }

    let label = "";
    if (selectedPreset === "all" || (!finalStart && !finalEnd)) {
      onClear();
      setIsOpen(false);
      return;
    }

    const foundPreset = presets.find((p) => p.key === selectedPreset);
    if (foundPreset && foundPreset.key !== "custom") {
      label = `${foundPreset.label} (${toDisplayDate(finalStart)} - ${toDisplayDate(finalEnd)})`;
    } else {
      label = `${toDisplayDate(finalStart)} - ${toDisplayDate(finalEnd)}`;
    }

    onApply(finalStart, finalEnd, selectedPreset, label);
    setIsOpen(false);
  };

  const handleCancel = () => {
    setIsOpen(false);
  };

  // Build calendar month grid
  const monthName = new Intl.DateTimeFormat("en-US", { month: "short" }).format(
    new Date(viewYear, viewMonth - 1, 1)
  );

  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0 is Sun
  // Monday-based offset: 0 for Mon, 6 for Sun
  const startOffset = firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1;

  // Previous month fill
  const prevMonthDays = new Date(viewYear, viewMonth - 1, 0).getDate();
  const calendarCells: Array<{ day: number; currentMonth: boolean; dateStr: string }> = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const prevM = viewMonth === 1 ? 12 : viewMonth - 1;
    const prevY = viewMonth === 1 ? viewYear - 1 : viewYear;
    calendarCells.push({
      day: d,
      currentMonth: false,
      dateStr: `${prevY}-${String(prevM).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({
      day: d,
      currentMonth: true,
      dateStr: `${viewYear}-${String(viewMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    });
  }

  // Next month fill to complete 35 or 42 cells
  const remaining = (7 - (calendarCells.length % 7)) % 7;
  for (let d = 1; d <= remaining; d++) {
    const nextM = viewMonth === 12 ? 1 : viewMonth + 1;
    const nextY = viewMonth === 12 ? viewYear + 1 : viewYear;
    calendarCells.push({
      day: d,
      currentMonth: false,
      dateStr: `${nextY}-${String(nextM).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    });
  }

  // Display label for the trigger button
  let triggerText = "All Time";
  if (period !== "all" && startDate && endDate) {
    if (startDate === endDate) {
      triggerText = toDisplayDate(startDate);
    } else {
      triggerText = `${toDisplayDate(startDate)} - ${toDisplayDate(endDate)}`;
    }
  }

  const presetClass = (active: boolean) =>
    cn(
      "focus-ring shrink-0 rounded-md px-3 py-1.5 text-left text-sm transition-colors",
      active ? "bg-accent-soft font-medium text-accent-strong" : "text-ink-2 hover:bg-canvas hover:text-ink"
    );

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          controlClass,
          "flex h-9 items-center justify-between gap-2 px-3 sm:w-auto",
          period !== "all" && "border-accent-line bg-accent-soft font-medium text-accent-strong hover:border-accent"
        )}
      >
        <span className="truncate sm:max-w-[220px]">{triggerText}</span>
        <CalendarIcon className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Choose dates"
          className="motion-ui fixed inset-x-3 top-16 z-40 flex max-h-[calc(100dvh-5rem)] animate-pop-in flex-col overflow-y-auto rounded-lg border border-line bg-surface shadow-pop sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-1.5 sm:max-h-none sm:w-[500px]"
        >
          <div className="flex flex-col sm:flex-row">
            <div className="scroll-area flex gap-1 overflow-x-auto border-b border-line p-2 sm:w-40 sm:flex-col sm:border-b-0 sm:border-r">
              <button
                type="button"
                onClick={() => {
                  setSelectedPreset("all");
                  setTempStart("");
                  setTempEnd("");
                }}
                className={presetClass(selectedPreset === "all")}
              >
                All Time
              </button>
              {presets.map((p) => (
                <button key={p.key} type="button" onClick={() => handleSelectPreset(p)} className={presetClass(selectedPreset === p.key)}>
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex-1 p-4">
              <div className="mb-2 flex items-center justify-between">
                <IconButton icon={ChevronLeft} label="Previous month" size="sm" onClick={handlePrevMonth} />
                <span className="num text-sm font-semibold">
                  {monthName} {viewYear}
                </span>
                <IconButton icon={ChevronRight} label="Next month" size="sm" onClick={handleNextMonth} />
              </div>

              <div className="mb-1 grid grid-cols-7 text-center text-2xs font-medium text-ink-2">
                {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center">
                {calendarCells.map((cell) => {
                  const isEdge = tempStart === cell.dateStr || tempEnd === cell.dateStr;
                  const isInRange = tempStart && tempEnd && cell.dateStr > tempStart && cell.dateStr < tempEnd;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      aria-label={toDisplayDate(cell.dateStr)}
                      aria-pressed={isEdge}
                      onClick={() => handleDateClick(cell.dateStr)}
                      className={cn(
                        "focus-ring num h-8 text-xs transition-colors",
                        isEdge
                          ? "rounded-md bg-accent font-medium text-surface"
                          : isInRange
                          ? "bg-accent-soft text-accent-strong"
                          : cell.currentMonth
                          ? "rounded-md text-ink hover:bg-canvas"
                          : "rounded-md text-ink-3 hover:bg-canvas"
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-center text-xs text-ink-2">Select a start date, then an end date.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-subtle px-4 py-3">
            <span className="num text-xs text-ink-2">
              {tempStart && tempEnd
                ? `${toDisplayDate(tempStart)} - ${toDisplayDate(tempEnd)}`
                : tempStart
                ? `Start: ${toDisplayDate(tempStart)}`
                : "All dates included"}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={handleCancel}>Cancel</Button>
              <Button size="sm" variant="primary" onClick={handleApply}>Apply</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
