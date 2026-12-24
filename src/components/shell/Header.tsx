"use client";

import { useEffect, useState } from "react";
import { Calculator, Clock, Menu, Tags } from "lucide-react";
import { Button, IconButton, LinkButton } from "@/components/ui";
import { useLabels } from "@/components/labels/LabelProvider";
import { useOpenMenu } from "./AppLayout";
import { useBusiness } from "@/components/business/BusinessProvider";

/** Date and time in Surat. Rendered after mount so server and browser never disagree. */
function LocalTime() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return null;

  const date = now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const time = now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  return (
    <span className="num hidden items-center gap-1.5 whitespace-nowrap text-xs text-ink-2 xl:inline-flex" title="India Standard Time, Surat">
      <Clock className="h-3.5 w-3.5 text-ink-3" aria-hidden />
      {date}, {time} IST
    </span>
  );
}

/** Page header: the same bar, height and actions on every page. */
export function PageHeader({
  title,
  description,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  breadcrumbs?: React.ReactNode;
}) {
  const openMenu = useOpenMenu();
  const { openUpload } = useLabels();
  const { business } = useBusiness();
  const initials = (business.ownerName || business.businessName).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

  return (
    <header className="sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b border-line bg-surface px-4 py-2 sm:px-6 lg:px-8">
      <IconButton icon={Menu} label="Open menu" onClick={openMenu} className="-ml-2 lg:hidden" />

      <div className="min-w-0 flex-1">
        {breadcrumbs}
        <h1 className="truncate text-lg font-semibold leading-tight tracking-tight sm:text-2xl sm:leading-7" title={title}>{title}</h1>
        {description && (
          <p className="hidden truncate text-sm text-ink-2 sm:block" title={description}>{description}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <LocalTime />
        <Button variant="primary" size="sm" icon={Tags} onClick={openUpload} aria-label="Upload Labels" title="Upload Labels">
          <span className="hidden md:inline">Upload Labels</span>
        </Button>
        <LinkButton href="/calculator" icon={Calculator} size="sm" aria-label="Margin Calculator">
          <span className="hidden md:inline">Margin Calculator</span>
        </LinkButton>
        <div className="flex items-center gap-2.5 sm:border-l sm:border-line sm:pl-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-medium text-surface" aria-hidden>
            {initials}
          </span>
          <span className="hidden text-left 2xl:block">
            <span className="block whitespace-nowrap text-sm font-medium leading-4">{business.ownerName || business.businessName}</span>
            <span className="block whitespace-nowrap text-xs text-ink-2">
              {[business.ownerName && business.businessName, business.city].filter(Boolean).join(", ")}
            </span>
          </span>
        </div>
      </div>
    </header>
  );
}
