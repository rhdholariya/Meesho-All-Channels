"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calculator, Package, Pencil, Plus, Tag as TagIcon, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shell/Header";
import {
  Alert,
  Button,
  Column,
  ContentSection,
  CurrencyDisplay,
  CurrencyInput,
  DataTable,
  FilterDropdown,
  FormField,
  IconButton,
  Input,
  LinkButton,
  MarginBadge,
  Modal,
  OverlayForm,
  PageContainer,
  ProfitIndicator,
  SearchInput,
  Select,
  StatusBadge,
  SubHeading,
  TableSummary,
  Tag,
  iconButtonClass,
  useConfirm,
  useToast,
} from "@/components/ui";
import { DEFAULT_CUSTOMER_RETURN_RATE, DEFAULT_RTO_RATE, calculateNetMargin } from "@/lib/pricing-calculator";
import { apiFetch } from "@/lib/api-client";

const NEW_PRODUCT = {
  sku: "",
  name: "",
  categoryId: "",
  brand: "",
  size: "L",
  packQuantity: 1,
  catalogId: "",
  purchasePrice: 0,
  packingCharge: 10,
  shippingLabelCharge: 1,
  petrolTransportCharge: 2,
  otherCharge: 4,
  customerReturnCharge: 175,
  defaultSettlement: 0,
  sellingPrice: 0,
  gstPercentage: 5,
  isActive: true,
};

const COST_FIELDS = [
  { key: "purchasePrice", label: "Base Purchase Price" },
  { key: "packingCharge", label: "Packing Bag & Tape" },
  { key: "shippingLabelCharge", label: "Shipping Label" },
  { key: "petrolTransportCharge", label: "Petrol + Transport" },
  { key: "otherCharge", label: "Other Charge" },
  { key: "customerReturnCharge", label: "Customer Return Charge" },
];

/** Padtar, gross and return-based net margin of one product. */
function productMargins(p: any) {
  const ops = p.packingCharge + p.shippingLabelCharge + p.petrolTransportCharge + p.otherCharge;
  const padtar = p.purchasePrice + ops;
  const gross = p.defaultSettlement - padtar;
  const net = calculateNetMargin({
    grossMargin: gross,
    settlementAmount: p.defaultSettlement,
    rtoRatePercent: p.rtoRate ?? DEFAULT_RTO_RATE,
    customerReturnRatePercent: p.customerReturnRate ?? DEFAULT_CUSTOMER_RETURN_RATE,
    customerReturnCharge: p.customerReturnCharge ?? 175,
  });
  return {
    ops,
    padtar,
    gross,
    grossPct: p.defaultSettlement > 0 ? ((gross / p.defaultSettlement) * 100).toFixed(1) : "0.0",
    net: net.netMargin,
    netPct: net.netMarginPercentage.toFixed(1),
  };
}

