"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Boxes, Clock, CreditCard, Landmark, Plus, RotateCcw, ShoppingBag } from "lucide-react";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import { Breadcrumbs } from "@/components/shell/Navigation";
import {
  Button,
  Column,
  ContentSection,
  CopyId,
  CurrencyDisplay,
  CurrencyInput,
  DataTable,
  DateCell,
  DetailList,
  EmptyState,
  FinancialSummary,
  FormField,
  Input,
  LinkButton,
  LoadingIndicator,
  MetricCard,
  MetricGroup,
  Modal,
  OverlayForm,
  PageContainer,
  ProfitIndicator,
  Select,
  StatusBadge,
  SubHeading,
  Tabs,
  Tag,
  useToast,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { formatCurrency, formatDate } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

const paymentColumns: Column<any>[] = [
  { key: "date", header: "Date", cell: (tx) => <DateCell value={tx.paymentDate} /> },
  { key: "amount", header: "Amount", align: "right", cell: (tx) => <ProfitIndicator value={tx.amount} signed={false} /> },
  { key: "mode", header: "Mode", cell: (tx) => tx.paymentMode },
  { key: "ref", header: "Reference No", cell: (tx) => <CopyId value={tx.referenceNo || "-"} label="Copy reference" /> },
  { key: "notes", header: "Notes", cell: (tx) => <div className="max-w-[320px] truncate text-ink-2" title={tx.notes}>{tx.notes || "-"}</div> },
  { key: "source", header: "Source", cell: (tx) => <span className="text-ink-2">{tx.createdBy}</span> },
];

export default function OrderDetailPage() {
  // Labels follow the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const params = useParams();
  const subOrderId = params.id as string;

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
    "overview" | "payments" | "returns" | "inventory" | "claims" | "timeline"
  >("overview");

  // Payment Modal state
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");
  const [payMode, setPayMode] = useState("Bank Transfer");

  const fetchOrder = () => {
    setLoading(true);
    apiFetch(`/api/orders/${subOrderId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setOrder(data.order);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrder();
  }, [subOrderId]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !payAmount) return;

    setSaving(true);
    const res = await apiFetch("/api/payments/record", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: order.id,
        amount: parseFloat(payAmount),
        referenceNo: payRef,
        paymentMode: payMode,
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      toast.success("Bank payment recorded.");
      setShowPayModal(false);
      setPayAmount("");
      setPayRef("");
      fetchOrder();
    } else {
      toast.error(data.error || "Failed to record payment");
    }
  };

  const breadcrumbs = <Breadcrumbs items={[{ label: "Orders", href: "/orders" }, { label: subOrderId }]} />;

  if (!order) {
    return (
      <>
        <PageHeader title="Order Details" breadcrumbs={breadcrumbs} />
        <PageContainer>
          <ContentSection>
            {loading ? (
              <LoadingIndicator label={`Loading order details for ${subOrderId}...`} />
            ) : (
              <EmptyState
                icon={AlertTriangle}
                title="Order not found"
                description={`No order exists with ${channel.orderIdLabel} ${subOrderId}.`}
                action={<LinkButton href="/orders" icon={ArrowLeft}>Return to Orders List</LinkButton>}
              />
            )}
          </ContentSection>
        </PageContainer>
      </>
    );
  }

  const p = order.product;
  const returnRec = order.returns && order.returns.length > 0 ? order.returns[0] : null;
  const netMargin = order.profit !== undefined ? order.profit : order.estimatedGrossMargin;

  return (
    <>
      <PageHeader
        title="Order Details"
        description={`Placed on ${formatDate(order.orderDate)}`}
        breadcrumbs={breadcrumbs}
      />

      <PageContainer>
        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
              <SubOrderId value={order.subOrderNo} className="text-md" />
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={order.liveOrderStatus}>Order: {order.liveOrderStatus}</StatusBadge>
                <StatusBadge status={order.paymentStatus}>Payment: {order.paymentStatus}</StatusBadge>
                <StatusBadge status={order.returnStatus || "None"}>Return: {order.returnStatus || "None (Retained)"}</StatusBadge>
              </div>
            </div>
            <LinkButton href="/orders" size="sm" icon={ArrowLeft}>Back to Orders List</LinkButton>
          </div>
          <div className="border-t border-line px-4 sm:px-5">
            <Tabs
              label="Order sections"
              value={activeTab}
              onChange={setActiveTab}
              className="-mb-px"
              items={[
                { id: "overview", label: "Overview", icon: ShoppingBag },
                { id: "payments", label: "Payment History", icon: CreditCard },
                { id: "returns", label: "Return Tracking", icon: RotateCcw },
                { id: "inventory", label: "Return Inspection", icon: Boxes },
                { id: "claims", label: "Claims", icon: AlertTriangle },
                { id: "timeline", label: "Timeline", icon: Clock },
              ]}
            />
          </div>
        </ContentSection>

        {activeTab === "overview" && (
          <>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <ContentSection title="Settlement & Net Profit" bodyClassName="px-4 py-2 sm:px-5 lg:order-last">
                <FinancialSummary
                  rows={[
                    { label: "Expected Settlement", value: formatCurrency(order.expectedSettlement) },
                    { label: "Actual Bank Received", value: formatCurrency(order.receivedAmount) },
                    { label: "Total Product Cost", value: formatCurrency(order.totalCost) },
                    { label: "Return Shipping Fee", value: <span className={order.returnShippingCharge ? "text-negative" : undefined}>{formatCurrency(order.returnShippingCharge)}</span> },
                    {
                      label: "Expected Net Margin",
                      strong: true,
                      value: (
                        <>
                          <ProfitIndicator value={netMargin} signed={false} className="text-lg font-semibold" />{" "}
                          <span className="text-xs font-normal text-ink-2">({order.marginPercentage}%)</span>
                        </>
                      ),
                    },
                  ]}
                />
              </ContentSection>

              <ContentSection title="Product Information" bodyClassName="p-4 sm:p-5">
                <p className="mb-4 text-sm font-medium">{order.productName}</p>
                <DetailList
                  items={[
                    { label: "Supplier SKU", value: <Tag title={order.supplierSku}>{order.supplierSku}</Tag> },
                    { label: "Category", value: p?.category?.name || "Diapers" },
                    { label: "Brand", value: p?.brand || "-" },
                    { label: "Catalog ID", value: order.catalogId || "-" },
                    { label: "Base Purchase Price", value: <CurrencyDisplay value={p?.purchasePrice || 0} /> },
                    { label: "Unit Padtar Cost", value: <CurrencyDisplay value={order.padtarCost} className="font-semibold" /> },
                  ]}
                />
              </ContentSection>

              <ContentSection title="Order Information" bodyClassName="p-4 sm:p-5">
                <DetailList
                  items={[
                    { label: channel.orderIdLabel, value: <SubOrderId value={order.subOrderNo} />, wide: true },
                    { label: "Order Date", value: formatDate(order.orderDate) },
                    { label: "Dispatch Date", value: formatDate(order.dispatchDate) },
                    { label: "Quantity", value: `${order.quantity} unit` },
                    { label: "Listing Price", value: <CurrencyDisplay value={order.listingPrice} /> },
                    { label: "Product GST %", value: `${order.productGst}%` },
                    { label: "Live Status", value: <StatusBadge status={order.liveOrderStatus} /> },
                  ]}
                />
              </ContentSection>
            </div>

            <div>
              <SubHeading className="mb-2">Detailed {channel.name} deductions and charges</SubHeading>
              <MetricGroup columns="4c">
                <MetricCard compact label="Shipping Charge" value={formatCurrency(order.shippingCharge)} />
                <MetricCard compact label="TCS Deduction" value={formatCurrency(order.tcs)} />
                <MetricCard compact label="TDS Deduction" value={formatCurrency(order.tds)} />
                <MetricCard compact label="Price Type" value={order.priceType || "BASIC"} />
              </MetricGroup>
            </div>
          </>
        )}

        {activeTab === "payments" && (
          <ContentSection
            title="Payment Reconciliation"
            description={`Expected settlement from the ${channel.name} report vs actual bank receipts`}
            actions={
              <Button variant="primary" icon={Plus} onClick={() => setShowPayModal(true)}>Record Bank Payment</Button>
            }
          >
            <MetricGroup columns="4c" className="rounded-none border-x-0 border-t-0">
              <MetricCard compact label="Expected Settlement" value={formatCurrency(order.expectedSettlement)} />
              <MetricCard compact label="Actual Bank Received" tone={order.receivedAmount > 0 ? "positive" : "default"} value={formatCurrency(order.receivedAmount)} />
              <MetricCard
                compact
                label="Pending Balance"
                tone={order.dueAmount > 0 ? "warning" : "default"}
                value={formatCurrency(Math.max(0, order.dueAmount))}
              />
              <MetricCard compact label="Payment Status" value={order.paymentStatus} />
            </MetricGroup>
            <p className="px-4 py-3 text-sm font-semibold">Reconciled transactions</p>
            <DataTable
              label="Reconciled transactions"
              columns={paymentColumns}
              rows={order.payments || []}
              rowKey={(tx) => tx.id}
              empty={{ icon: Landmark, title: "No bank receipts recorded yet for this order" }}
            />
          </ContentSection>
        )}

        {activeTab === "returns" && (
          <ContentSection title="Return & RTO Tracking">
            {returnRec ? (
              <div className="grid grid-cols-1 gap-6 p-4 sm:p-5 lg:grid-cols-2">
                <div>
                  <SubHeading className="mb-1">Courier and transit details</SubHeading>
                  <FinancialSummary
                    rows={[
                      { label: "Return Type", value: <StatusBadge status={returnRec.returnType} /> },
                      { label: "Return Status", value: <StatusBadge status={returnRec.returnStatus} /> },
                      { label: "Courier Partner", value: returnRec.courierName || "N/A" },
                      { label: "AWB Tracking Number", value: <CopyId value={returnRec.awbNumber} label="Copy AWB" /> },
                      {
                        label: "Return Shipping Fee",
                        value: (
                          <span className={returnRec.returnShippingFee ? "font-semibold text-negative" : undefined}>
                            {formatCurrency(returnRec.returnShippingFee)}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
                <div>
                  <SubHeading className="mb-1">Timeline and reason</SubHeading>
                  <FinancialSummary
                    rows={[
                      { label: "Return Reason", value: returnRec.returnReason || "N/A" },
                      { label: "Created / Picked Up Date", value: formatDate(returnRec.createdPickedUpDate) },
                      { label: "Expected Delivery", value: formatDate(returnRec.expectedDeliveryDate) },
                      { label: "Actual Delivery Date", value: formatDate(returnRec.actualDeliveryDate) },
                    ]}
                  />
                </div>
              </div>
            ) : (
              <EmptyState icon={RotateCcw} title="This order does not have any recorded Customer Return or Courier RTO" />
            )}
          </ContentSection>
        )}

        {activeTab === "inventory" && (
          <ContentSection title="Return Inspection">
            <MetricGroup columns="4c" className="rounded-none border-x-0 border-t-0">
              <MetricCard compact label="Recovery Condition" value={order.inventoryRecoveryStatus} />
              <MetricCard compact label="Sellable Quantity" value={`${returnRec ? returnRec.sellableQty : 0} units`} />
              <MetricCard
                compact
                label="Damaged Quantity"
                tone={returnRec?.damagedQty > 0 ? "negative" : "default"}
                value={`${returnRec ? returnRec.damagedQty : 0} units`}
              />
              <MetricCard
                compact
                label="Missing Quantity"
                tone={returnRec?.missingQty > 0 ? "warning" : "default"}
                value={`${returnRec ? returnRec.missingQty : 0} units`}
              />
            </MetricGroup>
            <div className="p-4 text-sm sm:p-5">
              <SubHeading>Inspection and warehouse protocol</SubHeading>
              <p className="mt-1 max-w-3xl text-ink-2">
                Returns received at the warehouse are marked &quot;Pending Inspection&quot; until someone checks them and records the sellable, damaged
                and missing quantities.
              </p>
            </div>
          </ContentSection>
        )}

        {activeTab === "claims" && (
          <ContentSection title={`${channel.name} Claims`}>
            {order.claimsList && order.claimsList.length > 0 ? (
              <ul className="divide-y divide-line">
                {order.claimsList.map((c: any) => (
                  <li key={c.id} className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{c.claimType}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <DetailList
                      className="lg:grid-cols-4"
                      items={[
                        { label: "Claim Amount", value: <CurrencyDisplay value={c.claimAmount} /> },
                        {
                          label: "Approved Recovery",
                          value: <CurrencyDisplay value={c.approvedAmount} className={c.approvedAmount > 0 ? "text-positive" : undefined} />,
                        },
                        { label: "Ticket ID / Reference", value: c.ticketId || c.claimReference || "-" },
                        { label: "Submission Date", value: formatDate(c.submittedDate) },
                      ]}
                    />
                    {c.ticketUpdate && <p className="whitespace-pre-line text-sm text-ink-2">{c.ticketUpdate}</p>}
                    {c.notes && <p className="text-xs text-ink-2">Notes: {c.notes}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={AlertTriangle} title="No claims submitted for this order" />
            )}
          </ContentSection>
        )}

        {activeTab === "timeline" && (
          <ContentSection title="Chronological Order Timeline">
            {order.timeline && order.timeline.length > 0 ? (
              <ol className="p-4 sm:p-5">
                {order.timeline.map((event: any) => (
                  <li key={event.id} className="relative border-l border-line pb-5 pl-5 last:pb-0">
                    <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-accent" aria-hidden />
                    <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                      <span className="font-medium">{event.title}</span>
                      <span className="num text-xs text-ink-2">{formatDate(event.timestamp)}</span>
                    </div>
                    {event.description && <p className="mt-0.5 text-sm text-ink-2">{event.description}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState icon={Clock} title="No timeline events recorded" />
            )}
          </ContentSection>
        )}
      </PageContainer>

      <Modal
        open={showPayModal}
        onClose={() => setShowPayModal(false)}
        title="Record Bank Payout"
        description={`Amount credited to your bank account for ${channel.orderIdLabel} ${order.subOrderNo}`}
      >
        <OverlayForm
          onSubmit={handleRecordPayment}
          footer={
            <>
              <Button onClick={() => setShowPayModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Save Receipt</Button>
            </>
          }
        >
          <FormField label="Amount Received" required hint={`Expected: ${formatCurrency(order.expectedSettlement)}`}>
            {(ids) => <CurrencyInput {...ids} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />}
          </FormField>
          <FormField label="Payment Mode">
            {(ids) => (
              <Select {...ids} value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                <option value="UPI">UPI Payout</option>
                <option value="Settlement Adjustment">Settlement Adjustment</option>
              </Select>
            )}
          </FormField>
          <FormField label="Bank Reference / UTR Number">
            {(ids) => <Input {...ids} type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. HDFC-NEFT-1289410" />}
          </FormField>
        </OverlayForm>
      </Modal>
    </>
  );
}
