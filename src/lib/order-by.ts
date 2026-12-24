import { Prisma } from "@prisma/client";

/**
 * Builds a deterministic `orderBy` for paginated lists.
 * - Optional columns keep empty values at the low end (Postgres would otherwise put them first when descending).
 * - `id` breaks ties so a row can never repeat or go missing between pages.
 */
export function stableOrderBy(
  model: "Order" | "ReturnRecord",
  field: string,
  sort: "asc" | "desc"
): any[] {
  const meta = Prisma.dmmf.datamodel.models
    .find((m) => m.name === model)
    ?.fields.find((f) => f.name === field);
  const primary =
    meta && !meta.isRequired
      ? { [field]: { sort, nulls: sort === "desc" ? "last" : "first" } }
      : { [field]: sort };
  return field === "id" ? [primary] : [primary, { id: sort }];
}
