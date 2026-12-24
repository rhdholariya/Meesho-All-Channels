import { formatDate, formatDateOnly } from "@/lib/utils";
import { StackedCell } from "./table";

/** Date with the time underneath, in IST. */
export function DateCell({ value }: { value: string | Date | null | undefined }) {
  const [, time] = formatDate(value).split(",");
  return <StackedCell primary={<span className="num font-medium">{formatDateOnly(value)}</span>} secondary={time && <span className="num">{time.trim()}</span>} />;
}
