"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Save } from "lucide-react";
import { PageHeader } from "@/components/shell/Header";
import {
  Alert,
  Button,
  ContentSection,
  CurrencyInput,
  FormField,
  Input,
  LoadingIndicator,
  MetricCard,
  MetricGroup,
  PageContainer,
  Select,
  useToast,
} from "@/components/ui";
import { DEFAULT_CUSTOMER_RETURN_RATE, DEFAULT_RTO_RATE, calculateProductMargin, calculateReturnBasedProfit } from "@/lib/pricing-calculator";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { cn, formatCurrency } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

function CalculatorContent() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const searchParams = useSearchParams();
  const initialSku = searchParams.get("sku") || "";

  const [products, setProducts] = useState<any[]>([]);
  const [selectedSku, setSelectedSku] = useState(initialSku);

  // Cost inputs
  const [basePrice, setBasePrice] = useState(313);
  const [packingCharge, setPackingCharge] = useState(10);
  const [shippingLabelCharge, setShippingLabelCharge] = useState(1);
  const [petrolTransportCharge, setPetrolTransportCharge] = useState(2);
  const [otherCharge, setOtherCharge] = useState(4);
  const [settlementAmount, setSettlementAmount] = useState(390);

  // Return algorithm inputs
  const [totalOrders, setTotalOrders] = useState(100);
  const [rtoRate, setRtoRate] = useState(DEFAULT_RTO_RATE);
  const [customerReturnRate, setCustomerReturnRate] = useState(DEFAULT_CUSTOMER_RETURN_RATE);
  const [customerReturnCharge, setCustomerReturnCharge] = useState(175);

  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    apiFetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setProducts(data.products);
          const matched = data.products.find((p: any) => p.sku === initialSku);
          if (matched) {
            applyProduct(matched);
          } else if (data.products.length > 0) {
            const first = data.products[0];
            setSelectedSku(first.sku);
            applyProduct(first);
          }
        }
      });
    // Loads once: the address changes with the SKU and must not reset what is being edited
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyProduct = (p: any) => {
    setSelectedSku(p.sku);
    setBasePrice(p.purchasePrice || 0);
    setPackingCharge(p.packingCharge ?? 10);
    setShippingLabelCharge(p.shippingLabelCharge ?? 1);
    setPetrolTransportCharge(p.petrolTransportCharge ?? 2);
    setOtherCharge(p.otherCharge ?? 4);
    setCustomerReturnCharge(p.customerReturnCharge ?? 175);
    setSettlementAmount(p.defaultSettlement ?? 390);
    setRtoRate(p.rtoRate ?? DEFAULT_RTO_RATE);
    setCustomerReturnRate(p.customerReturnRate ?? DEFAULT_CUSTOMER_RETURN_RATE);
    setSaveSuccess(false);
  };

  const handleSkuChange = (skuVal: string) => {
    setSelectedSku(skuVal);
    // Keep the SKU in the address, so reloading the page stays on it
    window.history.replaceState(null, "", skuVal ? `?sku=${encodeURIComponent(skuVal)}` : window.location.pathname);
    const matched = products.find((p) => p.sku === skuVal);
    if (matched) applyProduct(matched);
  };

  // Perform live calculations
  const marginResult = calculateProductMargin(
    {
      basePrice: Number(basePrice) || 0,
      packingCharge: Number(packingCharge) || 0,
      shippingLabelCharge: Number(shippingLabelCharge) || 0,
      petrolTransportCharge: Number(petrolTransportCharge) || 0,
      otherCharge: Number(otherCharge) || 0,
    },
    Number(settlementAmount) || 0
  );

  let returnProfitResult: any = null;
  let returnCalcError = "";
  try {
    returnProfitResult = calculateReturnBasedProfit({
      totalOrders: Number(totalOrders) || 0,
      rtoRatePercent: Number(rtoRate) || 0,
      customerReturnRatePercent: Number(customerReturnRate) || 0,
      grossMarginPerOrder: marginResult.grossMargin,
      customerReturnCharge: Number(customerReturnCharge) || 0,
    });
  } catch (err: any) {
    returnCalcError = err.message;
  }

  const handleSaveToProduct = async () => {
    if (!selectedSku) return;
    const p = products.find((prod) => prod.sku === selectedSku);
    if (!p) return;

    setSaving(true);
    const res = await apiFetch(`/api/products/${p.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purchasePrice: Number(basePrice),
        packingCharge: Number(packingCharge),
        shippingLabelCharge: Number(shippingLabelCharge),
        petrolTransportCharge: Number(petrolTransportCharge),
        otherCharge: Number(otherCharge),
        customerReturnCharge: Number(customerReturnCharge),
        defaultSettlement: Number(settlementAmount),
        rtoRate: Number(rtoRate),
        customerReturnRate: Number(customerReturnRate),
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, ...data.product } : x)));
      toast.success(`Pricing saved to ${selectedSku}. Order profits now use it.`);
      setSaveSuccess(true);
      window.history.replaceState(null, "", `?sku=${encodeURIComponent(p.sku)}`);
      setTimeout(() => setSaveSuccess(false), 3000);
    } else {
      toast.error(data.error || "Failed to update product pricing");
    }
  };

  const current = products.find((x) => x.sku === selectedSku);
  const unsaved =
    !!current &&
    (basePrice !== current.purchasePrice ||
      packingCharge !== current.packingCharge ||
      shippingLabelCharge !== current.shippingLabelCharge ||
      petrolTransportCharge !== current.petrolTransportCharge ||
      otherCharge !== current.otherCharge ||
      customerReturnCharge !== current.customerReturnCharge ||
      settlementAmount !== current.defaultSettlement ||
      rtoRate !== (current.rtoRate ?? DEFAULT_RTO_RATE) ||
      customerReturnRate !== (current.customerReturnRate ?? DEFAULT_CUSTOMER_RETURN_RATE));

  const costFields = [
    { label: "Base Purchase Price", hint: "Direct factory buy cost", value: basePrice, set: setBasePrice },
    { label: "Packing Bag & Tape Charge", hint: "Bag, box and security tape", value: packingCharge, set: setPackingCharge },
    { label: "Shipping Label Charge", hint: "Thermal sticker barcode print", value: shippingLabelCharge, set: setShippingLabelCharge },
    { label: "Petrol + Transport Charge", hint: "Courier drop / Surat logistics", value: petrolTransportCharge, set: setPetrolTransportCharge },
    { label: "Other Operational Charge", hint: "Labor, warehouse and misc", value: otherCharge, set: setOtherCharge },
    { label: "Bank Settlement Amount", hint: `Net payout from ${channel.name}`, value: settlementAmount, set: setSettlementAmount },
  ];

  const unitNet = returnProfitResult ? returnProfitResult.netProfitPerOrder : 0;
  const unitNetPct =
    returnProfitResult && marginResult.settlement > 0
      ? ((returnProfitResult.netProfitPerOrder / marginResult.settlement) * 100).toFixed(1)
      : "0.0";
  const inverseTone = (value: number) => (value < 0 ? "text-inverse-negative" : "text-inverse-positive");

  return (
    <>
      <PageHeader
        title="Pricing & Margin Calculator"
        description="Unit cost calculation (Padtar) and return-based net profit estimation"
      />

      <PageContainer>
        <ContentSection>
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-4 sm:px-5">
            <FormField label="Product SKU" className="w-full sm:w-96">
              {(ids) => (
                <Select {...ids} value={selectedSku} onChange={(e) => handleSkuChange(e.target.value)}>
                  <option value="">Custom Manual Simulation</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.sku}>
                      {p.sku} - {p.name.slice(0, 50)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            {selectedSku && (
              <div className="flex flex-wrap items-center gap-3">
              {unsaved && <span className="text-sm text-warning" role="status">Unsaved changes</span>}
              <Button variant="primary" icon={saveSuccess ? CheckCircle2 : Save} loading={saving} onClick={handleSaveToProduct}>
                {saveSuccess ? "Saved to SKU" : `Save Pricing to ${selectedSku}`}
              </Button>
              </div>
            )}
          </div>
        </ContentSection>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <ContentSection
            title="Product cost inputs"
            description="These add up to the final Padtar price"
            className="lg:col-span-7"
            bodyClassName="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5"
          >
            {costFields.map((f) => (
              <FormField key={f.label} label={f.label} hint={f.hint} error={f.value < 0 ? "Amount cannot be negative" : undefined}>
                {(ids) => <CurrencyInput {...ids} min="0" value={f.value} onChange={(e) => f.set(parseFloat(e.target.value) || 0)} />}
              </FormField>
            ))}
          </ContentSection>

          <section className="flex flex-col rounded-lg bg-inverse p-5 text-surface sm:p-6 lg:col-span-5" aria-live="polite" aria-label="Unit margin breakdown">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-md font-semibold">Unit Margin Breakdown</h2>
              <span className="text-xs text-inverse-muted">Per dispatched unit</span>
            </div>

            <div className="mt-5 border-b border-inverse-line pb-5">
              <p className="text-xs text-inverse-muted">Expected Unit Net Margin</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
                <span className={cn("num text-3xl font-semibold tracking-tight", inverseTone(unitNet))}>{formatCurrency(unitNet)}</span>
                <span className={cn("num text-md font-medium", inverseTone(unitNet))}>{unitNetPct}%</span>
              </p>
              <p className="num mt-1 text-xs text-inverse-muted">
                After {rtoRate}% RTO and {customerReturnRate}% returns at ₹{customerReturnCharge}
              </p>
            </div>

            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt>
                  Final Padtar Price
                  <span className="num block text-xs text-inverse-muted">
                    ₹{basePrice} + ₹{packingCharge} + ₹{shippingLabelCharge} + ₹{petrolTransportCharge} + ₹{otherCharge}
                  </span>
                </dt>
                <dd className="num text-xl font-semibold">{formatCurrency(marginResult.totalCost)}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt>Bank Settlement</dt>
                <dd className="num text-xl font-semibold">{formatCurrency(marginResult.settlement)}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt>
                  Gross Margin
                  <span className="num block text-xs text-inverse-muted">{marginResult.grossMarginPercentage}% of settlement</span>
                </dt>
                <dd className={cn("num text-xl font-semibold", marginResult.grossMargin < 0 && "text-inverse-negative")}>
                  {formatCurrency(marginResult.grossMargin)}
                </dd>
              </div>
            </dl>

            <p className="mt-auto pt-5 text-xs text-inverse-muted">
              Net margin accounts for real-world delivered ratio and return shipping penalties.
            </p>
          </section>
        </div>

        <ContentSection
          title="Return-Based Profit Calculation"
          description="Estimated margin model: expected profit after RTO loss and customer return shipping penalties"
          bodyClassName="space-y-5 p-4 sm:p-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <FormField label="Total Orders Simulated (N)" hint="Orders dispatched">
              {(ids) => (
                <Input {...ids} type="number" min="1" value={totalOrders} onChange={(e) => setTotalOrders(parseInt(e.target.value, 10) || 1)} />
              )}
            </FormField>
            <FormField label="Courier RTO Rate (%)" hint="RTO fee is ₹0">
              {(ids) => (
                <Input {...ids} type="number" step="0.1" min="0" max="100" value={rtoRate} onChange={(e) => setRtoRate(parseFloat(e.target.value) || 0)} />
              )}
            </FormField>
            <FormField label="Customer Return Rate (%)" hint="Attracts return penalty">
              {(ids) => (
                <Input
                  {...ids}
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={customerReturnRate}
                  onChange={(e) => setCustomerReturnRate(parseFloat(e.target.value) || 0)}
                />
              )}
            </FormField>
            <FormField label="Customer Return Charge" hint="Default: ₹175 per return">
              {(ids) => (
                <CurrencyInput {...ids} step="1" value={customerReturnCharge} onChange={(e) => setCustomerReturnCharge(parseFloat(e.target.value) || 0)} />
              )}
            </FormField>
          </div>

          {returnCalcError ? (
            <Alert tone="negative">{returnCalcError}</Alert>
          ) : returnProfitResult ? (
            <>
              <MetricGroup columns="4c">
                <MetricCard compact label="Total Simulated Orders" value={returnProfitResult.totalOrders} />
                <MetricCard compact label={`RTO Orders (${rtoRate}%)`} value={returnProfitResult.rtoOrders} />
                <MetricCard compact label={`Customer Returns (${customerReturnRate}%)`} value={returnProfitResult.customerReturns} />
                <MetricCard compact label="Delivered / Retained Orders" value={returnProfitResult.deliveredOrders} />
                <MetricCard compact label="Margin Per Delivered" value={formatCurrency(returnProfitResult.grossMarginPerOrder)} />
                <MetricCard
                  compact
                  label="Total Gross Margin"
                  value={formatCurrency(returnProfitResult.totalGrossMargin)}
                  description={`${returnProfitResult.deliveredOrders} × ₹${returnProfitResult.grossMarginPerOrder}`}
                />
                <MetricCard
                  compact
                  label="Total Return Charges"
                  tone={returnProfitResult.totalCustomerReturnCharges > 0 ? "negative" : "default"}
                  value={formatCurrency(returnProfitResult.totalCustomerReturnCharges)}
                  description={`${returnProfitResult.customerReturns} × ₹${customerReturnCharge}`}
                />
                <MetricCard
                  compact
                  label="Estimated Net Profit"
                  tone={returnProfitResult.netProfit < 0 ? "negative" : "positive"}
                  value={formatCurrency(returnProfitResult.netProfit)}
                />
              </MetricGroup>

              <div className="grid grid-cols-1 gap-5 rounded-lg border border-line bg-subtle p-5 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-ink-2">Actual Expected Profit Per Total Order</p>
                  <p className={cn("num mt-1 text-3xl font-semibold tracking-tight", unitNet < 0 ? "text-negative" : "text-positive")}>
                    {formatCurrency(returnProfitResult.netProfitPerOrder)}
                  </p>
                  <p className="text-sm text-ink-2">Across all {returnProfitResult.totalOrders} dispatched orders</p>
                </div>
                <div className="sm:border-l sm:border-line sm:pl-5">
                  <p className="text-sm font-medium text-ink-2">Return Penalty Impact Per Order</p>
                  <p className="num mt-1 text-3xl font-semibold tracking-tight text-negative">
                    -{formatCurrency(returnProfitResult.returnImpactPerOrder)}
                  </p>
                  <p className="text-sm text-ink-2">
                    Delivered margin ₹{returnProfitResult.grossMarginPerOrder} reduced by ₹{returnProfitResult.returnImpactPerOrder.toFixed(2)} due to
                    return penalties
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </ContentSection>
      </PageContainer>
    </>
  );
}

export default function PricingCalculatorPage() {
  return (
    <Suspense fallback={<LoadingIndicator label="Loading calculator..." />}>
      <CalculatorContent />
    </Suspense>
  );
}
