import { NextRequest, NextResponse } from "next/server";
import { getOrderDetails, updateOrder } from "@/services/order.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { orderChangesSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const GET = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const order = await getOrderDetails(params.id);
    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, order });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch order details" },
      { status: 500 }
    );
  }
});

export const PUT = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const body = orderChangesSchema.parse(await req.json());
    const updated = await updateOrder(params.id, body);
    return NextResponse.json({ success: true, order: updated });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update order" },
      { status: 500 }
    );
  }
});
