"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, Eye, Pencil, Plus, ShieldAlert, ShieldCheck, UploadCloud } from "lucide-react";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  ActiveFilters,
  Button,
  Column,
  ContentSection,
  CopyId,
  CurrencyDisplay,
  CurrencyInput,
  DataTable,
  DateCell,
  DetailList,
  Drawer,
  EmptyState,
  FilterDropdown,
  FormField,
  Input,
  LinkButton,
  MetricCard,
  MetricGroup,
  Modal,
  OverlayBody,
  OverlayFooter,
  OverlayForm,
  PageContainer,
  Pagination,
  SearchInput,
  Select,
  StackedCell,
  StatusBadge,
  SubHeading,
  TableSummary,
  Tag,
  Textarea,
  useToast,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { formatCurrency, formatDate, formatDateOnly, formatNumber } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

const RESOLUTIONS = [
  { value: "Under Review", label: "Under Review" },
  { value: "Additional Information Required", label: "Additional Information Required" },
  { value: "Submitted", label: "Submitted (Under Review)" },
  { value: "Approved", label: "Approved (Awaiting Payout)" },
  { value: "Partially Approved", label: "Partially Approved" },
  { value: "Paid", label: "Paid (Credited to Bank)" },
  { value: "Rejected", label: "Rejected" },
  { value: "Closed", label: "Closed" },
];

/** Days left to reopen a ticket, or null when the channel gives no date or it has passed. */
function reopenDaysLeft(c: any): number | null {
  if (!c.reopenUntil) return null;
  const days = Math.ceil((new Date(c.reopenUntil).getTime() + 86400000 - Date.now()) / 86400000);
  return days > 0 ? days : null;
}

const claimAmountText = (c: any) => (c.claimAmount > 0 ? <CurrencyDisplay value={c.claimAmount} className="font-medium" /> : <span className="text-ink-2">Not set</span>);