export default function ProductsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [saving, setSaving] = useState(false);

  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [unknownSkus, setUnknownSkus] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");

  // Modal states
  const [showProductModal, setShowProductModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);

  // Category form
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");

  // Product form
  const [formData, setFormData] = useState<any>(NEW_PRODUCT);

  const fetchData = () => {
    setLoading(true);
    Promise.all([
      apiFetch("/api/products").then((r) => r.json()),
      apiFetch("/api/categories").then((r) => r.json()),
      apiFetch("/api/import/unknown-skus").then((r) => r.json()),
    ])
      .then(([prodData, catData, unkData]) => {
        if (prodData.success) setProducts(prodData.products);
        if (catData.success) {
          setCategories(catData.categories);
          if (catData.categories.length > 0 && !formData.categoryId) {
            setFormData((prev: any) => ({
              ...prev,
              categoryId: catData.categories[0].id,
            }));
          }
        }
        if (unkData.success) setUnknownSkus(unkData.unknownSkus);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName) return;

    const res = await apiFetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCatName, description: newCatDesc }),
    });

    const data = await res.json();
    if (data.success) {
      toast.success("Category created.");
      setShowCategoryModal(false);
      setNewCatName("");
      setNewCatDesc("");
      fetchData();
    } else {
      toast.error(data.error || "Failed to create category");
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.sku || !formData.name || !formData.categoryId) {
      toast.error("SKU, Name, and Category are required");
      return;
    }

    const url = editingProduct
      ? `/api/products/${editingProduct.id}`
      : "/api/products";
    const method = editingProduct ? "PUT" : "POST";

    setSaving(true);
    const res = await apiFetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...formData,
        purchasePrice: parseFloat(formData.purchasePrice) || 0,
        packingCharge: parseFloat(formData.packingCharge) || 0,
        shippingLabelCharge: parseFloat(formData.shippingLabelCharge) || 0,
        petrolTransportCharge: parseFloat(formData.petrolTransportCharge) || 0,
        otherCharge: parseFloat(formData.otherCharge) || 0,
        customerReturnCharge: parseFloat(formData.customerReturnCharge) || 0,
        defaultSettlement: parseFloat(formData.defaultSettlement) || 0,
        sellingPrice: parseFloat(formData.sellingPrice) || 0,
        gstPercentage: parseFloat(formData.gstPercentage) || 5,
        packQuantity: parseInt(formData.packQuantity, 10) || 1,
      }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    setSaving(false);
    if (data.success) {
      toast.success("Product saved.");
      setShowProductModal(false);
      setEditingProduct(null);
      fetchData();
    } else {
      toast.error(data.error || "Failed to save product");
    }
  };

  const handleDeleteProduct = async (id: string) => {
    const ok = await confirm({
      title: "Delete product",
      message: "Are you sure you want to delete this product?",
      confirmLabel: "Delete",
    });
    if (!ok) return;

    const res = await apiFetch(`/api/products/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (data.success) {
      fetchData();
    } else {
      toast.error(data.error || "Failed to delete product");
    }
  };

  const openEditModal = (p: any) => {
    setEditingProduct(p);
    setFormData({
      sku: p.sku,
      name: p.name,
      categoryId: p.categoryId,
      brand: p.brand || "",
      size: p.size || "",
      packQuantity: p.packQuantity || 1,
      catalogId: p.catalogId || "",
      purchasePrice: p.purchasePrice,
      packingCharge: p.packingCharge,
      shippingLabelCharge: p.shippingLabelCharge,
      petrolTransportCharge: p.petrolTransportCharge,
      otherCharge: p.otherCharge,
      customerReturnCharge: p.customerReturnCharge,
      defaultSettlement: p.defaultSettlement,
      sellingPrice: p.sellingPrice,
      gstPercentage: p.gstPercentage,
      isActive: p.isActive,
    });
    setShowProductModal(true);
  };

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.sku.toLowerCase().includes(search.toLowerCase()) ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.catalogId && p.catalogId.includes(search));
    const matchesCat =
      selectedCategory === "ALL" || p.categoryId === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFormData({ ...formData, [key]: e.target.value });

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormData({ ...NEW_PRODUCT, brand: products[0]?.brand ?? "", categoryId: categories[0]?.id || "" });
    setShowProductModal(true);
  };

  const preview = productMargins({
    purchasePrice: parseFloat(formData.purchasePrice) || 0,
    packingCharge: parseFloat(formData.packingCharge) || 0,
    shippingLabelCharge: parseFloat(formData.shippingLabelCharge) || 0,
    petrolTransportCharge: parseFloat(formData.petrolTransportCharge) || 0,
    otherCharge: parseFloat(formData.otherCharge) || 0,
    customerReturnCharge: parseFloat(formData.customerReturnCharge) || 0,
    rtoRate: editingProduct?.rtoRate,
    customerReturnRate: editingProduct?.customerReturnRate,
    defaultSettlement: parseFloat(formData.defaultSettlement) || 0,
  });

  const columns: Column<any>[] = [
    { key: "sku", header: "Supplier SKU", cell: ({ p }) => <Tag>{p.sku}</Tag> },
    {
      key: "product",
      header: "Product Details",
      wrap: true,
      cell: ({ p }) => (
        <div className="w-[200px]">
          <p className="line-clamp-2 font-medium" title={p.name}>{p.name}</p>
          <p className="text-xs text-ink-2">
            {p.size || "Free"}, {p.packQuantity} Pcs, {p.brand}
          </p>
        </div>
      ),
    },
    { key: "category", header: "Category", cell: ({ p }) => p.category?.name || "Diapers" },
    { key: "catalog", header: "Catalog ID", cell: ({ p }) => <span className="num text-ink-2">{p.catalogId || "-"}</span> },
    { key: "base", header: "Base Purchase", align: "right", cell: ({ p }) => <CurrencyDisplay value={p.purchasePrice} /> },
    { key: "ops", header: "Packing & Ops", align: "right", cell: ({ m }) => <CurrencyDisplay value={m.ops} muted /> },
    {
      key: "padtar",
      header: "Final Padtar",
      align: "right",
      highlight: true,
      cell: ({ m }) => <CurrencyDisplay value={m.padtar} className="font-semibold" />,
    },
    { key: "settlement", header: "Default Settlement", align: "right", cell: ({ p }) => <CurrencyDisplay value={p.defaultSettlement} /> },
    { key: "gross", header: "Gross Margin", align: "right", cell: ({ m }) => <MarginBadge value={m.gross} percent={m.grossPct} /> },
    {
      key: "net",
      header: "Net Margin",
      align: "right",
      highlight: true,
      cell: ({ m }) => <MarginBadge emphasis value={m.net} percent={m.netPct} />,
    },
    { key: "status", header: "Status", cell: ({ p }) => <StatusBadge status={p.isActive ? "Active" : "Inactive"} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      pinned: true,
      cell: ({ p }) => (
        <div className="flex justify-end">
          <Link
            href={`/calculator?sku=${p.sku}`}
            className={iconButtonClass("default", "sm")}
            title="Open in Margin Calculator"
            aria-label={`Open ${p.sku} in Margin Calculator`}
          >
            <Calculator className="h-4 w-4" aria-hidden />
          </Link>
          <IconButton icon={Pencil} label={`Edit ${p.sku}`} size="sm" onClick={() => openEditModal(p)} />
          <IconButton icon={Trash2} label={`Delete ${p.sku}`} size="sm" tone="danger" onClick={() => handleDeleteProduct(p.id)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Product Catalog & SKU Costing"
        description="Manage product master, direct factory purchase costs, packing expenses (Padtar), and margins"
      />

      <PageContainer>
        {unknownSkus.length > 0 && (
          <Alert
            tone="warning"
            title={`${unknownSkus.length} unmapped ${unknownSkus.length === 1 ? "SKU" : "SKUs"} detected from imports`}
            action={<LinkButton href="/import" size="sm">Resolve SKUs</LinkButton>}
          >
            Orders were imported safely, but require product mapping for accurate cost calculations.
          </Alert>
        )}

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex min-w-0 grow basis-full flex-wrap gap-2 sm:basis-96">
              <SearchInput
                label="Search products"
                placeholder="Search by SKU, Product Name, Catalog ID..."
                value={search}
                onChange={setSearch}
                className="w-full sm:w-80"
              />
              <FilterDropdown
                label="Filter products by category"
                value={selectedCategory}
                onChange={setSelectedCategory}
                allLabel={`All Categories (${products.length})`}
                options={categories.map((c) => ({ value: c.id, label: `${c.name} (${c._count?.products || 0})` }))}
                className="w-full sm:w-auto"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button icon={TagIcon} onClick={() => setShowCategoryModal(true)}>New Category</Button>
              <Button variant="primary" icon={Plus} onClick={openCreateModal}>Add New Product</Button>
            </div>
          </div>

          <TableSummary total={filteredProducts.length} noun="products configured" />
          <DataTable
            label="Product catalog and unit costing"
            columns={columns}
            rows={filteredProducts.map((p) => ({ p, m: productMargins(p) }))}
            rowKey={({ p }) => p.id}
            loading={loading}
            empty={{
              icon: Package,
              title: "No products found",
              description: "Click Add New Product to create one.",
            }}
          />
        </ContentSection>
      </PageContainer>

      <Modal
        open={showProductModal}
        onClose={() => setShowProductModal(false)}
        size="lg"
        title={editingProduct ? `Edit Product: ${editingProduct.sku}` : "Add New Product"}
      >
        <OverlayForm
          onSubmit={handleSaveProduct}
          footer={
            <>
              <Button onClick={() => setShowProductModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Save Product</Button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Supplier SKU (Unique Code)" required>
              {(ids) => <Input {...ids} type="text" required placeholder="e.g. R00B_L_75" value={formData.sku} onChange={set("sku")} />}
            </FormField>
            <FormField label="Product Category" required>
              {(ids) => (
                <Select {...ids} value={formData.categoryId} onChange={set("categoryId")}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField label="Product Title / Name" required className="sm:col-span-2">
              {(ids) => (
                <Input
                  {...ids}
                  type="text"
                  required
                  placeholder="e.g. Baby Diaper || L Size || 9 to 14 Kg capacity || 75 Pcs Of 1 Pack"
                  value={formData.name}
                  onChange={set("name")}
                />
              )}
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <FormField label="Size">
              {(ids) => <Input {...ids} type="text" placeholder="e.g. XXL, L, S" value={formData.size} onChange={set("size")} />}
            </FormField>
            <FormField label="Pack Qty">
              {(ids) => <Input {...ids} type="number" value={formData.packQuantity} onChange={set("packQuantity")} />}
            </FormField>
            <FormField label="Catalog ID">
              {(ids) => <Input {...ids} type="text" placeholder="e.g. 607008485" value={formData.catalogId} onChange={set("catalogId")} />}
            </FormField>
            <FormField label="GST %">
              {(ids) => <Input {...ids} type="number" step="any" value={formData.gstPercentage} onChange={set("gstPercentage")} />}
            </FormField>
          </div>

          <div className="space-y-4 rounded-lg border border-line bg-subtle p-4">
            <SubHeading>Direct costs and operational expenses (Padtar)</SubHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {COST_FIELDS.map((f) => (
                <FormField key={f.key} label={f.label} required={f.key === "purchasePrice"}>
                  {(ids) => <CurrencyInput {...ids} required={f.key === "purchasePrice"} value={formData[f.key]} onChange={set(f.key)} />}
                </FormField>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Default Bank Settlement Amount">
              {(ids) => <CurrencyInput {...ids} value={formData.defaultSettlement} onChange={set("defaultSettlement")} />}
            </FormField>
            <FormField label="Selling / Listing Price">
              {(ids) => <CurrencyInput {...ids} value={formData.sellingPrice} onChange={set("sellingPrice")} />}
            </FormField>
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-lg border border-line p-4 sm:grid-cols-3" aria-live="polite">
            <div>
              <dt className="text-xs text-ink-2">Final Padtar</dt>
              <dd className="text-md font-semibold"><CurrencyDisplay value={preview.padtar} /></dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Gross Margin ({preview.grossPct}%)</dt>
              <dd className="text-md font-semibold"><CurrencyDisplay value={preview.gross} /></dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Net Margin ({preview.netPct}%)</dt>
              <dd className="text-md"><ProfitIndicator value={preview.net} signed={false} className="font-semibold" /></dd>
            </div>
          </dl>
        </OverlayForm>
      </Modal>

      <Modal open={showCategoryModal} onClose={() => setShowCategoryModal(false)} title="Add Product Category">
        <OverlayForm
          onSubmit={handleCreateCategory}
          footer={
            <>
              <Button onClick={() => setShowCategoryModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create Category</Button>
            </>
          }
        >
          <FormField label="Category Name" required>
            {(ids) => (
              <Input {...ids} type="text" required placeholder="e.g. Sanitary Pads" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} />
            )}
          </FormField>
          <FormField label="Description">
            {(ids) => (
              <Input
                {...ids}
                type="text"
                placeholder="e.g. Sanitary napkins and feminine hygiene products"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
              />
            )}
          </FormField>
        </OverlayForm>
      </Modal>
    </>
  );
}
