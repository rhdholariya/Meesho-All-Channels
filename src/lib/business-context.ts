import { AsyncLocalStorage } from "node:async_hooks";

// Kept on globalThis so every copy of this module shares it, including after a dev reload.
const store = globalThis as unknown as { businessContext?: AsyncLocalStorage<string> };
const context = (store.businessContext ??= new AsyncLocalStorage<string>());

/** Runs work for one business. Every database call inside only sees that business. */
export const runForBusiness = <T>(businessId: string, work: () => Promise<T>): Promise<T> =>
  // Awaited inside, because a Prisma query only starts when it is awaited.
  context.run(businessId, async () => await work());

/** The business this request is for. Throws rather than guessing, so data can never land in the wrong one. */
export function currentBusinessId(): string {
  const id = context.getStore();
  if (!id) throw new Error("No business selected for this request.");
  return id;
}
