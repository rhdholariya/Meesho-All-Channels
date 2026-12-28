"use client";

/**
 * Connecting a Flipkart business to the Seller API, so its reports arrive on their own.
 *
 * None of this has run against the live API: the key for the account it was written for
 * was still waiting for Flipkart's approval. The wording below says so plainly rather than
 * implying the connection is known to work.
 */

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  Alert,
  Button,
  Checkbox,
  ContentSection,
  FormField,
  Input,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { apiFetch } from "@/lib/api-client";
import { formatDate } from "@/lib/utils";

interface Config {
  flipkartApiKey: string | null;
  flipkartAutoSyncEnabled: boolean;
  flipkartLastSyncAt: string | null;
  flipkartApiStatus: string;
  flipkartApiMessage: string | null;
  hasSecret: boolean;
}

const EXPLAIN: Record<string, string> = {
  NOT_CONNECTED: "No key saved yet.",
  PENDING_APPROVAL: "Flipkart has not approved this key yet. They call or email the registered contact, usually within 7 working days.",
  ACTIVE: "Flipkart issued a token with this key.",
  ERROR: "The last attempt failed.",
};

export default function FlipkartApiSection() {
  const toast = useToast();
  const [config, setConfig] = useState<Config | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [outcomes, setOutcomes] = useState<{ label: string; ok: boolean; detail: string }[] | null>(null);

  const load = () =>
    apiFetch("/api/flipkart/config")
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) return;
        setConfig(d.config);
        setApiKey(d.config.flipkartApiKey ?? "");
      });

  useEffect(() => {
    load();
  }, []);

  const save = async (changes: Record<string, unknown>) => {
    setSaving(true);
    const data = await apiFetch("/api/flipkart/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    }).then((r) => r.json());
    setSaving(false);
    if (!data.success) return toast.error(data.error || "Could not save");
    if (data.check) data.check.ok ? toast.success(data.check.message) : toast.error(data.check.message);
    else toast.success("Saved");
    setApiSecret("");
    load();
  };

  const sync = async () => {
    setSyncing(true);
    setOutcomes(null);
    const data = await apiFetch("/api/flipkart/sync", { method: "POST" }).then((r) => r.json());
    setSyncing(false);
    if (!data.success) return toast.error(data.error || "The sync failed");
    setOutcomes(data.outcomes);
    toast.success("Sync finished");
    load();
  };

  if (!config) return <LoadingIndicator />;

  return (
    <div className="space-y-5">
      <Alert tone="warning" title="Not yet proven against Flipkart">
        This connection was built while the key for this account was still awaiting Flipkart&apos;s
        approval, so no call has ever succeeded. Treat the first sync as the real test.
      </Alert>

      <ContentSection
        title="Flipkart Seller API"
        description="Pulls the orders, returns, profit and loss and settled transaction reports every morning, so there is nothing to upload by hand."
        bodyClassName="space-y-4 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={config.flipkartApiStatus.replace(/_/g, " ")} />
          <span className="text-sm text-ink-2">{EXPLAIN[config.flipkartApiStatus] ?? ""}</span>
        </div>
        {config.flipkartApiMessage && (
          <Alert tone={config.flipkartApiStatus === "PENDING_APPROVAL" ? "warning" : "negative"}>{config.flipkartApiMessage}</Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="API Key" hint="Seller Hub > Manage Profile > Developer Access > Self Access">
            {(ids) => <Input {...ids} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Paste the API key" />}
          </FormField>
          <FormField label="Secret" hint={config.hasSecret ? "A secret is saved. Type a new one to replace it." : "Use Copy Secret in the Seller Hub."}>
            {(ids) => (
              <Input {...ids} type="password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} placeholder={config.hasSecret ? "••••••••" : "Paste the secret"} />
            )}
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" loading={saving} onClick={() => save({ apiKey, ...(apiSecret ? { apiSecret } : {}) })}>
            Save and test
          </Button>
          <Button variant="secondary" icon={RefreshCw} loading={syncing} disabled={!config.hasSecret} onClick={sync}>
            Sync now
          </Button>
          {config.flipkartLastSyncAt && <span className="text-sm text-ink-2">Last sync {formatDate(config.flipkartLastSyncAt)}</span>}
        </div>

        <Checkbox
          label="Sync every morning without being asked"
          checked={config.flipkartAutoSyncEnabled}
          onChange={(checked: boolean) => save({ autoSync: checked })}
        />
        <p className="text-xs text-ink-2">
          The schedule runs at 8am India time. It only does anything once Flipkart has approved the key.
        </p>
      </ContentSection>

      {outcomes && (
        <ContentSection title="Last sync" bodyClassName="p-4 sm:p-5">
          <ul className="space-y-2 text-sm">
            {outcomes.map((o) => (
              <li key={o.label} className="flex gap-3">
                <span className={o.ok ? "text-positive" : "text-negative"}>{o.ok ? "✓" : "✗"}</span>
                <span className="font-medium">{o.label}</span>
                <span className="text-ink-2">{o.detail}</span>
              </li>
            ))}
          </ul>
        </ContentSection>
      )}
    </div>
  );
}
