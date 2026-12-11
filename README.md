# TripSphere

TripSphere is a responsive travel discovery and reservation platform built for the Project 11 assessment. It combines a Next.js App Router frontend, a modular Express REST API, a small FastAPI pricing and ranking service, PostgreSQL inventory and booking records, and Redis-backed short-lived search caching.

The project ships without seeded user accounts or shared passwords. Travelers create their own account from **Join free**. An administrator can optionally configure a private first admin account with environment variables before startup. Property inventory shown in the interface is synthetic assessment data; payments run only through the local sandbox flow.

## Run locally

Prerequisites: Node.js 22+, npm 10+, Docker Desktop with Compose, and Python 3.12+ only when running the pricing service outside Docker.

1. Copy `.env.example` to `.env` and set both JWT secrets to independent random values of at least 32 characters. Leave the optional admin values empty unless you want to create your own first admin account. Change the PostgreSQL password for a shared machine.
2. Install JavaScript dependencies with `npm install`.
3. Start the database, cache, pricing service, and API: `docker compose up -d postgres redis pricing api`.
4. Start the frontend: `npm run dev:web`.
5. Visit [http://localhost:3000](http://localhost:3000). API health and readiness are available at `/health/live` and `/health/ready`; Swagger UI is at [http://localhost:4000/docs](http://localhost:4000/docs).

To run the full stack in containers, run `docker compose up --build`. When changing the initial SQL schema for an existing local database, apply the change as a migration; the initialization SQL runs only for a new PostgreSQL data volume.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis cache and queue connection |
| `JWT_ACCESS_SECRET` | Signs short-lived API access tokens (minimum 32 chars) |
| `JWT_REFRESH_SECRET` | Reserved for future signed refresh-token evolution; refresh sessions are opaque, hashed and revocable |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | Optional first admin, both required together; password must be 14+ characters |
| `PAYMENT_MODE` / `PAYMENT_WEBHOOK_SECRET` | Sandbox payment adapter and local callback signature |
| `FASTAPI_URL` | Internal pricing and ranking service URL |
| `MAIL_MODE` | `console` writes notifications to the local notification table; no email provider is contacted |

Never put actual credentials in source control. `.env.example` contains placeholders only.

## Product surfaces

- Homepage with destination search and curated stays
- Search, filters, price sorting, and result cards
- Property pages with room choices, date selection, and availability-aware booking entry
- Checkout with traveler details, temporary inventory hold, sandbox payment, and confirmation
- Registration, sign-in, traveler reservations, itinerary, and cancellation/refund state
- Property manager overview, inventory, and reservation areas with server-side role checks
- Support and destination collections

## Service boundaries

```mermaid
flowchart LR
  Traveler[Traveler / host] --> Web[Next.js App Router]
  Web -->|/api/v1, JWT| API[Express booking API]
  API -->|authoritative records| PG[(PostgreSQL)]
  API -->|short-lived search cache| Redis[(Redis)]
  API -->|quote and ranking| Price[FastAPI pricing service]
  API -->|sandbox adapter| Payment[Local payment sandbox]
  API -->|console adapter| Mail[Notification outbox]
```

PostgreSQL owns users, properties, room types, rate plans, dated inventory, reservations, payment references, refunds, notifications, and audit events. FastAPI owns no booking records; it calculates deterministic quotes, cancellation fees, destination summaries, and candidate ranking. Redis is non-authoritative and may be flushed without losing booking state. The local payment adapter records sandbox outcomes and accepts HMAC-signed callbacks; it cannot charge real cards. The mail adapter records notifications without sending messages. Property coordinates are synthetic and map links open OpenStreetMap; no third-party geocoder is called by default.

## Booking consistency

Reservations begin as a ten-minute hold. The API validates request data and dates, acquires PostgreSQL row locks for every night in the requested stay, decrements inventory within a `SERIALIZABLE` transaction, and records a unique idempotency key. A successful sandbox payment is required before the reservation becomes confirmed. A failed payment releases every held night and closes the reservation. A periodic expiry sweep returns inventory from abandoned holds. Cancellation changes state and restores inventory in one transaction, and records a sandbox refund when a paid payment exists. The availability ledger has a `(room_type_id, stay_date)` primary key and a nonnegative count constraint. This prevents two successful holds from consuming the same remaining room.

## API and roles

The API is versioned under `/api/v1`. Success responses use `{ data, requestId }`; errors use `{ error: { code, message }, requestId }`. List responses are paginated. The API validates requests with Zod, returns safe errors, attaches a correlation ID, sets security headers, rate-limits authentication routes, and scopes reservation and manager access to the current account. Roles are `traveler`, `manager`, `support`, and `admin`; traveler registration can only create `traveler` accounts. Managers are assigned by an administrator through the database/admin workflow rather than becoming managers through public signup. To grant manager access, first have the person register their own account, then review and run [the manager assignment SQL](docs/assign-manager.sql) with their email and the approved property slug.

API endpoints and schemas are documented in [the OpenAPI file](docs/openapi.yaml) and [the Postman collection](docs/TripSphere.postman_collection.json).

## Tests and CI

- FastAPI pricing, cancellation, destination ranking, analytics, and request-validation cases: `cd services/pricing && python -m pytest`
- Express API and reservation transaction cases: `npm --workspace apps/api test`
- Frontend component and journey cases: `npm --workspace apps/web test`
- Full suite: `npm test`
- Type-check/build: `npm run build`
- Browser end-to-end: `npx playwright test` (configuration and critical journey are included; install the matching Playwright browser on the runner)
- PostgreSQL consistency suite against a disposable, schema-initialized database: `npm run test:integration`

GitHub Actions runs service tests, API/web builds, and an isolated Compose smoke check. See `.github/workflows/ci.yml`.

## Deployment and operations

The Compose stack defines persistent PostgreSQL and Redis volumes, health checks, separate services, and health-gated startup. A production operator must provide secrets through the hosting secret store, private networking for PostgreSQL and Redis, a TLS reverse proxy, backups and a verified restore procedure, monitoring, and a domain. `docs/operations.md` covers the release and incident checklist. This repository includes deployment-ready container and CI scaffolding; a public cloud URL, DNS, HTTPS certificate, managed backups, and live CI evidence require credentials and infrastructure that are not part of the supplied workspace.

## Assessment coverage and known boundaries

The code covers the required frontend, REST booking flow, relational schema, security roles, explicit currency pricing, search ranking, inventory hold consistency, sandbox integration boundary, Docker stack, CI, API documentation, and operational notes. Payment, email, maps, and hotel provider integrations are deliberately identified adapters: payment is a local sandbox, email is an outbox, coordinates are local seed data with OpenStreetMap links, and inventory is owned by this system. Production provider credentials and signed provider webhooks must be connected and reviewed before presenting them as live integrations. The remaining cloud deployment evidence, repository history, and cohort live technical review can only be created in their respective external environments.
