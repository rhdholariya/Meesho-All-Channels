# Seller Hub: All Channels

Orders, payments, returns, claims, products and expenses for several seller businesses on
**Meesho and Flipkart**, each kept completely separate.

Started as a copy of the All Accounts app, which stays unchanged in its own folder with its
own database.

## How businesses work

- **Switching:** the account name at the top of the sidebar. Every page shows only the chosen business. Each browser tab remembers its own choice.
- **Adding:** "Add business" in that menu, or in the business list on an upload screen. A business belongs to one channel, so the same name can exist on both.
- **Uploading:** choose the business in "Upload to business". Everything that differs between channels lives in `src/lib/channels.ts`.

## Channels

| | Meesho | Flipkart |
|---|---|---|
| Order and payment reports | yes | yes |
| Returns report | in the payment report | yes, its own report |
| Claim tickets | yes | not yet |
| Shipping labels and the label sorter | yes | not yet |
| Browser sync of the seller panel | yes | not yet |
| One line of an order is called | Sub Order ID (`357397100892863040_1`) | Order item ID (`339332541883174100`) |
| The seller's own number | Supplier ID, digits | Seller ID, hexadecimal (`79d12fe82de943fb`) |

### Meesho files

A report whose supplier ID (the number in its file name) belongs to another business is
refused. If a business has no supplier ID yet, its first report sets it.

### Flipkart files

Download these from **Seller Hub > Reports > Request New Report**. Flipkart names every file
with a UUID, so each one is recognised by its sheets and column headings, never by its name
(`src/lib/flipkart.ts`).

| Report | Where | Fills |
|---|---|---|
| **Orders** | Fulfilment Reports | Product, SKU, order and dispatch dates, order status, courier and tracking ID |
| **Settled Transactions** | Payment Reports | Money received, its NEFT ID and payment date |
| **Total Outstanding Payment Transaction Details** | Payment Reports | Money still owed and its due date |
| **Returns** | Fulfilment Reports | Reverse shipments: type, stage, reason, courier, dates |
| **Profit and Loss** | Payment Reports | Everything per order, including **what Flipkart still owes** |
| **Next Payment Transaction Details** | Payments page, not Report Centre | The real figure for each **upcoming** payout, per order |

Both payment reports share one layout but put their columns in different places, so every
column is found by its heading. Their data starts on row 4, under a group heading, the real
headings and a row of sub-headings.

Flipkart splits what Meesho puts in one file: the orders report has no money, and the payment
reports have no product name. A payment report that names an order the app has not seen
creates it with the SKU in place of the product name; uploading the orders report afterwards
fills the real title in. The returns report only updates orders that are already imported, so
upload the orders or settlement report first.

**Which business a Flipkart file belongs to** cannot be read from the file: Flipkart puts no
seller ID in it. Instead, a business that already has products must recognise at least one SKU
in the file, or the upload is refused. A business with no products yet takes its first report
either way.

### What to upload, and when

**Every day, two reports.** That is the whole routine:

1. **Reports > Fulfilment > Orders** — last 7 days
2. **Reports > Fulfilment > Returns** — last 7 days

Request each one, wait for **Generated**, download, upload.

**Flipkart's own daily scheduling does not work.** Two schedules were set up on 28 Dec 2026
(Report Centre > Scheduled, Orders and Returns, every 1 day from 29 Dec). Three days later
both still read "Next Generated Date: 29 Dec 2026", a date already past, and not one report
had been produced. The schedules exist and were accepted; Flipkart simply never ran them.
Do not rely on reports being ready and waiting — request them.

Always orders first: a return and a payment both attach to an order that must already exist.
Those two keep the order list, statuses and returns current. Neither carries any money.

**Then, less often, for the money:**

| When | Report | Where | Range |
|---|---|---|---|
| **Weekly** | Profit and Loss | Reports > Payment > Profit and Loss Report | ends ~4 days ago; that is as recent as it goes |
| **Monthly, on the 1st** | Settled Transactions | Reports > Payment > Settled Transactions | **31 days maximum** |
| Optional, before a payout lands | Next Payment Transaction Details | Payments > click an Upcoming Payment card > Request Download | that payout only |

Request a report, wait for its row in the Report Centre to say **Generated**, then Download
and upload the file on the Import page. A report is always safe to upload twice: rows already
saved are updated, never duplicated. Generation usually takes under two minutes; one that sits
"In Progress" for much longer has failed silently, so request it again.

### Things that will catch you out

**Each payout card is two downloads, not one.** An Upcoming Payment card splits into prepaid
and postpaid, and the page opens on postpaid. Download both or you import half the payout.

**Settled Transactions refuses more than 31 days** — "Selected range should be less than 31
days!". A full month works from the monthly picker; two months means two requests.

**Only two reports know what became of an order:** Orders and Profit and Loss. The settlement
reports list money, not outcomes, so the app ignores their order status and keeps what it
already knows. Upload them in any order without fear of a delivered order turning back into
an in-transit one.

**Only the Profit and Loss report says what Flipkart still owes you, per order.** Its "Amount
Pending" column is the one place that figure exists. Settled Transactions lists only money
already gone out, and "Total Outstanding Amount" on the Payments page is a single number with
nothing behind it. Without the P&L, a shipped-but-unpaid order carries its cost against profit
with no revenue, and recent weeks read far worse than they are.

