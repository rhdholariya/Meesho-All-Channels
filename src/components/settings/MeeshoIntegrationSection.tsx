"use client";

import { useState, useEffect } from "react";
import { Clock, ExternalLink, Lock, LogOut, RefreshCw, RotateCw, ShieldCheck } from "lucide-react";
import {
  Alert,
  Button,
  Column,
  ContentSection,
  DataTable,
  DateCell,
  DetailList,
  FormField,
  IconButton,
  MetricCard,
  MetricGroup,
  Select,
  StatusBadge,
  SubHeading,
  Switch,
  useConfirm,
} from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

interface MeeshoStatus {
  connected: boolean;
  sessionStatus: "ACTIVE" | "EXPIRED" | "DISCONNECTED";
  sellerName: string;
  lastSyncAt: string | null;
  autoSyncEnabled: boolean;
  syncIntervalHours: number;
  hasSessionFile: boolean;
}

interface SyncLog {
  id: string;
  syncType: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED" | "RUNNING";
  startedAt: string;
  completedAt: string | null;
  ordersSynced: number;
  paymentsSynced: number;
  returnsSynced: number;
  claimsSynced: number;
  failedCount: number;
  errorMessage: string | null;
  errorDetails: string | null;
}

interface SyncMetrics {
  totalLogs: number;
  successLogs: number;
  lastSuccessfulSync: string | null;
  totalOrdersSynced: number;
  totalPaymentsSynced: number;
  totalReturnsSynced: number;
  totalClaimsSynced: number;
  totalFailedCount: number;
}

