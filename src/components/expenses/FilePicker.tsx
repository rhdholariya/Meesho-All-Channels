"use client";

import { useRef } from "react";
import { FileText, Image as ImageIcon, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFileUrl } from "@/lib/api-client";
import { FILE_ACCEPT } from "./upload";

export interface SavedFile {
  id: string;
  name: string;
  mime: string;
}

export function FileLink({ file }: { file: SavedFile }) {
  const Icon = file.mime === "application/pdf" ? FileText : ImageIcon;
  return (
    <a
      href={apiFileUrl(`/api/expenses/files/${file.id}`)}
      target="_blank"
      rel="noreferrer"
      className="focus-ring inline-flex max-w-[220px] items-center gap-1.5 rounded border border-accent-line bg-accent-soft px-2 py-1 text-xs font-medium text-accent-strong hover:border-accent"
      title={file.name}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">{file.name}</span>
    </a>
  );
}

export function FilePicker({
  label,
  saved,
  added,
  onAdd,
  onRemoveAdded,
  onRemoveSaved,
}: {
  label: string;
  saved: SavedFile[];
  added: File[];
  onAdd: (files: File[]) => void;
  onRemoveAdded: (index: number) => void;
  onRemoveSaved: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const remove = "focus-ring flex h-5 w-5 items-center justify-center rounded text-ink-2 hover:bg-negative-soft hover:text-negative";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        multiple
        accept={FILE_ACCEPT}
        aria-label={label}
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          onAdd(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <Button size="sm" icon={Paperclip} onClick={() => input.current?.click()}>{label}</Button>
      {saved.map((f) => (
        <span key={f.id} className="inline-flex items-center gap-1">
          <FileLink file={f} />
          <button type="button" className={remove} onClick={() => onRemoveSaved(f.id)} aria-label={`Remove ${f.name}`}>
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </span>
      ))}
      {added.map((f, i) => (
        <span key={`${f.name}${i}`} className="inline-flex items-center gap-1 rounded border border-line bg-canvas px-2 py-1 text-xs">
          <span className="max-w-[160px] truncate" title={f.name}>{f.name}</span>
          <button type="button" className={remove} onClick={() => onRemoveAdded(i)} aria-label={`Remove ${f.name}`}>
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </span>
      ))}
    </div>
  );
}
