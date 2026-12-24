import { MAX_FILE_BYTES } from "@/lib/expenses";
import { apiFetch } from "@/lib/api-client";

export const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

/** Phone photos are far larger than needed to read a bill, so big ones are reduced before saving. */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 1_000_000) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export async function callApi<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, { cache: "no-store", ...init }).catch(() => null);
  if (!res) throw new Error("Could not reach the server. Check your connection and try again.");
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.error || "Something went wrong. Please try again.");
  return body;
}

export const sendJson = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function uploadFile(file: File, expenseId: string, paymentId?: string) {
  const ready = await shrinkPhoto(file);
  if (ready.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 4 MB`);
  const form = new FormData();
  form.append("file", ready);
  form.append("expenseId", expenseId);
  if (paymentId) form.append("paymentId", paymentId);
  return callApi("/api/expenses/files", { method: "POST", body: form });
}
