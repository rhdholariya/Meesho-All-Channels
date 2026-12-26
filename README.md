# Seller Hub: All Accounts

Orders, payments, returns, claims, products and expenses for several seller businesses, each kept completely separate.
Started as a copy of the Ruhi Enterprise app, which stays unchanged in its own folder with its own database.

## How businesses work

- **Switching:** the account name at the top of the sidebar. Every page shows only the chosen business. Each browser tab remembers its own choice.
- **Adding:** "Add business" in that menu, or in the business list on an upload screen.
- **Uploading:** choose the business in "Upload to business". A Meesho report whose supplier ID (the number in its file name) belongs to another business is refused. If a business has no supplier ID yet, its first report sets it.
- **Flipkart:** a Flipkart business can have products, expenses and settings, but Flipkart reports and labels cannot be read yet.

- **Label Sorter:** a tool for all businesses. It puts a Meesho label PDF into packing order (rules in `src/lib/label-sort.ts`) in the browser. Each label is then saved with its order, in the business whose GSTIN is on the label (`src/lib/label-owner.ts`). A label whose order is not imported yet waits, and shows on the order once its report is uploaded. The uploaded PDF itself is not kept. It also makes a PDF for a 75 x 125 mm roll: Meesho's label cut before its tax invoice, enlarged and turned sideways (`src/lib/label-fit.ts`).

## First setup

1. Create a **new, empty** PostgreSQL database (for example a new Neon project). Never use the old Ruhi Enterprise database.
2. Put its two addresses in `.env` as `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (see `.env.example`).
3. Run:

```powershell
npm install
npm run db:setup         # creates the tables, Ruhi Enterprise and Aruhi Traders
npm run db:import-ruhi   # optional: copies all existing Ruhi Enterprise data
npm run dev              # http://localhost:3001
```

`db:import-ruhi` only reads the old database. It checks every copied row, undoes everything if one differs, and refuses to run when Ruhi Enterprise already has data here. It is a one-time copy: later uploads in one app do not appear in the other.

On Vercel, create a separate project and set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `APP_PASSWORD` and `AUTH_SECRET`.

## Database

| Table | Holds |
|---|---|
| `Business` | One seller account: name, platform, supplier ID, GSTIN, default charges, Meesho connection |
| `ProductCategory`, `Product` | Catalogue and costs |
| `Order`, `OrderTimeline`, `OrderLabel` | Orders, their history and shipping labels |
| `OrderSettlement`, `MeeshoPayout`, `PaymentTransaction` | Money due and received |
| `ReturnRecord`, `ClaimRecord`, `ClaimTicketUpdate` | Returns, RTO and claims |
| `Supplier`, `Expense`, `ExpenseItem`, `ExpensePayment`, `ExpenseFile` | Money spent |
| `ImportBatch`, `ImportRow`, `MeeshoSyncLog` | Upload and sync history |

Three things keep businesses apart:

1. Every table except `Business` and `User` has a `businessId`. Order numbers, SKUs and names are unique per business.
2. Links between tables use `(businessId, id)`, so the database refuses to connect records of two businesses.
3. `src/lib/prisma.ts` adds the business to every query, and throws when a request has none. API routes get it through `withBusiness`; pages call `apiFetch`, which sends the selected business.

New API routes must use `withBusiness`, and new tables need a `businessId`.

**Only valid data:** uploads and forms are checked in `src/lib/validation.ts` and `src/lib/schemas.ts`. The database has its own rules on top (`prisma/migrations/1_valid_data_only`), so junk is refused whichever way it arrives. After adding a migration, run `npm run db:migrate`.

## Tests

```powershell
npm test
```

They write to the database in `TEST_DATABASE_URL`, which must be a separate one with the tables created.
