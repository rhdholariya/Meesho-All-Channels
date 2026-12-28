"use client";

import { useEffect, useState } from "react";
import { Building, DownloadCloud, Save } from "lucide-react";
import { useBusiness } from "@/components/business/BusinessProvider";
import { SUPPLIER_ID_HINT } from "@/components/business/BusinessForm";
import { PLATFORM_NAMES } from "@/lib/business";
import { PageHeader } from "@/components/shell/Header";
import MeeshoIntegrationSection from "@/components/settings/MeeshoIntegrationSection";
import FlipkartApiSection from "@/components/settings/FlipkartApiSection";
import { channelOf } from "@/lib/business";
import {
  Alert,
  Button,
  ContentSection,
  CopyButton,
  CurrencyInput,
  FormField,
  Input,
  PageContainer,
  Tabs,
  useToast,
} from "@/components/ui";
import { apiFetch } from "@/lib/api-client";

export default function SettingsPage() {
  const toast = useToast();

  const { business, refresh } = useBusiness();
  const isMeesho = business.platform === "MEESHO";
  const isFlipkart = business.platform === "FLIPKART";
  const [activeTab, setActiveTab] = useState<"meesho" | "flipkart" | "business">("business");

  const [settings, setSettings] = useState<any>({
    businessName: business.businessName,
    businessAddress: "",
    businessGstin: business.businessGstin,
    supplierId: business.supplierId,
    ownerName: business.ownerName,
    city: business.city,
    defaultPackingCharge: 10,
    defaultShippingLabelCharge: 1,
    defaultPetrolTransportCharge: 2,
    defaultOtherCharge: 4,
    defaultCustomerReturnCharge: 175,
    defaultRtoRate: 18,
    defaultCustomerReturnRate: 7,
    defaultGstRate: 5,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Check url search params for tab
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "meesho" && isMeesho) {
        setActiveTab("meesho");
      }
    }

    apiFetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.settings) {
          setSettings(data.settings);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...settings,
        defaultPackingCharge: parseFloat(settings.defaultPackingCharge) || 0,
        defaultShippingLabelCharge:
          parseFloat(settings.defaultShippingLabelCharge) || 0,
        defaultPetrolTransportCharge:
          parseFloat(settings.defaultPetrolTransportCharge) || 0,
        defaultOtherCharge: parseFloat(settings.defaultOtherCharge) || 0,
        defaultCustomerReturnCharge:
          parseFloat(settings.defaultCustomerReturnCharge) || 0,
        defaultRtoRate: parseFloat(settings.defaultRtoRate) || 0,
        defaultCustomerReturnRate:
          parseFloat(settings.defaultCustomerReturnRate) || 0,
        defaultGstRate: parseFloat(settings.defaultGstRate) || 5,
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      toast.success("Settings saved.");
      refresh().catch(() => {});
    } else {
      toast.error(data.error || "Failed to update settings");
    }
  };

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) => setSettings({ ...settings, [key]: e.target.value });

  return (
    <>
      <PageHeader
        title="Settings & Integrations"
        description={isMeesho
          ? "Meesho Seller Panel integration, sync schedule, company profile, and default operational costs"
          : isFlipkart
          ? "Flipkart Seller API, sync schedule, company profile, and default operational costs"
          : "Company profile and default operational costs"}
      />

      <PageContainer className="max-w-[1120px]">
        <div className="border-b border-line">
          <Tabs
            label="Settings sections"
            value={activeTab}
            onChange={setActiveTab}
            className="-mb-px"
            items={[
              { id: "business", label: "Business Profile & Operational Costs", icon: Building },
              ...(isMeesho ? [{ id: "meesho" as const, label: "Meesho Seller Panel Integration", icon: DownloadCloud }] : []),
              ...(isFlipkart ? [{ id: "flipkart" as const, label: "Flipkart Seller API", icon: DownloadCloud }] : []),
            ]}
          />
        </div>

        {activeTab === "meesho" && isMeesho && <MeeshoIntegrationSection />}

        {activeTab === "flipkart" && isFlipkart && <FlipkartApiSection />}

        {activeTab === "business" && (
          <form onSubmit={handleSave} className="space-y-5">
            <ContentSection
              title="Company & GSTIN Profile"
              description={`Used only for this ${PLATFORM_NAMES[business.platform]} business`}
              bodyClassName="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5"
            >
              <FormField label="Business / Seller Name" required>
                {(ids) => <Input {...ids} type="text" required value={settings.businessName} onChange={set("businessName")} />}
              </FormField>
              <FormField label="GSTIN">
                {(ids) => (
                  <span className="relative block">
                    <Input {...ids} type="text" value={settings.businessGstin ?? ""} onChange={set("businessGstin")} className="num pr-10" />
                    <CopyButton value={settings.businessGstin ?? ""} label="Copy GSTIN" className="absolute right-2 top-1/2 -translate-y-1/2" />
                  </span>
                )}
              </FormField>
              <FormField label="Owner Name">
                {(ids) => <Input {...ids} type="text" value={settings.ownerName} onChange={set("ownerName")} />}
              </FormField>
              <FormField label="City">
                {(ids) => <Input {...ids} type="text" value={settings.city} onChange={set("city")} />}
              </FormField>
              {isMeesho && (
                <FormField label={`${channelOf(business.platform).name} ${channelOf(business.platform).sellerIdLabel}`} hint={SUPPLIER_ID_HINT} className="sm:col-span-2">
                  {(ids) => <Input {...ids} type="text" inputMode="numeric" className="num" value={settings.supplierId ?? ""} onChange={set("supplierId")} />}
                </FormField>
              )}
              <FormField label="Registered Dispatch Address & Warehouse" className="sm:col-span-2">
                {(ids) => <Input {...ids} type="text" value={settings.businessAddress ?? ""} onChange={set("businessAddress")} />}
              </FormField>
            </ContentSection>

            <ContentSection
              title="Default Operational Charges"
              description="Applied to new SKUs: added to purchase price to compute Unit Padtar"
              bodyClassName="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4"
            >
              <FormField label="Packing Bag & Tape">
                {(ids) => <CurrencyInput {...ids} value={settings.defaultPackingCharge} onChange={set("defaultPackingCharge")} />}
              </FormField>
              <FormField label="Shipping Label">
                {(ids) => <CurrencyInput {...ids} value={settings.defaultShippingLabelCharge} onChange={set("defaultShippingLabelCharge")} />}
              </FormField>
              <FormField label="Petrol + Transport">
                {(ids) => <CurrencyInput {...ids} value={settings.defaultPetrolTransportCharge} onChange={set("defaultPetrolTransportCharge")} />}
              </FormField>
              <FormField label="Other Charges">
                {(ids) => <CurrencyInput {...ids} value={settings.defaultOtherCharge} onChange={set("defaultOtherCharge")} />}
              </FormField>
            </ContentSection>

            <ContentSection
              title="Return Algorithm & GST Defaults"
              description="Default parameters used in Estimated Margin calculations"
              bodyClassName="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4"
            >
              <FormField label="Customer Return Charge">
                {(ids) => <CurrencyInput {...ids} step="1" value={settings.defaultCustomerReturnCharge} onChange={set("defaultCustomerReturnCharge")} />}
              </FormField>
              <FormField label="Default RTO Rate (%)">
                {(ids) => <Input {...ids} type="number" step="0.1" value={settings.defaultRtoRate} onChange={set("defaultRtoRate")} />}
              </FormField>
              <FormField label="Customer Return Rate (%)">
                {(ids) => <Input {...ids} type="number" step="0.1" value={settings.defaultCustomerReturnRate} onChange={set("defaultCustomerReturnRate")} />}
              </FormField>
              <FormField label="Default GST Rate (%)">
                {(ids) => <Input {...ids} type="number" step="1" value={settings.defaultGstRate} onChange={set("defaultGstRate")} />}
              </FormField>
            </ContentSection>

            <Alert tone="info" title="Database">
              Orders, returns, claims, and payment records are stored permanently in PostgreSQL through Prisma.
            </Alert>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" icon={Save} loading={saving} disabled={loading}>Save Business Settings</Button>
            </div>
          </form>
        )}
      </PageContainer>
    </>
  );
}
