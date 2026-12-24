import prisma from "@/lib/prisma";

export interface CreateProductInput {
  sku: string;
  name: string;
  categoryId: string;
  brand?: string;
  description?: string;
  size?: string;
  packQuantity?: number;
  catalogId?: string;
  purchasePrice: number;
  packingCharge?: number;
  shippingLabelCharge?: number;
  petrolTransportCharge?: number;
  otherCharge?: number;
  customerReturnCharge?: number;
  courierRtoCharge?: number;
  rtoRate?: number | null;
  customerReturnRate?: number | null;
  defaultSettlement?: number;
  sellingPrice?: number;
  gstPercentage?: number;
  isActive?: boolean;
}

export async function getCategories() {
  return await prisma.productCategory.findMany({
    include: {
      _count: {
        select: { products: true },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function createCategory(name: string, description?: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return await prisma.productCategory.create({
    data: {
      name,
      description,
      slug,
    },
  });
}

export async function getProducts(options?: {
  categoryId?: string;
  search?: string;
  activeOnly?: boolean;
}) {
  const where: any = {};
  if (options?.categoryId) {
    where.categoryId = options.categoryId;
  }
  if (options?.activeOnly) {
    where.isActive = true;
  }
  if (options?.search) {
    where.OR = [
      { sku: { contains: options.search, mode: "insensitive" } },
      { name: { contains: options.search, mode: "insensitive" } },
      { catalogId: { contains: options.search, mode: "insensitive" } },
      { brand: { contains: options.search, mode: "insensitive" } },
    ];
  }

  return await prisma.product.findMany({
    where,
    include: {
      category: true,
      _count: {
        select: { orders: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getProductBySku(sku: string) {
  return await prisma.product.findFirst({
    where: { sku },
    include: { category: true },
  });
}

export async function createProduct(input: CreateProductInput) {
  return await prisma.product.create({
    data: {
      sku: input.sku.trim(),
      name: input.name.trim(),
      categoryId: input.categoryId,
      brand: input.brand || "",
      description: input.description,
      size: input.size,
      packQuantity: input.packQuantity || 1,
      catalogId: input.catalogId,
      purchasePrice: input.purchasePrice,
      packingCharge: input.packingCharge ?? 10.0,
      shippingLabelCharge: input.shippingLabelCharge ?? 1.0,
      petrolTransportCharge: input.petrolTransportCharge ?? 2.0,
      otherCharge: input.otherCharge ?? 4.0,
      customerReturnCharge: input.customerReturnCharge ?? 175.0,
      courierRtoCharge: input.courierRtoCharge ?? 0.0,
      rtoRate: input.rtoRate,
      customerReturnRate: input.customerReturnRate,
      defaultSettlement: input.defaultSettlement ?? 0.0,
      sellingPrice: input.sellingPrice ?? 0.0,
      gstPercentage: input.gstPercentage ?? 5.0,
      isActive: input.isActive ?? true,
    },
  });
}

export async function updateProduct(
  id: string,
  input: Partial<CreateProductInput>
) {
  return await prisma.product.update({
    where: { id },
    data: input,
  });
}

export async function deleteProduct(id: string) {
  // Its orders stay, and show up again as unmapped SKUs.
  const [, product] = await prisma.$transaction([
    prisma.order.updateMany({ where: { productId: id }, data: { productId: null } }),
    prisma.product.delete({ where: { id } }),
  ]);
  return product;
}

export async function getUnknownSkus() {
  // Find orders where productId is null or order is marked as mapping required
  const unknownOrders = await prisma.order.findMany({
    where: {
      OR: [
        { productId: null },
        { notes: { contains: "SKU Mapping Required" } },
      ],
    },
    select: {
      supplierSku: true,
      productName: true,
      catalogId: true,
      subOrderNo: true,
    },
  });

  const skuMap = new Map<
    string,
    { sku: string; sampleName: string; catalogId?: string; orderCount: number }
  >();

  for (const o of unknownOrders) {
    const sku = o.supplierSku;
    if (!skuMap.has(sku)) {
      skuMap.set(sku, {
        sku,
        sampleName: o.productName,
        catalogId: o.catalogId || undefined,
        orderCount: 1,
      });
    } else {
      skuMap.get(sku)!.orderCount += 1;
    }
  }

  return Array.from(skuMap.values());
}

export async function mapUnknownSku(sku: string, productId: string) {
  // Link all unmapped orders with this SKU to the target productId
  const product = await prisma.product.findUnique({
    where: { id: productId },
  });

  if (!product) throw new Error("Product not found");

  const updateResult = await prisma.order.updateMany({
    where: { supplierSku: sku },
    data: {
      productId: product.id,
      notes: null,
    },
  });

  return { updatedOrders: updateResult.count };
}
