"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { Alert, Button, CopyButton, LinkButton, LoadingIndicator, Modal, OverlayFooter } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { LabelPreview } from "./LabelPreview";
import { apiFetch, apiFileUrl } from "@/lib/api-client";

interface LabelInfo {
  id: string;
  awb: string;
  labelType: string;
  fileName: string;
  uploadedAt: string;
}

/** Shows the single label that belongs to one sub order. */
export function LabelViewer({ subOrderNo, onClose }: { subOrderNo: string | null; onClose: () => void }) {
  const [labels, setLabels] = useState<LabelInfo[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [ratio, setRatio] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!subOrderNo) return;
    let current = true;
    setLabels(null);
    setSelected(0);
    setRatio(null);
    setError(null);
    apiFetch(`/api/labels/${subOrderNo}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!current) return;
        if (d.success && d.labels.length) setLabels(d.labels);
        else setError(d.error || "No label has been uploaded for this sub order.");
      })
      .catch(() => current && setError("The label could not be loaded. Check your connection and try again."));
    return () => {
      current = false;
    };
  }, [subOrderNo]);

  const label = labels?.[selected];
  const url = label && apiFileUrl(`/api/labels/${subOrderNo}/pdf?id=${label.id}`);

  return (
    <Modal
      open={!!subOrderNo}
      onClose={onClose}
      size="lg"
      // As wide as the label is at full height. 140px is the header and footer.
      maxWidth={ratio ? `min(42rem, max(22rem, calc((90dvh - 140px) * ${ratio})))` : undefined}
      title={
        <span className="flex items-center gap-1">
          <span className="num">{subOrderNo}</span>
          <CopyButton value={subOrderNo} label="Copy Sub Order ID" />
        </span>
      }
      description={
        label ? (
          <span>
            {label.labelType === "Exchange" ? "Exchange label" : "Shipping label"}
            {label.awb && <span className="num">, AWB {label.awb}</span>}, uploaded {formatDate(label.uploadedAt)}
          </span>
        ) : (
          "Shipping label"
        )
      }
      footer={
        <OverlayFooter className="justify-between">
          <Button onClick={onClose}>Close</Button>
          {url && (
            <div className="flex flex-wrap gap-2">
              <LinkButton href={url} target="_blank" prefetch={false} icon={ExternalLink}>Open</LinkButton>
              <a
                href={`${url}&download=1`}
                className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md border border-accent bg-accent px-3.5 text-sm font-medium text-surface hover:border-accent-strong hover:bg-accent-strong"
              >
                <Download className="h-4 w-4" aria-hidden />
                Download PDF
              </a>
            </div>
          )}
        </OverlayFooter>
      }
    >
      {labels && labels.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-line px-5 py-3">
          {labels.map((l, i) => (
            <Button key={l.id} size="sm" variant={i === selected ? "primary" : "secondary"} aria-pressed={i === selected} onClick={() => setSelected(i)}>
              {l.labelType} {l.awb}
            </Button>
          ))}
        </div>
      )}
      {error ? (
        <div className="p-5">
          <Alert tone="negative" title="Label not available">{error}</Alert>
        </div>
      ) : url ? (
        <LabelPreview key={url} url={url} title={`Label for ${subOrderNo}`} onRatio={setRatio} />
      ) : (
        <LoadingIndicator label="Loading label..." />
      )}
    </Modal>
  );
}