**The real figure for an upcoming payout** is on the Payments page, not in the Report Centre.
Clicking an Upcoming Payment card opens its order-by-order breakdown, and **Request Download**
there produces a "Next Payment Transaction Details" report, which then appears in the Report
Centre like any other. It is laid out exactly like the Outstanding report, so the app reads it
with no extra work.

**The P&L stops a few days short of today**, because Flipkart waits out the 15-day return
window before it will state a profit. Orders newer than that have no money against them, so
the profit estimate values them at the SKU's **Bank Settlement Amount** under Products until
the real figure arrives. Set that field on every product, or recent orders count as pure cost.
Expected Settlement and Pending never use it; they show only what Flipkart has reported.

**Non-order money is not imported at all.** Ads wallet top-ups, fines, storage and recall sit
on their own sheets in the payout files, outside the Orders sheet. They affect what reaches
your bank but never appear here, which is one reason the app's pending total and Flipkart's
"Total Outstanding" differ by a little.

### Automatic sync from the Flipkart API

Built, deployed, and **never once proven against the live API** — see the warning below.

`src/services/flipkart/flipkart-api.service.ts` talks to Flipkart;
`flipkart-sync.service.ts` asks for the four reports and hands each to the importer that
already reads it, so nothing new parses anything. A cron in `vercel.json` runs it at
**02:30 UTC, 8am India time**, and Settings > Flipkart Seller API has a tab to paste the
key, test it and sync on demand.

| Step | Call |
|---|---|
| Token | `GET /oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`, key and secret as HTTP Basic |
| Ask | `POST /reports/:type` with `{ correlation_id, parameters: { from_date, to_date } }` → `report_id` |
| Wait | `GET /reports/:reportId/detail` → `status` of TRIGGERED, PROCESSING, COMPLETED, EXPIRED or FAILED |
| Fetch | `GET` the `location` from a COMPLETED detail; it carries its own `x_secret_key` |

Types: `orders_report`, `returns_report`, `profit_loss_report`, `settled_transaction_ledger`.
The profit and loss report takes under 31 days per request and will not cover the last few
days, so the sync asks for day −30 to day −4.

**It cannot work until Flipkart approves the key.** Credentials are made at Manage Profile >
Developer Access > Self Access, and submitting that form returns "Sent for Approval":
Flipkart telephones or emails the registered contact, "within 7 working days", and the access
shows **Pending** until then. A key was created on 28 Dec 2026 as "Seller Hub All Channels"
and stored against the Flipkart business; only the secret is missing.

What *was* checked for real, by probing the token endpoint from a server: it is reachable and
answers 401 with JSON, and it distinguishes the two failures. An unknown key gives
`No client with requested id`; this account's key gives `Bad credentials`, which means
Flipkart's OAuth server already knows the client and only the secret is outstanding. The
error handling tells those apart, because one means a typo and the other means waiting.
Everything past the token — asking for a report, polling it, downloading it — has never run.

`CRON_SECRET` must be set or the scheduled route refuses, so the path cannot be used by
anyone else to hammer Flipkart. It is set on all three Vercel environments.

## First setup

1. Create a **new, empty** PostgreSQL database (for example a new Neon project). Never use the All Accounts database.
2. Put its two addresses in `.env` as `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (see `.env.example`).
3. Run:

```powershell
npm install
npm run db:migrate            # creates the tables
npm run db:import-accounts    # copies every business and all its data from All Accounts
npm run dev                   # http://localhost:3001
```

`db:import-accounts` only reads the All Accounts database. It checks every copied row, undoes
everything if one differs, and refuses to run when this database already has businesses. It is
a one-time copy: later uploads in one app do not appear in the other.

To start empty instead, run `npm run db:setup`, which creates the tables and the two Meesho
businesses. Add the Flipkart business with "Add business".

On Vercel, create a separate project and set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`,
`APP_PASSWORD` and `AUTH_SECRET`.

## Database

| Table | Holds |
|---|---|
| `Business` | One seller account: name, channel, seller ID, GSTIN, default charges, Meesho connection |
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

**Only valid data:** uploads and forms are checked in `src/lib/validation.ts`, `src/lib/flipkart.ts`
and `src/lib/schemas.ts`. The database has its own rules on top (`prisma/migrations/1_valid_data_only`,
widened for Flipkart seller IDs in `2_flipkart_channel`), so junk is refused whichever way it
arrives. After adding a migration, run `npm run db:migrate`.

## Adding a channel

1. Add it to `PLATFORMS` and `CHANNELS` in `src/lib/channels.ts`, with what it calls things and what the app can read.
2. Write its reader next to `src/lib/flipkart.ts` and its import service next to `src/services/flipkart-import.service.ts`. The import service turns rows into `ParsedRow`s and hands them to `writeImportChunk`, which does all the saving.
3. Send its uploads there from `src/app/api/import/preview` and `.../execute`.
4. Allow its seller ID shape in `sellerIdPattern` and in a migration beside `2_flipkart_channel`.

## Tests

```powershell
npm test
```

The logic tests run anywhere. `duplicate-import` and `separation` write to the database in
`TEST_DATABASE_URL`, which must be a separate one with the tables created; without it those
two fail and the rest still run.