export default function MeeshoIntegrationSection() {
  const confirm = useConfirm();
  const [status, setStatus] = useState<MeeshoStatus>({
    connected: false,
    sessionStatus: "DISCONNECTED",
    sellerName: "",
    lastSyncAt: null,
    autoSyncEnabled: false,
    syncIntervalHours: 6,
    hasSessionFile: false,
  });

  const [metrics, setMetrics] = useState<SyncMetrics>({
    totalLogs: 0,
    successLogs: 0,
    lastSuccessfulSync: null,
    totalOrdersSynced: 0,
    totalPaymentsSynced: 0,
    totalReturnsSynced: 0,
    totalClaimsSynced: 0,
    totalFailedCount: 0,
  });

  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [syncInProgress, setSyncInProgress] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Fetch initial data
  const loadStatusAndLogs = async () => {
    try {
      setLoading(true);
      const [authRes, logsRes] = await Promise.all([
        apiFetch("/api/meesho/auth"),
        apiFetch("/api/meesho/logs?limit=10"),
      ]);

      const authData = await authRes.json();
      if (authData.success) {
        setStatus({
          connected: authData.connected,
          sessionStatus: authData.sessionStatus,
          sellerName: authData.sellerName,
          lastSyncAt: authData.lastSyncAt,
          autoSyncEnabled: authData.autoSyncEnabled,
          syncIntervalHours: authData.syncIntervalHours,
          hasSessionFile: authData.hasSessionFile,
        });
      }

      const logsData = await logsRes.json();
      if (logsData.success) {
        setLogs(logsData.logs || []);
        if (logsData.metrics) {
          setMetrics(logsData.metrics);
        }
      }
    } catch (err: any) {
      console.error("Failed to load Meesho status:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatusAndLogs();
  }, []);

  // Connect Account (launches interactive login in separate browser)
  const handleConnect = async () => {
    try {
      setActionLoading("connecting");
      setSyncFeedback({
        type: "info",
        message:
          "Opening Meesho Login window... Please enter your login credentials, OTP, or CAPTCHA in the browser window.",
      });

      const res = await apiFetch("/api/meesho/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect" }),
      });

      const data = await res.json();
      if (data.success) {
        setSyncFeedback({
          type: "success",
          message: data.message || "Meesho Seller session authenticated successfully!",
        });
        await loadStatusAndLogs();
      } else {
        setSyncFeedback({
          type: "error",
          message: data.message || data.error || "Failed to authenticate session.",
        });
      }
    } catch (err: any) {
      setSyncFeedback({
        type: "error",
        message: err.message || "Failed to initiate login.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Disconnect Account
  const handleDisconnect = async () => {
    const ok = await confirm({
      title: "Disconnect Meesho account",
      message: "Are you sure you want to disconnect your Meesho Seller account?",
      confirmLabel: "Disconnect",
    });
    if (!ok) return;

    try {
      setActionLoading("disconnecting");
      const res = await apiFetch("/api/meesho/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });

      const data = await res.json();
      if (data.success) {
        setSyncFeedback({
          type: "info",
          message: "Meesho account disconnected. Stored session removed.",
        });
        await loadStatusAndLogs();
      } else {
        setSyncFeedback({ type: "error", message: data.message || data.error || "Failed to disconnect." });
      }
    } catch (err: any) {
      setSyncFeedback({
        type: "error",
        message: err.message || "Failed to disconnect.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Verify Session Health
  const handleCheckSession = async () => {
    try {
      setActionLoading("checking");
      const res = await apiFetch("/api/meesho/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      });

      const data = await res.json();
      if (data.success) {
        if (data.isValid) {
          setSyncFeedback({
            type: "success",
            message: "Meesho session is active and verified!",
          });
        } else {
          setSyncFeedback({
            type: "error",
            message: "Meesho session has expired. Please reconnect your account.",
          });
        }
        await loadStatusAndLogs();
      } else {
        setSyncFeedback({ type: "error", message: data.message || data.error || "Failed to check session." });
      }
    } catch (err: any) {
      setSyncFeedback({
        type: "error",
        message: err.message || "Failed to check session.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Trigger Manual Sync Now
  const handleSyncNow = async () => {
    try {
      setSyncInProgress(true);
      setActionLoading("syncing");
      setSyncFeedback({
        type: "info",
        message: "Automated synchronization started. Downloading reports from Meesho Seller Panel...",
      });

      const res = await apiFetch("/api/meesho/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncType: "MANUAL" }),
      });

      const data = await res.json();
      if (data.success && data.result) {
        setSyncFeedback({
          type: data.result.status === "FAILED" ? "error" : "success",
          message: data.result.message || "Synchronization finished.",
        });
        await loadStatusAndLogs();
      } else {
        setSyncFeedback({
          type: "error",
          message: data.error || "Sync encountered an error.",
        });
      }
    } catch (err: any) {
      setSyncFeedback({
        type: "error",
        message: err.message || "Failed to trigger sync.",
      });
    } finally {
      setSyncInProgress(false);
      setActionLoading(null);
    }
  };

  // Save Auto-sync Configuration
  const handleConfigUpdate = async (newAutoSync: boolean, newInterval: number) => {
    try {
      const res = await apiFetch("/api/meesho/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          autoSyncEnabled: newAutoSync,
          syncIntervalHours: newInterval,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setStatus((prev) => ({
          ...prev,
          autoSyncEnabled: data.config.autoSyncEnabled,
          syncIntervalHours: data.config.syncIntervalHours,
        }));
      }
    } catch (err) {
      console.error("Failed to update auto-sync config:", err);
    }
  };

  const active = status.sessionStatus === "ACTIVE";
  const expandedLog = logs.find((l) => l.id === expandedLogId);

  const columns: Column<SyncLog>[] = [
    { key: "time", header: "Timestamp", cell: (l) => <DateCell value={l.startedAt} /> },
    { key: "type", header: "Type", cell: (l) => <span className="text-ink-2">{l.syncType}</span> },
    { key: "status", header: "Status", cell: (l) => <StatusBadge status={l.status} /> },
    { key: "orders", header: "Orders", align: "right", cell: (l) => <span className="num">{l.ordersSynced}</span> },
    { key: "payments", header: "Payments", align: "right", cell: (l) => <span className="num">{l.paymentsSynced}</span> },
    { key: "returns", header: "Returns", align: "right", cell: (l) => <span className="num">{l.returnsSynced}</span> },
    {
      key: "duration",
      header: "Duration",
      align: "right",
      cell: (l) => (
        <span className="num text-ink-2">
          {l.completedAt && l.startedAt
            ? `${Math.max(0.1, (new Date(l.completedAt).getTime() - new Date(l.startedAt).getTime()) / 1000).toFixed(1)}s`
            : "-"}
        </span>
      ),
    },
    {
      key: "details",
      header: "Details",
      align: "right",
      cell: (l) =>
        l.errorMessage || l.errorDetails ? (
          <Button size="sm" aria-expanded={expandedLogId === l.id} onClick={() => setExpandedLogId(expandedLogId === l.id ? null : l.id)}>
            {expandedLogId === l.id ? "Hide Error" : "View Error"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <ContentSection
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            Meesho Seller Panel Integration
            <StatusBadge status={active ? "Active" : status.sessionStatus === "EXPIRED" ? "Expired" : "Disconnected"}>
              {active ? "Active & Connected" : status.sessionStatus === "EXPIRED" ? "Session Expired" : "Disconnected"}
            </StatusBadge>
          </span>
        }
        description="Automated seller data sync, payments reconciliation and return tracking from supplier.meesho.com"
        actions={
          <>
            <a
              href="https://supplier.meesho.com/panel/v3/new/root/login"
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3.5 text-sm font-medium transition-colors hover:bg-subtle"
            >
              Open Seller Panel
              <ExternalLink className="h-4 w-4 text-ink-3" aria-hidden />
            </a>
            <IconButton icon={RotateCw} label="Refresh status" tone="outline" spin={loading} disabled={loading} onClick={loadStatusAndLogs} />
          </>
        }
        bodyClassName="space-y-5 p-4 sm:p-5"
      >
        {syncFeedback && (
          <Alert
            tone={syncFeedback.type === "success" ? "positive" : syncFeedback.type === "error" ? "negative" : "info"}
            loading={syncFeedback.type === "info" && !!actionLoading}
            onDismiss={() => setSyncFeedback(null)}
          >
            {syncFeedback.message}
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5 lg:gap-8">
          <div className="space-y-5 lg:col-span-3">
            <SubHeading>Seller account</SubHeading>
            <DetailList
              items={[
                { label: "Connected Seller Name", value: status.sellerName || "-" },
                { label: "Supplier Hub", value: "panel/v3/new" },
                {
                  label: "Last Successful Sync",
                  wide: true,
                  value: status.lastSyncAt ? formatDate(status.lastSyncAt) : "No successful sync recorded yet",
                },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              {!active ? (
                <Button variant="primary" icon={Lock} loading={actionLoading === "connecting"} onClick={handleConnect}>
                  {actionLoading === "connecting"
                    ? "Waiting for Login..."
                    : status.sessionStatus === "EXPIRED"
                    ? "Re-connect Meesho Account"
                    : "Connect Meesho Account"}
                </Button>
              ) : (
                <>
                  <Button variant="primary" icon={RefreshCw} loading={syncInProgress || actionLoading === "syncing"} onClick={handleSyncNow}>
                    {syncInProgress ? "Syncing Meesho..." : "Sync Now"}
                  </Button>
                  <Button icon={ShieldCheck} loading={actionLoading === "checking"} onClick={handleCheckSession}>
                    {actionLoading === "checking" ? "Verifying..." : "Verify Session"}
                  </Button>
                  <Button variant="ghost" icon={LogOut} loading={actionLoading === "disconnecting"} onClick={handleDisconnect} className="text-negative hover:text-negative-strong">
                    Disconnect
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-4 border-t border-line pt-5 lg:col-span-2 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <SubHeading>Automatic sync schedule</SubHeading>
            <div className="flex items-center justify-between gap-4 text-sm">
              <div>
                <p className="font-medium">Background Automation</p>
                <p className="text-xs text-ink-2">Periodic headless data sync</p>
              </div>
              <Switch
                label="Background automation"
                checked={status.autoSyncEnabled}
                onChange={(checked) => handleConfigUpdate(checked, status.syncIntervalHours)}
              />
            </div>
            <FormField
              label="Sync Interval"
              hint="Data is synced incrementally using deduplicated Sub Order IDs. No duplicate orders will be created."
            >
              {(ids) => (
                <Select
                  {...ids}
                  value={status.syncIntervalHours}
                  disabled={!status.autoSyncEnabled}
                  onChange={(e) => handleConfigUpdate(status.autoSyncEnabled, parseInt(e.target.value))}
                >
                  <option value={1}>Every 1 Hour (High Frequency)</option>
                  <option value={3}>Every 3 Hours</option>
                  <option value={6}>Every 6 Hours (Recommended)</option>
                  <option value={12}>Every 12 Hours</option>
                  <option value={24}>Once Daily (Every 24 Hours)</option>
                </Select>
              )}
            </FormField>
          </div>
        </div>
      </ContentSection>

      <MetricGroup columns="4c">
        <MetricCard compact label="Orders Synced" loading={loading} value={formatNumber(metrics.totalOrdersSynced)} />
        <MetricCard compact label="Payments Reconciled" loading={loading} value={formatNumber(metrics.totalPaymentsSynced)} />
        <MetricCard compact label="Returns Processed" loading={loading} value={formatNumber(metrics.totalReturnsSynced)} />
        <MetricCard compact label="Sync Jobs Run" loading={loading} value={formatNumber(metrics.totalLogs)} />
      </MetricGroup>

      <ContentSection title="Sync Audit History & Error Logs" description={`Showing last ${logs.length} runs`}>
        <DataTable
          compact
          label="Sync history"
          columns={columns}
          rows={logs}
          rowKey={(l) => l.id}
          loading={loading}
          empty={{
            icon: Clock,
            title: "No synchronization history recorded yet",
            description: "Connect your account and click Sync Now to begin.",
          }}
        />
        {expandedLog && (
          <div className="border-t border-line p-4">
            <Alert tone="negative" title="Error information" onDismiss={() => setExpandedLogId(null)}>
              <p className="whitespace-pre-wrap break-words">
                {expandedLog.errorMessage || expandedLog.errorDetails || "No detailed error message provided."}
              </p>
            </Alert>
          </div>
        )}
      </ContentSection>
    </div>
  );
}
