"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  ActiveFilters,
  Alert,
  Button,
  Checkbox,
  Column,
  ContentSection,
  CopyId,
  CurrencyDisplay,
  CurrencyInput,
  DataTable,
  DateCell,
  DateRangePicker,
  DetailList,
  Drawer,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  FinancialSummary,
  FormField,
  IconButton,
  Input,
  LinkButton,
  LoadingIndicator,
  MetricCard,
  MetricGroup,
  Modal,
  OverlayBody,
  OverlayFooter,
  OverlayForm,
  PageContainer,
  Pagination,
  RowTone,
  SearchInput,
  Select,
  StackedCell,
  StatusBadge,
  StatusNav,
  SubHeading,
  TableSummary,
  Tabs,
  Tag,
  Textarea,
  iconButtonClass,
  useToast,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { cn, formatCurrency, formatDate, formatDateOnly, formatNumber } from "@/lib/utils";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";

const CLAIM_TYPES = ["Damaged Product", "Missing Product", "Wrong Product Received", "Lost Shipment", "Partial Product Received"];

const UPDATE_STATUSES = [
  { value: "Under Review", label: "Under Review" },
  { value: "Additional Information Required", label: "Additional Information Required" },
  { value: "Approved", label: "Approved" },
  { value: "Paid", label: "Paid / Settled" },
  { value: "Rejected", label: "Rejected" },
];

const toOption = (value: string) => ({ value, label: value });

/** Lost parcels and charged customer returns need action; RTOs are free but still open. */
function rowTone(r: any): RowTone | undefined {
  if (r.returnStatus === "Lost" || r.returnType === "Customer Return") return "negative";
  if (r.returnType === "Courier RTO") return "warning";
}

function returnTimeline(details: any) {
  const rec = details.returnRecord;
  return [
    {
      title: "Order Placed & Dispatched",
      date: formatDate(details.order?.orderDate),
      done: true,
      desc: "Order packaged and handed over to courier.",
    },
    {
      title: `Return Initiated (${rec?.returnType})`,
      date: formatDate(rec?.createdPickedUpDate),
      done: true,
      desc: rec?.returnReason || "Reverse pickup initiated",
    },
    {
      title: "In Transit Reverse Movement",
      date: "Updated via Courier AWB",
      done: ["In Transit", "Out for Delivery", "Delivered", "Lost"].includes(rec?.returnStatus),
      desc: `Courier: ${rec?.courierName || "N/A"}`,
    },
    {
      title: "Warehouse Delivery & Inspection",
      date: formatDateOnly(rec?.expectedDeliveryDate),
      done: rec?.returnStatus === "Delivered",
      desc: `Current Inspection: ${rec?.inventoryRecoveryStatus || "Pending"}`,
    },
  ];
}