export default function ClaimsPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<any>({});
  const [claims, setClaims] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [status, setStatus] = useState("ALL");
  const [claimType, setClaimType] = useState("ALL");
  const [search, setSearch] = useState("");

  // Create claim modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [subOrderNo, setSubOrderNo] = useState("");
  const [sku, setSku] = useState("");
  const [newClaimType, setNewClaimType] = useState("Damaged Product");
  const [claimAmount, setClaimAmount] = useState("");
  const [claimRef, setClaimRef] = useState("");
  const [notes, setNotes] = useState("");

  // Edit / Status modal state
  const [editingClaim, setEditingClaim] = useState<any>(null);
  const [detailClaim, setDetailClaim] = useState<any>(null);
  const [editClaimAmount, setEditClaimAmount] = useState("");
  const [editStatus, setEditStatus] = useState("Approved");
  const [approvedAmount, setApprovedAmount] = useState("");
  const [rejectedAmount, setRejectedAmount] = useState("");
  const [editRef, setEditRef] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const fetchClaims = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (status !== "ALL") params.append("status", status);
    if (claimType !== "ALL") params.append("claimType", claimType);
    if (search) params.append("search", search);
    params.append("limit", String(limit));
    params.append("offset", String((page - 1) * limit));

    apiFetch(`/api/claims?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setSummary(data.summary);
          setClaims(data.claims);
          setTotal(data.total);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(fetchClaims, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [status, claimType, search, page, limit]);

  const handleCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subOrderNo || !sku || !claimAmount) return;

    setSaving(true);
    const res = await apiFetch("/api/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subOrderNo: subOrderNo.trim(),
        sku: sku.trim(),
        claimType: newClaimType,
        claimAmount: parseFloat(claimAmount),
        claimReference: claimRef,
        notes,
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      toast.success("Claim submitted.");
      setShowCreateModal(false);
      setSubOrderNo("");
      setSku("");
      setClaimAmount("");
      setClaimRef("");
      setNotes("");
      fetchClaims();
    } else {
      toast.error(data.error || "Failed to create claim");
    }
  };

  const handleUpdateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClaim) return;

    setSaving(true);
    const res = await apiFetch(`/api/claims/${editingClaim.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: editStatus,
        claimAmount: parseFloat(editClaimAmount) || 0,
        approvedAmount: parseFloat(approvedAmount) || 0,
        rejectedAmount: parseFloat(rejectedAmount) || 0,
        claimReference: editRef,
        notes: editNotes,
        settlementDate: editStatus === "Paid" ? new Date() : undefined,
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      toast.success("Claim updated.");
      setEditingClaim(null);
      fetchClaims();
    } else {
      toast.error(data.error || "Failed to update claim");
    }
  };

  const openUpdateModal = (c: any) => {
    setEditingClaim(c);
    setEditStatus(c.status);
    setEditClaimAmount(String(c.claimAmount || 0));
    setApprovedAmount(String(c.approvedAmount || (c.ticketId ? 0 : c.claimAmount)));
    setRejectedAmount(String(c.rejectedAmount || 0));
    setEditRef(c.claimReference || "");
    setEditNotes(c.notes || "");
  };

  const firstLoad = loading && summary.totalClaims === undefined;
  const onFilter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const resetFilters = () => {
    setSearch("");
    setStatus("ALL");
    setClaimType("ALL");
    setPage(1);
  };
  const chips = [
    ...(search ? [{ id: "search", label: `Search: "${search}"`, onRemove: () => onFilter(setSearch)("") }] : []),
    ...(status !== "ALL" ? [{ id: "status", label: `Status: ${status}`, onRemove: () => onFilter(setStatus)("ALL") }] : []),
    ...(claimType !== "ALL" ? [{ id: "type", label: `Type: ${claimType}`, onRemove: () => onFilter(setClaimType)("ALL") }] : []),
  ];

  const columns: Column<any>[] = [
    { key: "id", header: channel.orderIdLabel, cell: (c: any) => <SubOrderId value={c.subOrderNo} className="max-w-[240px]" /> },
    {
      key: "ticket",
      header: "Ticket ID",
      cell: (c) => (c.ticketId ? <CopyId value={c.ticketId} label="Copy ticket ID" /> : <span className="text-ink-2">No ticket</span>),
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => (
        <div className="space-y-0.5">
          <StatusBadge status={c.status} />
          {c.ticketStatus && <p className="text-xs text-ink-2">{channel.name}: {c.ticketStatus}</p>}
        </div>
      ),
    },
    { key: "sku", header: "SKU ID", cell: (c) => <Tag title={c.sku}>{c.sku}</Tag> },
    {
      key: "type",
      header: "Claim Type",
      cell: (c) => <StackedCell className="w-[210px]" primary={c.claimType} secondary={c.issue} />,
    },
    { key: "amount", header: "Claim Amount", align: "right", cell: claimAmountText },
    {
      key: "approved",
      header: "Approved Recovery",
      align: "right",
      cell: (c) => <CurrencyDisplay value={c.approvedAmount} muteZero className={c.approvedAmount > 0 ? "font-semibold text-positive" : undefined} />,
    },
    { key: "date", header: "Submission Date", cell: (c) => <DateCell value={c.submittedDate} /> },
    {
      key: "payout",
      header: "Payout Date",
      cell: (c) => (c.settlementDate ? <span className="num">{formatDateOnly(c.settlementDate)}</span> : <span className="text-ink-2">-</span>),
    },
    {
      key: "reopen",
      header: "Reopen Until",
      cell: (c) => {
        const days = reopenDaysLeft(c);
        return c.reopenUntil ? (
          <div>
            <span className="num">{formatDateOnly(c.reopenUntil)}</span>
            <p className={days !== null && days <= 2 ? "text-xs font-medium text-warning" : "text-xs text-ink-2"}>
              {days === null ? "Expired" : `${days} ${days === 1 ? "day" : "days"} left`}
            </p>
          </div>
        ) : (
          <span className="text-ink-2">-</span>
        );
      },
    },
    {
      key: "update",
      header: "Latest Update",
      wrap: true,
      cell: (c) => (
        <div className="line-clamp-2 w-[300px] text-xs text-ink-2" title={c.ticketUpdate || c.notes || undefined}>
          {c.ticketUpdate || c.notes || "-"}
        </div>
      ),
    },
    { key: "ref", header: "Reference No", cell: (c) => <CopyId value={c.claimReference || "-"} label="Copy reference" className="max-w-[200px]" /> },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (c) => (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" icon={Pencil} onClick={() => openUpdateModal(c)}>Update</Button>
          <Button size="sm" icon={Eye} onClick={() => setDetailClaim(c)}>View</Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Claims Management"
        description={`Track damaged parcels, wrong/missing returns, and recovery payouts from ${channel.name}`}
      />

      <PageContainer>
        <MetricGroup columns={4}>
          <MetricCard
            label="Total Claims Filed"
            icon={AlertTriangle}
            loading={firstLoad}
            value={formatNumber(summary.totalClaims || 0)}
            description={`Claimed: ${formatCurrency(summary.totalClaimedAmount || 0)}`}
          />
          <MetricCard
            label="Pending Under Review"
            icon={Clock}
            tone={summary.pendingCount > 0 ? "warning" : "default"}
            loading={firstLoad}
            value={formatNumber(summary.pendingCount || 0)}
            description={`Awaiting ${channel.name} ticket resolution`}
          />
          <MetricCard
            label="Approved Claims"
            icon={CheckCircle2}
            tone="positive"
            loading={firstLoad}
            value={formatCurrency(summary.totalApprovedAmount || 0)}
            description={`${summary.approvedCount || 0} claims successfully approved`}
          />
          <MetricCard
            label="Paid Recovery Credited"
            icon={ShieldCheck}
            loading={firstLoad}
            value={formatCurrency(summary.totalRecoveredPaid || 0)}
            description="Settled into bank account"
          />
        </MetricGroup>

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex min-w-0 grow basis-full flex-wrap gap-2 sm:basis-96">
              <SearchInput
                label="Search claims"
                placeholder={`Search ${channel.orderIdLabel}, Ticket ID, SKU, Issue...`}
                value={search}
                onChange={onFilter(setSearch)}
                className="w-full sm:w-80"
              />
              <FilterDropdown
                label="Status"
                value={status}
                onChange={onFilter(setStatus)}
                allLabel="All Statuses"
                options={["Draft", "Submitted", "Under Review", "Approved", "Partially Approved", "Additional Information Required", "Rejected", "Paid", "Closed"].map((v) => ({ value: v, label: v }))}
              />
              <FilterDropdown
                label="Claim type"
                value={claimType}
                onChange={onFilter(setClaimType)}
                allLabel="All Claim Types"
                options={[
                  { value: "Damaged Product", label: "Damaged Product" },
                  { value: "Missing Product", label: "Missing Product" },
                  { value: "Wrong Product Received", label: "Wrong Product" },
                  { value: "Return Not Received", label: "Return Not Received" },
                  { value: "Lost Shipment", label: "Lost Shipment" },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LinkButton href="/import" icon={UploadCloud}>Upload Claim Tickets</LinkButton>
              <Button variant="primary" icon={Plus} onClick={() => setShowCreateModal(true)}>Submit New Claim</Button>
            </div>
          </div>
          <ActiveFilters chips={chips} onReset={resetFilters} />

          <TableSummary total={total} noun="claims recorded" page={page} pageSize={limit} />
          <DataTable
            label="Claims log"
            columns={columns}
            rows={claims}
            rowKey={(c) => c.id}
            loading={loading}
            empty={
              chips.length
                ? { icon: ShieldAlert, title: "No claims match these filters", action: <Button size="sm" onClick={resetFilters}>Reset All Filters</Button> }
                : {
                    icon: ShieldAlert,
                    title: "No claims recorded yet",
                    description: "Claims raised during return inspections or manual submissions will appear here.",
                  }
            }
          />
          <Pagination
            page={page}
            pageSize={limit}
            total={total}
            onPage={setPage}
            onPageSize={(n) => {
              setLimit(n);
              setPage(1);
            }}
            noun="claims"
          />
        </ContentSection>
      </PageContainer>

      <Drawer
        open={!!detailClaim}
        onClose={() => setDetailClaim(null)}
        title={detailClaim?.ticketId ? `Ticket ${detailClaim.ticketId}` : "Claim details"}
        description={detailClaim && <SubOrderId value={detailClaim.subOrderNo} />}
        footer={
          <OverlayFooter className="justify-between">
            {detailClaim?.orderId ? (
              <LinkButton href={`/orders/${detailClaim.subOrderNo}`} icon={ExternalLink}>View Order</LinkButton>
            ) : (
              <span className="text-xs text-ink-2">Order not imported yet. It links automatically when you upload it.</span>
            )}
            <span className="flex gap-2">
              <Button
                icon={Pencil}
                onClick={() => {
                  openUpdateModal(detailClaim);
                  setDetailClaim(null);
                }}
              >
                Update
              </Button>
              <Button onClick={() => setDetailClaim(null)}>Close</Button>
            </span>
          </OverlayFooter>
        }
      >
        {detailClaim && (
          <OverlayBody className="space-y-6">
            <MetricGroup columns={2}>
              <MetricCard compact label="Claim Amount" value={detailClaim.claimAmount > 0 ? formatCurrency(detailClaim.claimAmount) : "Not set"} />
              <MetricCard
                compact
                label="Approved Recovery"
                tone={detailClaim.approvedAmount > 0 ? "positive" : "default"}
                value={formatCurrency(detailClaim.approvedAmount)}
              />
            </MetricGroup>

            <section className="space-y-3">
              <SubHeading>Claim</SubHeading>
              <DetailList
                items={[
                  { label: "Status", value: <StatusBadge status={detailClaim.status} /> },
                  { label: `${channel.name} Ticket Status`, value: detailClaim.ticketStatus || "-" },
                  { label: "Claim Type", value: detailClaim.claimType },
                  { label: "Issue", value: detailClaim.issue || "-" },
                  { label: "Created", value: formatDate(detailClaim.submittedDate) },
                  { label: "Payout Date", value: formatDateOnly(detailClaim.settlementDate) },
                  { label: "Reopen Until", value: formatDateOnly(detailClaim.reopenUntil) },
                  { label: "CPP Flag", value: detailClaim.cppFlag || "-" },
                  { label: "Reference No", value: detailClaim.claimReference || "-" },
                  { label: "Source", value: detailClaim.ticketId ? `${channel.name} ticket` : detailClaim.source },
                  ...(detailClaim.notes ? [{ label: "Notes", value: detailClaim.notes, wide: true }] : []),
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Product</SubHeading>
              <DetailList
                items={[
                  { label: "Product Name", value: detailClaim.productName || detailClaim.order?.productName || "-", wide: true },
                  { label: "SKU", value: <Tag title={detailClaim.sku}>{detailClaim.sku}</Tag> },
                  { label: "Variation", value: detailClaim.variation || "-" },
                  { label: "Quantity", value: detailClaim.quantity ?? "-" },
                  { label: `${channel.name} PID`, value: detailClaim.meeshoProductId || "-" },
                  { label: "Order Number", value: detailClaim.orderNumber || "-" },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Ticket history</SubHeading>
              {detailClaim.ticketUpdates?.length ? (
                <ol>
                  {detailClaim.ticketUpdates.map((u: any) => (
                    <li key={u.id} className="relative border-l border-line pb-5 pl-5 last:pb-0">
                      <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-accent" aria-hidden />
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <StatusBadge status={u.status} />
                        <span className="num text-xs text-ink-2">Seen {formatDate(u.createdAt)}</span>
                        {u.approvedAmount > 0 && <span className="num text-xs text-positive">Approved {formatCurrency(u.approvedAmount)}</span>}
                      </div>
                      {u.message && <p className="mt-1.5 whitespace-pre-line break-words text-sm text-ink-2">{u.message}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState icon={Clock} className="rounded-lg border border-line py-6" title="No ticket linked" description={`Upload ${channel.name}'s claim ticket file to track updates here.`} />
              )}
            </section>
          </OverlayBody>
        )}
      </Drawer>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title={`Submit New Claim to ${channel.name}`}
        description="Log claim reference and details for damaged or missing shipments."
      >
        <OverlayForm
          onSubmit={handleCreateClaim}
          footer={
            <>
              <Button onClick={() => setShowCreateModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Submit Claim</Button>
            </>
          }
        >
          <FormField label={channel.orderIdLabel} required>
            {(ids) => (
              <Input {...ids} type="text" required placeholder="e.g. 357397100092863040_1" value={subOrderNo} onChange={(e) => setSubOrderNo(e.target.value)} />
            )}
          </FormField>
          <FormField label="Product SKU" required>
            {(ids) => <Input {...ids} type="text" required placeholder="e.g. R00B_L_75" value={sku} onChange={(e) => setSku(e.target.value)} />}
          </FormField>
          <FormField label="Claim Type">
            {(ids) => (
              <Select {...ids} value={newClaimType} onChange={(e) => setNewClaimType(e.target.value)}>
                <option value="Damaged Product">Damaged Product (Torn / Broken)</option>
                <option value="Missing Product">Missing Product (Empty Box)</option>
                <option value="Wrong Product Received">Wrong Product Received</option>
                <option value="Return Not Received">Return Not Received (Lost by Courier)</option>
                <option value="Lost Shipment">Lost Shipment</option>
              </Select>
            )}
          </FormField>
          <FormField label="Claim Amount" required>
            {(ids) => <CurrencyInput {...ids} required placeholder="330.00" value={claimAmount} onChange={(e) => setClaimAmount(e.target.value)} />}
          </FormField>
          <FormField label={`${channel.name} Ticket ID / Reference`}>
            {(ids) => <Input {...ids} type="text" placeholder="e.g. MSH-CLM-98214" value={claimRef} onChange={(e) => setClaimRef(e.target.value)} />}
          </FormField>
          <FormField label="Notes">
            {(ids) => (
              <Textarea
                {...ids}
                rows={2}
                placeholder="Add details, unboxing video link, or photo evidence notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </FormField>
        </OverlayForm>
      </Modal>

      <Modal
        open={!!editingClaim}
        onClose={() => setEditingClaim(null)}
        title={`Update ${channel.name} Claim Status`}
        description={editingClaim && <span className="num">{channel.orderIdLabel}: {editingClaim.subOrderNo}</span>}
      >
        <OverlayForm
          onSubmit={handleUpdateClaim}
          footer={
            <>
              <Button onClick={() => setEditingClaim(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Save Resolution</Button>
            </>
          }
        >
          <FormField label="Resolution Status">
            {(ids) => (
              <Select {...ids} value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                {!RESOLUTIONS.some((r) => r.value === editStatus) && <option value={editStatus}>{editStatus}</option>}
                {RESOLUTIONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField label="Claim Amount" hint={`What you are asking for. ${channel.name}'s ticket file does not include it.`}>
            {(ids) => <CurrencyInput {...ids} min="0" value={editClaimAmount} onChange={(e) => setEditClaimAmount(e.target.value)} />}
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Approved Amount">
              {(ids) => <CurrencyInput {...ids} value={approvedAmount} onChange={(e) => setApprovedAmount(e.target.value)} />}
            </FormField>
            <FormField label="Rejected Amount">
              {(ids) => <CurrencyInput {...ids} value={rejectedAmount} onChange={(e) => setRejectedAmount(e.target.value)} />}
            </FormField>
          </div>
          <FormField label={`${channel.name} Ticket / UTR Reference`}>
            {(ids) => <Input {...ids} type="text" value={editRef} onChange={(e) => setEditRef(e.target.value)} placeholder="e.g. MSH-CLM-98214" />}
          </FormField>
          <FormField label="Resolution Notes">
            {(ids) => (
              <Textarea
                {...ids}
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Add resolution explanation or payout date..."
              />
            )}
          </FormField>
        </OverlayForm>
      </Modal>
    </>
  );
}