export default function ReturnsPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();

  // Main view navigation: Return Tracking vs Claim Tracking
  const [mainTab, setMainTab] = useState<"return_tracking" | "claim_tracking">("return_tracking");

  // Return Tracking sub-tabs
  const [activeTab, setActiveTab] = useState("all");
  const [returnType, setReturnType] = useState("ALL");
  const [returnStatus, setReturnStatus] = useState("ALL");
  const [inspectionStatusFilter, setInspectionStatusFilter] = useState("ALL");
  const [claimStatusFilter, setClaimStatusFilter] = useState("ALL");
  const [courierPartner, setCourierPartner] = useState("ALL");

  // Search & Date filters
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [period, setPeriod] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dateLabel, setDateLabel] = useState("");

  // Pagination & Sorting
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Server state
  const [summary, setSummary] = useState<any>({});
  const [returns, setReturns] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [availableCouriers, setAvailableCouriers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Claims Tracking state
  const [claims, setClaims] = useState<any[]>([]);
  const [claimsTotal, setClaimsTotal] = useState(0);
  const [claimsSummary, setClaimsSummary] = useState<any>({});
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimStatusSubFilter, setClaimStatusSubFilter] = useState("ALL");
  const [claimTypeSubFilter, setClaimTypeSubFilter] = useState("ALL");
  const [claimsSearch, setClaimsSearch] = useState("");

  // Inspection Modal state
  const [inspectModalReturn, setInspectModalReturn] = useState<any>(null);
  const [inspectOutcome, setInspectOutcome] = useState("Sellable");
  const [productCondition, setProductCondition] = useState<string>("Good");
  const [originalProductReceived, setOriginalProductReceived] = useState(true);
  const [sellableQty, setSellableQty] = useState(1);
  const [damagedQty, setDamagedQty] = useState(0);
  const [missingQty, setMissingQty] = useState(0);
  const [createClaim, setCreateClaim] = useState(false);
  const [claimReason, setClaimReason] = useState("");
  const [claimAmountInput, setClaimAmountInput] = useState<number>(399);
  const [inspectNotes, setInspectNotes] = useState("");
  const [inspectingSaving, setInspectingSaving] = useState(false);

  // Return Details Slide-over Drawer
  const [selectedReturnDetails, setSelectedReturnDetails] = useState<any>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Claim Update / File New Claim Modal
  const [claimToUpdate, setClaimToUpdate] = useState<any>(null);
  const [updateClaimStatus, setUpdateClaimStatus] = useState("Approved");
  const [updateApprovedAmount, setUpdateApprovedAmount] = useState<number>(0);
  const [updateClaimNotes, setUpdateClaimNotes] = useState("");
  const [updatingClaim, setUpdatingClaim] = useState(false);

  const [newClaimModalOpen, setNewClaimModalOpen] = useState(false);
  const [newClaimSubOrderNo, setNewClaimSubOrderNo] = useState("");
  const [newClaimSku, setNewClaimSku] = useState("");
  const [newClaimType, setNewClaimType] = useState("Damaged Product");
  const [newClaimAmount, setNewClaimAmount] = useState(399);
  const [newClaimNotes, setNewClaimNotes] = useState("");
  const [submittingNewClaim, setSubmittingNewClaim] = useState(false);

  // 1. Fetch Returns list
  const fetchReturns = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (activeTab !== "all") params.append("tab", activeTab);
    if (returnType !== "ALL") params.append("returnType", returnType);
    if (returnStatus !== "ALL") params.append("returnStatus", returnStatus);
    if (inspectionStatusFilter !== "ALL") params.append("inspectionStatus", inspectionStatusFilter);
    if (claimStatusFilter !== "ALL") params.append("claimStatus", claimStatusFilter);
    if (courierPartner !== "ALL") params.append("courierPartner", courierPartner);
    if (search.trim()) params.append("search", search.trim());
    if (startDate) params.append("startDate", startDate);
    if (endDate) params.append("endDate", endDate);

    params.append("page", String(page));
    params.append("limit", String(limit));
    params.append("sortBy", sortBy);
    params.append("sortOrder", sortOrder);

    apiFetch(`/api/returns?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setSummary(data.summary || {});
          setReturns(data.returns || []);
          setTotal(data.total || 0);
          if (data.availableCouriers && Array.isArray(data.availableCouriers)) {
            setAvailableCouriers(data.availableCouriers);
          }
        }
      })
      .catch((err) => console.error("Error fetching returns:", err))
      .finally(() => setLoading(false));
  }, [
    activeTab,
    returnType,
    returnStatus,
    inspectionStatusFilter,
    claimStatusFilter,
    courierPartner,
    search,
    startDate,
    endDate,
    page,
    limit,
    sortBy,
    sortOrder,
  ]);

  // 2. Fetch Claims list
  const fetchClaims = useCallback(() => {
    setClaimsLoading(true);
    const params = new URLSearchParams();
    if (claimStatusSubFilter !== "ALL") params.append("status", claimStatusSubFilter);
    if (claimTypeSubFilter !== "ALL") params.append("claimType", claimTypeSubFilter);
    if (claimsSearch.trim()) params.append("search", claimsSearch.trim());
    params.append("limit", "50");

    apiFetch(`/api/claims?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setClaims(data.claims || []);
          setClaimsTotal(data.total || 0);
          setClaimsSummary(data.summary || {});
        }
      })
      .catch((err) => console.error("Error fetching claims:", err))
      .finally(() => setClaimsLoading(false));
  }, [claimStatusSubFilter, claimTypeSubFilter, claimsSearch]);

  useEffect(() => {
    fetchReturns();
  }, [fetchReturns]);

  useEffect(() => {
    if (mainTab === "claim_tracking") {
      fetchClaims();
    }
  }, [mainTab, fetchClaims]);

  // Handle Search submit
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  // Handle Reset Filters
  const handleResetFilters = () => {
    setActiveTab("all");
    setReturnType("ALL");
    setReturnStatus("ALL");
    setInspectionStatusFilter("ALL");
    setClaimStatusFilter("ALL");
    setCourierPartner("ALL");
    setSearch("");
    setSearchInput("");
    setPeriod("all");
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setPage(1);
  };

  // Handle Date range apply
  const handleDateApply = (start: string, end: string, _periodKey: string, label: string) => {
    setStartDate(start);
    setEndDate(end);
    setDateLabel(label);
    setPeriod("custom");
    setPage(1);
  };

  const handleDateClear = () => {
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setPeriod("all");
    setPage(1);
  };

  // Open Inspection Modal
  const handleOpenInspection = (ret: any) => {
    setInspectModalReturn(ret);
    const currentStatus = ret.inventoryRecoveryStatus || "Sellable";
    setInspectOutcome(
      ["Sellable", "Damaged", "Missing", "Disposed"].includes(currentStatus)
        ? currentStatus
        : "Sellable"
    );
    setProductCondition(
      currentStatus === "Damaged"
        ? "Damaged"
        : currentStatus === "Missing"
        ? "Missing Product"
        : "Good"
    );
    setOriginalProductReceived(true);
    setSellableQty(ret.sellableQty ?? (ret.order?.quantity || 1));
    setDamagedQty(ret.damagedQty ?? 0);
    setMissingQty(ret.missingQty ?? 0);
    setCreateClaim(ret.damagedQty > 0 || ret.missingQty > 0);
    setClaimAmountInput(ret.order?.listingPrice || 399);
    setClaimReason(
      ret.damagedQty > 0
        ? "Customer returned damaged/used product"
        : ret.missingQty > 0
        ? "Parcel received empty or missing units"
        : ""
    );
    setInspectNotes(ret.inspectionNotes || "");
  };

  // Save Return Inspection
  const handleSaveInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectModalReturn) return;
    setInspectingSaving(true);

    try {
      const res = await apiFetch("/api/returns/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          returnId: inspectModalReturn.id,
          inspectionStatus: inspectOutcome,
          productCondition,
          originalProductReceived,
          sellableQty: Number(sellableQty),
          damagedQty: Number(damagedQty),
          missingQty: Number(missingQty),
          createClaim,
          claimReason,
          claimAmount: Number(claimAmountInput),
          notes: inspectNotes,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setInspectModalReturn(null);
        toast.success("Inspection saved.");
        fetchReturns();
        if (mainTab === "claim_tracking") fetchClaims();
      } else {
        toast.error(data.error || "Failed to process return inspection");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error while saving inspection");
    } finally {
      setInspectingSaving(false);
    }
  };

  // Open Return Details Drawer
  const handleOpenDetails = async (ret: any) => {
    setDetailsLoading(true);
    setSelectedReturnDetails(null);
    try {
      const res = await apiFetch(`/api/returns/${ret.id}`);
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedReturnDetails(data.data);
      } else {
        setSelectedReturnDetails({
          returnRecord: ret,
          order: ret.order,
          financials: {
            totalPadtar: ret.totalPadtar || 0,
            returnShippingFee: ret.returnShippingFee || 0,
            recoveredValue: ret.recoveredValue || 0,
            claimRecovery: ret.claimRecovery || 0,
            financialLoss: ret.netFinancialLoss || 0,
            expectedSettlement: ret.order?.expectedSettlement || 0,
            actualSettlement: ret.order?.actualSettlement || 0,
          },
        });
      }
    } catch (err) {
      console.error("Error loading return details:", err);
    } finally {
      setDetailsLoading(false);
    }
  };

  // Save Claim Update
  const handleSaveClaimUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimToUpdate) return;
    setUpdatingClaim(true);

    try {
      const res = await apiFetch(`/api/claims/${claimToUpdate.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: updateClaimStatus,
          approvedAmount: Number(updateApprovedAmount),
          notes: updateClaimNotes,
          settlementDate: new Date(),
        }),
      });

      const data = await res.json();
      if (data.success) {
        setClaimToUpdate(null);
        toast.success("Claim updated.");
        fetchClaims();
        fetchReturns();
      } else {
        toast.error(data.error || "Failed to update claim");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to update claim");
    } finally {
      setUpdatingClaim(false);
    }
  };

  // Submit New Claim
  const handleCreateNewClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClaimSubOrderNo.trim()) {
      toast.error(`${channel.orderIdLabel} is required`);
      return;
    }
    setSubmittingNewClaim(true);

    try {
      const res = await apiFetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subOrderNo: newClaimSubOrderNo.trim(),
          sku: newClaimSku.trim() || undefined,
          claimType: newClaimType,
          claimAmount: Number(newClaimAmount),
          claimReference: `CLM-${Date.now().toString().slice(-6)}`,
          status: "Submitted",
          notes: newClaimNotes,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setNewClaimModalOpen(false);
        toast.success("Claim filed.");
        setNewClaimSubOrderNo("");
        setNewClaimSku("");
        setNewClaimNotes("");
        fetchClaims();
        fetchReturns();
      } else {
        toast.error(data.error || "Failed to file claim");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to file claim");
    } finally {
      setSubmittingNewClaim(false);
    }
  };

  // Active filter chips list for quick dismissal
  const activeChips = useMemo(() => {
    const list: Array<{ id: string; label: string; onRemove: () => void }> = [];

    if (search.trim()) {
      list.push({
        id: "search",
        label: `Search: "${search.trim()}"`,
        onRemove: () => {
          setSearch("");
          setSearchInput("");
          setPage(1);
        },
      });
    }

    if (period !== "all" && (startDate || endDate)) {
      list.push({
        id: "date",
        label: `Date: ${dateLabel || `${startDate} - ${endDate}`}`,
        onRemove: () => {
          handleDateClear();
        },
      });
    }

    if (activeTab !== "all") {
      const tabLabels: Record<string, string> = {
        in_transit: "In Transit",
        out_for_delivery: "Out for Delivery",
        delivered: "Delivered Back",
        lost: "Lost / Missing",
        no_return_no_charge: "No Return No Charge",
        disposed: "Disposed",
      };
      list.push({
        id: "tab",
        label: `Tracking: ${tabLabels[activeTab] || activeTab}`,
        onRemove: () => {
          setActiveTab("all");
          setPage(1);
        },
      });
    }

    if (returnType !== "ALL") {
      list.push({
        id: "returnType",
        label: `Type: ${returnType}`,
        onRemove: () => {
          setReturnType("ALL");
          setPage(1);
        },
      });
    }

    if (returnStatus !== "ALL") {
      list.push({
        id: "returnStatus",
        label: `Return Status: ${returnStatus}`,
        onRemove: () => {
          setReturnStatus("ALL");
          setPage(1);
        },
      });
    }

    if (inspectionStatusFilter !== "ALL") {
      list.push({
        id: "inspectionStatus",
        label: `Inspection: ${inspectionStatusFilter}`,
        onRemove: () => {
          setInspectionStatusFilter("ALL");
          setPage(1);
        },
      });
    }

    if (claimStatusFilter !== "ALL") {
      list.push({
        id: "claimStatus",
        label: `Claim Status: ${claimStatusFilter}`,
        onRemove: () => {
          setClaimStatusFilter("ALL");
          setPage(1);
        },
      });
    }

    if (courierPartner !== "ALL") {
      list.push({
        id: "courier",
        label: `Courier: ${courierPartner}`,
        onRemove: () => {
          setCourierPartner("ALL");
          setPage(1);
        },
      });
    }

    return list;
  }, [
    search,
    period,
    startDate,
    endDate,
    dateLabel,
    activeTab,
    returnType,
    returnStatus,
    inspectionStatusFilter,
    claimStatusFilter,
    courierPartner,
  ]);

  const onFilter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const firstLoad = loading && summary.totalReturns === undefined;
  const tracking = mainTab === "return_tracking";
  const showTab = (tab: string) => {
    setMainTab("return_tracking");
    setActiveTab(tab);
    setPage(1);
  };
  const showType = (type: string) => {
    setMainTab("return_tracking");
    setReturnType(type);
    setPage(1);
  };
  const details = selectedReturnDetails;
  const rec = details?.returnRecord;
  const closeDetails = () => {
    setSelectedReturnDetails(null);
    setDetailsLoading(false);
  };

  const columns: Column<any>[] = [
    { key: "date", header: "Return Date", cell: (r) => <DateCell value={r.createdPickedUpDate || r.createdAt} /> },
    { key: "id", header: channel.orderIdLabel, cell: (r: any) => <SubOrderId value={r.subOrderNo} className="max-w-[240px]" /> },
    {
      key: "product",
      header: "Product Details",
      cell: (r) => (
        <StackedCell
          className="w-[220px]"
          primary={r.order?.productName || "Product"}
          secondary={
            <span className="num">
              Qty {r.order?.quantity || 1}
              {r.order?.listingPrice ? `, ${formatCurrency(r.order.listingPrice)}` : ""}
            </span>
          }
        />
      ),
    },
    { key: "sku", header: "SKU", cell: (r) => <Tag title={r.order?.supplierSku}>{r.order?.supplierSku || "N/A"}</Tag> },
    { key: "type", header: "Return Type", cell: (r) => <StatusBadge status={r.returnType} /> },
    {
      key: "reason",
      header: "Return Reason",
      wrap: true,
      cell: (r) => (
        <div className="line-clamp-2 w-[180px] text-ink-2" title={r.returnReason}>
          {r.returnReason || "Customer cancellation / RTO"}
        </div>
      ),
    },
    {
      key: "fee",
      header: "Shipping Fee",
      align: "right",
      cell: (r) =>
        r.returnType === "Customer Return" ? (
          <span className="num font-semibold text-negative">-{formatCurrency(Math.abs(r.returnShippingFee || 175))}</span>
        ) : (
          <CurrencyDisplay value={0} muteZero />
        ),
    },
    { key: "courier", header: "Courier", cell: (r) => r.courierName || <span className="text-ink-2">N/A</span> },
    { key: "awb", header: "AWB Number", cell: (r) => <CopyId value={r.awbNumber} label="Copy AWB" /> },
    { key: "expected", header: "Exp. Delivery", cell: (r) => <span className="num">{formatDateOnly(r.expectedDeliveryDate)}</span> },
    { key: "status", header: "Return Status", cell: (r) => <StatusBadge status={r.returnStatus} /> },
    {
      key: "inspection",
      header: "Inspection Status",
      cell: (r) => <StatusBadge status={r.inventoryRecoveryStatus || "Pending"} />,
    },
    {
      key: "claim",
      header: "Claim Status",
      cell: (r) =>
        r.claimStatus && r.claimStatus !== "None" ? <StatusBadge status={r.claimStatus} /> : <span className="text-ink-2">None</span>,
    },
    {
      key: "recovery",
      header: "Recovery Status",
      cell: (r) =>
        r.recoveredValue > 0 ? (
          <span className="num font-medium text-positive">+{formatCurrency(r.recoveredValue)}</span>
        ) : r.inventoryRecoveryStatus === "Restocked" ? (
          <span className="font-medium text-positive">Restocked</span>
        ) : r.inventoryRecoveryStatus === "Damaged" ? (
          <span className="font-medium text-negative">Damaged Loss</span>
        ) : (
          <span className="text-ink-2">Unrecovered</span>
        ),
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" icon={ClipboardCheck} onClick={() => handleOpenInspection(r)} title="Inspect warehouse package">
            Inspect
          </Button>
          <Button size="sm" icon={Eye} onClick={() => handleOpenDetails(r)} title="View full lifecycle and loss breakdown">
            View
          </Button>
        </div>
      ),
    },
  ];

  const claimColumns: Column<any>[] = [
    {
      key: "ref",
      header: "Ticket / Reference",
      cell: (c) => <CopyId value={c.ticketId || c.claimReference || `CLM-${c.id.slice(-6)}`} label="Copy claim reference" />,
    },
    { key: "id", header: channel.orderIdLabel, cell: (c: any) => <SubOrderId value={c.subOrderNo} className="max-w-[240px]" /> },
    {
      key: "sku",
      header: "SKU / Product",
      cell: (c) => <StackedCell className="max-w-[220px]" primary={<Tag title={c.sku}>{c.sku}</Tag>} secondary={c.order?.productName || c.productName || "Product"} />,
    },
    { key: "type", header: "Claim Type", wrap: true, cell: (c) => <div className="line-clamp-2 w-[170px]" title={c.claimType}>{c.claimType}</div> },
    { key: "amount", header: "Claim Amount", align: "right", cell: (c) => (c.claimAmount > 0 ? <CurrencyDisplay value={c.claimAmount} className="font-medium" /> : <span className="text-ink-2">Not set</span>) },
    {
      key: "approved",
      header: "Approved Amount",
      align: "right",
      cell: (c) => <CurrencyDisplay value={c.approvedAmount} muteZero className={cn(c.approvedAmount > 0 && "font-semibold text-positive")} />,
    },
    { key: "status", header: "Status", cell: (c) => <StatusBadge status={c.status} /> },
    { key: "date", header: "Submitted Date", cell: (c) => <span className="num">{formatDateOnly(c.submittedDate || c.createdAt)}</span> },
    {
      key: "notes",
      header: "Notes / Remarks",
      cell: (c) => <div className="max-w-[220px] truncate text-ink-2" title={c.ticketUpdate || c.notes}>{c.ticketUpdate || c.notes || "Reported return issue"}</div>,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (c) => (
        <div className="flex justify-end gap-1.5">
          <Button
            size="sm"
            onClick={() => {
              setClaimToUpdate(c);
              setUpdateClaimStatus(c.status);
              setUpdateApprovedAmount(c.approvedAmount || (c.ticketId ? 0 : c.claimAmount));
              setUpdateClaimNotes(c.notes || "");
            }}
          >
            Update Status
          </Button>
          <Link href={`/orders/${c.subOrderNo}`} className={iconButtonClass("outline", "sm")} aria-label="View order" title="View order">
            <ExternalLink className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Return & RTO Management"
        description={`Customer returns, courier RTOs, warehouse inspections and ${channel.name} recovery claims`}
      />

      <PageContainer>
        <MetricGroup columns={8}>
          <MetricCard
            compact
            label="Total Returns"
            icon={RotateCcw}
            loading={firstLoad}
            active={tracking && activeTab === "all" && returnType === "ALL"}
            onClick={() => {
              setReturnType("ALL");
              showTab("all");
            }}
            value={formatNumber(summary.totalReturns || 0)}
            description="All return records"
          />
          <MetricCard
            compact
            label="Customer Returns"
            icon={RotateCcw}
            loading={firstLoad}
            active={tracking && returnType === "Customer Return"}
            onClick={() => showType("Customer Return")}
            value={formatNumber(summary.customerReturns || 0)}
            description="₹175 reverse fee / unit"
          />
          <MetricCard
            compact
            label="Courier RTO"
            icon={Truck}
            loading={firstLoad}
            active={tracking && returnType === "Courier RTO"}
            onClick={() => showType("Courier RTO")}
            value={formatNumber(summary.courierRto || 0)}
            description="₹0 reverse shipping"
          />
          <MetricCard
            compact
            label="In Transit"
            icon={Truck}
            loading={firstLoad}
            active={tracking && activeTab === "in_transit"}
            onClick={() => showTab("in_transit")}
            value={formatNumber(summary.inTransit || 0)}
            description="Reverse movement"
          />
          <MetricCard
            compact
            label="Delivered Back"
            icon={CheckCircle2}
            loading={firstLoad}
            active={tracking && activeTab === "delivered"}
            onClick={() => showTab("delivered")}
            value={formatNumber(summary.delivered || 0)}
            description="Ready for inspection"
          />
          <MetricCard
            compact
            label="Pending Inspect"
            icon={ClipboardCheck}
            tone={summary.pendingInspection > 0 ? "warning" : "default"}
            loading={firstLoad}
            active={tracking && inspectionStatusFilter === "Pending Inspection"}
            onClick={() => {
              setMainTab("return_tracking");
              setInspectionStatusFilter("Pending Inspection");
              setPage(1);
            }}
            value={formatNumber(summary.pendingInspection || 0)}
            description="Warehouse verification"
          />
          <MetricCard
            compact
            label="Pending Claims"
            icon={ShieldAlert}
            loading={firstLoad}
            active={!tracking}
            onClick={() => setMainTab("claim_tracking")}
            value={formatNumber(summary.pendingClaims || 0)}
            description={`${channel.name} claims filed`}
          />
          <MetricCard
            compact
            label="Lost / Missing"
            icon={AlertTriangle}
            tone={summary.lost > 0 ? "negative" : "default"}
            loading={firstLoad}
            active={tracking && activeTab === "lost"}
            onClick={() => showTab("lost")}
            value={formatNumber(summary.lost || 0)}
            description="Courier compensation"
          />
        </MetricGroup>

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-4">
            <Tabs
              label="Returns views"
              value={mainTab}
              onChange={setMainTab}
              className="-mb-px"
              items={[
                { id: "return_tracking", label: "Return Tracking", icon: RotateCcw, count: summary.totalReturns || 0 },
                { id: "claim_tracking", label: "Claim Tracking", icon: ShieldAlert, count: summary.pendingClaims || claimsTotal || 0 },
              ]}
            />
            <div className="flex items-center gap-2 py-2">
              {!tracking && (
                <Button size="sm" variant="primary" icon={Plus} onClick={() => setNewClaimModalOpen(true)}>File New Claim</Button>
              )}
              <IconButton
                icon={RefreshCw}
                label="Refresh data"
                tone="outline"
                size="sm"
                spin={tracking ? loading : claimsLoading}
                onClick={() => (tracking ? fetchReturns() : fetchClaims())}
              />
            </div>
          </div>

          {tracking ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                <StatusNav
                  label="Tracking status"
                  value={activeTab}
                  onChange={onFilter(setActiveTab)}
                  items={[
                    { id: "all", label: "All Returns", count: summary.totalReturns },
                    { id: "in_transit", label: "In Transit", count: summary.inTransit },
                    { id: "out_for_delivery", label: "Out for Delivery" },
                    { id: "delivered", label: "Delivered", count: summary.delivered },
                    { id: "lost", label: "Lost", count: summary.lost },
                    { id: "no_return_no_charge", label: "No Return No Charge", count: summary.noReturnNoCharge, tag: "New" },
                    { id: "disposed", label: "Disposed", count: summary.disposed },
                  ]}
                />
                <form onSubmit={handleSearchSubmit} className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                  <SearchInput
                    label="Search returns"
                    placeholder={`Search ${channel.orderIdLabel}, SKU, AWB, Claim...`}
                    value={searchInput}
                    onChange={setSearchInput}
                    onClear={() => {
                      setSearchInput("");
                      setSearch("");
                      setPage(1);
                    }}
                    className="flex-1 sm:w-72"
                  />
                  <Button type="submit" variant="primary" icon={Search}>Search</Button>
                </form>
              </div>

              <FilterToolbar>
                <DateRangePicker startDate={startDate} endDate={endDate} period={period} onApply={handleDateApply} onClear={handleDateClear} />
                <FilterDropdown
                  label="Return type"
                  value={returnType}
                  onChange={onFilter(setReturnType)}
                  allLabel="All Return Types"
                  options={[
                    { value: "Customer Return", label: "Customer Return (₹175 Reverse Fee)" },
                    { value: "Courier RTO", label: "Courier RTO (₹0 Reverse Fee)" },
                    { value: "No Return No Charge", label: "No Return No Charge" },
                  ]}
                />
                <FilterDropdown
                  label="Return status"
                  value={returnStatus}
                  onChange={onFilter(setReturnStatus)}
                  allLabel="All Return Statuses"
                  options={["In Transit", "Out for Delivery", "Delivered", "Lost", "Return Initiated", "Disposed"].map(toOption)}
                />
                <FilterDropdown
                  label="Inspection status"
                  value={inspectionStatusFilter}
                  onChange={onFilter(setInspectionStatusFilter)}
                  allLabel="All Inspection Statuses"
                  options={[
                    toOption("Pending Inspection"),
                    { value: "Sellable", label: "Sellable" },
                    toOption("Damaged"),
                    { value: "Missing", label: "Missing / Empty Box" },
                    toOption("Disposed"),
                  ]}
                />
                <FilterDropdown
                  label="Claim status"
                  value={claimStatusFilter}
                  onChange={onFilter(setClaimStatusFilter)}
                  allLabel="All Claim Statuses"
                  options={[
                    ...["None", "Draft", "Submitted", "Under Review"].map(toOption),
                    { value: "Additional Information Required", label: "Additional Info Required" },
                    ...["Approved", "Partially Approved", "Rejected", "Paid", "Closed"].map(toOption),
                  ]}
                />
                <FilterDropdown
                  label="Courier"
                  value={courierPartner}
                  onChange={onFilter(setCourierPartner)}
                  allLabel="All Couriers"
                  options={availableCouriers.map(toOption)}
                />
              </FilterToolbar>
              <ActiveFilters chips={activeChips} onReset={handleResetFilters} />

              <TableSummary total={total} noun="return orders found" page={page} pageSize={limit} />
              <DataTable
                label="Return orders"
                columns={columns}
                rows={returns}
                rowKey={(r) => r.id}
                loading={loading}
                rowTone={rowTone}
                empty={{
                  icon: RotateCcw,
                  title: "No return or RTO records found",
                  description: "Adjust the search keywords or filters above to view records.",
                  action: <Button size="sm" onClick={handleResetFilters}>Reset All Filters</Button>,
                }}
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
                noun="returns"
              />
            </>
          ) : (
            <>
              <MetricGroup columns="4c" className="rounded-none border-x-0 border-t-0">
                <MetricCard
                  compact
                  label="Total Claims"
                  value={formatNumber(claimsSummary.totalClaims ?? claims.length)}
                  description={`Claimed: ${formatCurrency(claimsSummary.totalClaimedAmount)}`}
                />
                <MetricCard compact label="Under Review / Pending" value={formatNumber(claimsSummary.pendingCount)} description={`Awaiting ${channel.name} decision`} />
                <MetricCard
                  compact
                  label="Approved Claims"
                  value={formatNumber(claimsSummary.approvedCount)}
                  description={`Approved: ${formatCurrency(claimsSummary.totalApprovedAmount)}`}
                />
                <MetricCard
                  compact
                  label="Recovered Cash"
                  value={formatCurrency(claimsSummary.totalRecoveredPaid)}
                  description="Credited to seller account"
                />
              </MetricGroup>
              <FilterToolbar
                trailing={
                  <SearchInput
                    label="Search claims"
                    placeholder={`Search Ticket ID or ${channel.orderIdLabel}...`}
                    value={claimsSearch}
                    onChange={setClaimsSearch}
                    className="w-full sm:w-72"
                  />
                }
              >
                <FilterDropdown
                  label="Claim status"
                  value={claimStatusSubFilter}
                  onChange={setClaimStatusSubFilter}
                  allLabel="All Claim Statuses"
                  options={[
                    ...["Submitted", "Under Review"].map(toOption),
                    { value: "Additional Information Required", label: "Additional Info Required" },
                    ...["Approved", "Partially Approved", "Rejected", "Paid", "Closed"].map(toOption),
                  ]}
                />
                <FilterDropdown
                  label="Claim type"
                  value={claimTypeSubFilter}
                  onChange={setClaimTypeSubFilter}
                  allLabel="All Claim Types"
                  options={CLAIM_TYPES.map(toOption)}
                />
              </FilterToolbar>
              <DataTable
                label="Claims"
                columns={claimColumns}
                rows={claims}
                rowKey={(c) => c.id}
                loading={claimsLoading}
                empty={{ icon: ShieldAlert, title: "No claims match filters" }}
              />
            </>
          )}
        </ContentSection>
      </PageContainer>

      <Drawer
        open={detailsLoading || !!details}
        onClose={closeDetails}
        title={
          rec ? (
            <span className="flex items-center gap-1">
              <SubOrderId value={rec.subOrderNo} />
            </span>
          ) : (
            "Return details"
          )
        }
        description="Return order details and lifecycle"
        footer={
          <OverlayFooter className="justify-between">
            {rec ? <LinkButton href={`/orders/${rec.subOrderNo}`} icon={ExternalLink}>View In Orders Page</LinkButton> : <span />}
            <Button onClick={closeDetails}>Close</Button>
          </OverlayFooter>
        }
      >
        {!details ? (
          <LoadingIndicator label="Loading return details..." className="flex-1" />
        ) : (
          <OverlayBody className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-subtle p-4">
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={rec?.returnType} />
                <StatusBadge status={rec?.returnStatus} />
              </div>
              <div className="text-right">
                <p className="text-xs text-ink-2">AWB Number</p>
                <CopyId value={rec?.awbNumber} label="Copy AWB" className="text-sm" />
              </div>
            </div>

            <section className="space-y-3">
              <SubHeading>Financial loss breakdown</SubHeading>
              <FinancialSummary
                className="rounded-lg border border-line px-4 py-1"
                rows={[
                  { label: "Total Padtar Price (Base Unit Cost)", value: formatCurrency(details.financials?.totalPadtar || 0) },
                  {
                    label: `Return Shipping Fee (${rec?.returnType === "Customer Return" ? "+ ₹175 Penalty" : "₹0 RTO"})`,
                    value: `+ ${formatCurrency(rec?.returnType === "Customer Return" ? details.financials?.returnShippingFee || 175 : 0)}`,
                  },
                  { label: "Less: Recovered Stock Value (Sellable Units)", value: `- ${formatCurrency(details.financials?.recoveredValue || 0)}` },
                  { label: "Less: Approved Claim Recovery", value: `- ${formatCurrency(details.financials?.claimRecovery || 0)}` },
                  {
                    label: "Net Financial Loss",
                    value: <span className="text-negative">{formatCurrency(details.financials?.financialLoss || 0)}</span>,
                    strong: true,
                  },
                ]}
              />
              <p className="text-xs text-ink-2">
                Net Loss = (Padtar Price + Return Shipping Fee) - (Recovered Stock Value + Approved Claim Recovery).
              </p>
            </section>

            <section className="space-y-3">
              <SubHeading>Warehouse inspection</SubHeading>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-4">
                <div>
                  <StatusBadge status={rec?.inventoryRecoveryStatus || "Pending Inspection"} />
                  <p className="num mt-2 text-xs text-ink-2">
                    Sellable: {rec?.sellableQty ?? 0}, Damaged: {rec?.damagedQty ?? 0}, Missing: {rec?.missingQty ?? 0}
                  </p>
                </div>
                <Button variant="primary" icon={ClipboardCheck} onClick={() => handleOpenInspection(rec)}>Inspect Now</Button>
              </div>
            </section>

            <section className="space-y-3">
              <SubHeading>Order information</SubHeading>
              <DetailList
                items={[
                  { label: "Product Name", value: details.order?.productName || "Product", wide: true },
                  { label: "Supplier SKU", value: <Tag>{details.order?.supplierSku}</Tag> },
                  { label: "Order Date", value: formatDate(details.order?.orderDate) },
                  { label: "Quantity", value: `${details.order?.quantity || 1} Unit(s)` },
                  { label: "Listing Price", value: <CurrencyDisplay value={details.order?.listingPrice} /> },
                  { label: "Expected Payout", value: <CurrencyDisplay value={details.order?.expectedSettlement} /> },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Return logistics</SubHeading>
              <DetailList
                items={[
                  { label: "Courier Partner", value: rec?.courierName || "N/A" },
                  { label: "AWB Tracking", value: rec?.awbNumber || "N/A" },
                  { label: "Created / Picked Up", value: formatDate(rec?.createdPickedUpDate) },
                  { label: "Expected Delivery", value: formatDateOnly(rec?.expectedDeliveryDate) },
                  { label: "Return Reason", value: rec?.returnReason || "Customer cancellation / RTO", wide: true },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Return tracking timeline</SubHeading>
              <ol className="space-y-4">
                {returnTimeline(details).map((step, idx) => (
                  <li key={step.title} className="flex items-start gap-3">
                    <span
                      className={cn(
                        "num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-2xs font-medium",
                        step.done ? "bg-positive text-surface" : "border border-line-strong text-ink-2"
                      )}
                      aria-label={step.done ? "Completed" : "Not completed"}
                    >
                      {step.done ? <Check className="h-3 w-3" aria-hidden /> : idx + 1}
                    </span>
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="flex flex-wrap justify-between gap-x-3">
                        <span className="font-medium">{step.title}</span>
                        <span className="num text-xs text-ink-2">{step.date}</span>
                      </div>
                      <p className="text-xs text-ink-2">{step.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="space-y-3">
              <SubHeading>{channel.name} claim status</SubHeading>
              {details.order?.claimsList?.length > 0 ? (
                details.order.claimsList.map((cl: any) => (
                  <div key={cl.id} className="space-y-3 rounded-lg border border-line p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="num text-sm font-medium">{cl.claimReference}</span>
                      <StatusBadge status={cl.status} />
                    </div>
                    <DetailList
                      items={[
                        { label: "Claim Type", value: cl.claimType },
                        { label: "Submitted", value: formatDateOnly(cl.submittedDate || cl.createdAt) },
                        { label: "Claim Amount", value: <CurrencyDisplay value={cl.claimAmount} /> },
                        { label: "Approved Recovery", value: <CurrencyDisplay value={cl.approvedAmount} className="text-positive" /> },
                      ]}
                    />
                    {cl.notes && <p className="text-xs text-ink-2">{cl.notes}</p>}
                  </div>
                ))
              ) : (
                <EmptyState icon={ShieldAlert} className="rounded-lg border border-line py-6" title="No claims filed for this return order yet" />
              )}
            </section>
          </OverlayBody>
        )}
      </Drawer>

      <Modal
        open={!!inspectModalReturn}
        onClose={() => setInspectModalReturn(null)}
        size="md"
        title="Warehouse Return Inspection"
        description={
          inspectModalReturn && (
            <span className="num">
              {inspectModalReturn.subOrderNo}, SKU {inspectModalReturn.order?.supplierSku}
            </span>
          )
        }
      >
        {inspectModalReturn && (
          <OverlayForm
            onSubmit={handleSaveInspection}
            footer={
              <>
                <Button onClick={() => setInspectModalReturn(null)}>Cancel</Button>
                <Button type="submit" variant="primary" loading={inspectingSaving}>
                  {inspectingSaving ? "Saving..." : "Confirm Inspection"}
                </Button>
              </>
            }
          >
            <FormField label="Physical condition of returned package">
              {(ids) => (
                <Select
                  {...ids}
                  value={productCondition}
                  onChange={(e) => {
                    const cond = e.target.value;
                    const orderQty = inspectModalReturn.order?.quantity || 1;
                    setProductCondition(cond);
                    if (cond === "Good") {
                      setInspectOutcome("Sellable");
                      setSellableQty(orderQty);
                      setDamagedQty(0);
                      setMissingQty(0);
                      setCreateClaim(false);
                    } else if (cond === "Damaged" || cond === "Used") {
                      setInspectOutcome("Damaged");
                      setSellableQty(0);
                      setDamagedQty(orderQty);
                      setMissingQty(0);
                      setCreateClaim(true);
                    } else if (cond === "Missing Product" || cond === "Wrong Product") {
                      setInspectOutcome("Missing");
                      setSellableQty(0);
                      setDamagedQty(0);
                      setMissingQty(orderQty);
                      setCreateClaim(true);
                    }
                  }}
                >
                  <option value="Good">Good Condition (Original packaging intact, sellable)</option>
                  <option value="Damaged">Damaged Product (Torn, broken or transit defect)</option>
                  <option value="Used">Used Product (Customer used and returned)</option>
                  <option value="Wrong Product">Wrong Product Received (Customer swapped item)</option>
                  <option value="Missing Product">Missing Product / Empty Box</option>
                  <option value="Partial Product">Partial Product (Parts or accessories missing)</option>
                </Select>
              )}
            </FormField>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium">Original product received?</p>
                <p className="text-xs text-ink-2">Does the box contain the exact SKU ordered by the customer?</p>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  aria-pressed={originalProductReceived}
                  className={cn(originalProductReceived && "border-positive bg-positive-soft text-positive-strong hover:bg-positive-soft")}
                  onClick={() => setOriginalProductReceived(true)}
                >
                  Yes
                </Button>
                <Button
                  size="sm"
                  aria-pressed={!originalProductReceived}
                  className={cn(!originalProductReceived && "border-negative bg-negative-soft text-negative-strong hover:bg-negative-soft")}
                  onClick={() => {
                    setOriginalProductReceived(false);
                    setProductCondition("Wrong Product");
                    setCreateClaim(true);
                  }}
                >
                  No (Fraud)
                </Button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">
                Unit quantity breakdown <span className="num font-normal text-ink-2">(order quantity {inspectModalReturn.order?.quantity || 1})</span>
              </p>
              <div className="grid grid-cols-3 gap-3">
                <FormField label="Sellable">
                  {(ids) => (
                    <Input {...ids} type="number" min="0" value={sellableQty} onChange={(e) => setSellableQty(Number(e.target.value))} />
                  )}
                </FormField>
                <FormField label="Damaged">
                  {(ids) => (
                    <Input
                      {...ids}
                      type="number"
                      min="0"
                      value={damagedQty}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDamagedQty(val);
                        if (val > 0) setCreateClaim(true);
                      }}
                    />
                  )}
                </FormField>
                <FormField label="Missing">
                  {(ids) => (
                    <Input
                      {...ids}
                      type="number"
                      min="0"
                      value={missingQty}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMissingQty(val);
                        if (val > 0) setCreateClaim(true);
                      }}
                    />
                  )}
                </FormField>
              </div>
            </div>

            <div className="space-y-2.5">
              <Checkbox label={`File a ${channel.name} recovery claim for damaged or missing units`} checked={createClaim} onChange={setCreateClaim} />
            </div>

            {createClaim && (
              <div className="space-y-3 rounded-lg border border-line bg-subtle p-4">
                <SubHeading>{channel.name} claim details</SubHeading>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label="Claim Type">
                    {(ids) => (
                      <Select
                        {...ids}
                        value={productCondition === "Good" ? "Damaged Product" : productCondition}
                        onChange={(e) => setProductCondition(e.target.value)}
                      >
                        <option value="Damaged Product">Damaged Product</option>
                        <option value="Wrong Product">Wrong Product Received</option>
                        <option value="Missing Product">Missing Product / Empty Box</option>
                        <option value="Partial Product">Partial Product</option>
                      </Select>
                    )}
                  </FormField>
                  <FormField label="Claim Amount">
                    {(ids) => (
                      <CurrencyInput {...ids} step="any" value={claimAmountInput} onChange={(e) => setClaimAmountInput(Number(e.target.value))} />
                    )}
                  </FormField>
                </div>
                <FormField label="Claim Description / Reason">
                  {(ids) => (
                    <Input
                      {...ids}
                      type="text"
                      placeholder="e.g. Received damaged diaper pack, seal broken by customer"
                      value={claimReason}
                      onChange={(e) => setClaimReason(e.target.value)}
                    />
                  )}
                </FormField>
              </div>
            )}

            <FormField label="Inspection Remarks & Notes">
              {(ids) => (
                <Textarea
                  {...ids}
                  rows={2}
                  placeholder="Enter any warehouse observations or package barcode notes..."
                  value={inspectNotes}
                  onChange={(e) => setInspectNotes(e.target.value)}
                />
              )}
            </FormField>
          </OverlayForm>
        )}
      </Modal>

      <Modal
        open={!!claimToUpdate}
        onClose={() => setClaimToUpdate(null)}
        title={claimToUpdate && `Update Claim #${claimToUpdate.ticketId || claimToUpdate.claimReference || claimToUpdate.id.slice(-6)}`}
      >
        {claimToUpdate && (
          <OverlayForm
            onSubmit={handleSaveClaimUpdate}
            footer={
              <>
                <Button onClick={() => setClaimToUpdate(null)}>Cancel</Button>
                <Button type="submit" variant="primary" loading={updatingClaim}>{updatingClaim ? "Updating..." : "Save Status"}</Button>
              </>
            }
          >
            <FormField label="Claim Status">
              {(ids) => (
                <Select {...ids} value={updateClaimStatus} onChange={(e) => setUpdateClaimStatus(e.target.value)}>
                  {!UPDATE_STATUSES.some((s) => s.value === updateClaimStatus) && <option value={updateClaimStatus}>{updateClaimStatus}</option>}
                  {UPDATE_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField label="Approved Amount" hint={`Original claimed amount: ${formatCurrency(claimToUpdate.claimAmount)}`}>
              {(ids) => (
                <CurrencyInput {...ids} step="any" value={updateApprovedAmount} onChange={(e) => setUpdateApprovedAmount(Number(e.target.value))} />
              )}
            </FormField>
            <FormField label="Resolution Notes">
              {(ids) => (
                <Textarea
                  {...ids}
                  rows={2}
                  value={updateClaimNotes}
                  onChange={(e) => setUpdateClaimNotes(e.target.value)}
                  placeholder={`Enter approval details or ${channel.name} ticket reference...`}
                />
              )}
            </FormField>
          </OverlayForm>
        )}
      </Modal>

      <Modal open={newClaimModalOpen} onClose={() => setNewClaimModalOpen(false)} title={`File New ${channel.name} Claim`}>
        <OverlayForm
          onSubmit={handleCreateNewClaim}
          footer={
            <>
              <Button onClick={() => setNewClaimModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={submittingNewClaim}>
                {submittingNewClaim ? "Submitting..." : "Submit Claim"}
              </Button>
            </>
          }
        >
          <FormField label={channel.orderIdLabel} required>
            {(ids) => (
              <Input
                {...ids}
                type="text"
                required
                placeholder="e.g. 357397100092863040_1"
                value={newClaimSubOrderNo}
                onChange={(e) => setNewClaimSubOrderNo(e.target.value)}
              />
            )}
          </FormField>
          <FormField label="Supplier SKU">
            {(ids) => (
              <Input {...ids} type="text" placeholder="e.g. R00B_L_75" value={newClaimSku} onChange={(e) => setNewClaimSku(e.target.value)} />
            )}
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Claim Type">
              {(ids) => (
                <Select {...ids} value={newClaimType} onChange={(e) => setNewClaimType(e.target.value)}>
                  {CLAIM_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField label="Claim Amount" required>
              {(ids) => (
                <CurrencyInput {...ids} step="any" required value={newClaimAmount} onChange={(e) => setNewClaimAmount(Number(e.target.value))} />
              )}
            </FormField>
          </div>
          <FormField label="Notes / Description">
            {(ids) => (
              <Textarea
                {...ids}
                rows={2}
                value={newClaimNotes}
                onChange={(e) => setNewClaimNotes(e.target.value)}
                placeholder="Describe issue (damage, empty packaging, wrong item)..."
              />
            )}
          </FormField>
        </OverlayForm>
      </Modal>
    </>
  );
}
