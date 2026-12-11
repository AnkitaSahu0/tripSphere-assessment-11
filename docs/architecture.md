# Architecture and data ownership

## Request flow

```mermaid
sequenceDiagram
  actor Guest
  participant Web as Next.js
  participant API as Express API
  participant Pricing as FastAPI
  participant DB as PostgreSQL
  Guest->>Web: Select room and dates
  Web->>API: POST /api/v1/reservations + JWT + idempotency key
  API->>DB: Begin SERIALIZABLE transaction
  API->>DB: Lock dated inventory rows, verify capacity
  API->>Pricing: Calculate Decimal quote (2.5s timeout)
  Pricing-->>API: Subtotal, tax, total
  API->>DB: Decrement inventory, insert held reservation, audit event
  DB-->>API: Ten-minute hold
  API-->>Web: Reservation and quote
  Web->>API: POST /reservations/{id}/pay (sandbox outcome)
  API->>DB: Lock reservation, record idempotent payment
  API->>DB: Confirm only on successful sandbox result
  API-->>Web: Confirmed booking reference
```

## Ownership

| Data | Owner | Notes |
| --- | --- | --- |
| Users, roles, refresh sessions | Express + PostgreSQL | Public signup is traveler-only. Refresh tokens are random opaque values stored as SHA-256 hashes and rotated. |
| Property catalog, room types, dated availability | Express + PostgreSQL | One source of truth for search and inventory. Seed property content is synthetic. |
| Holds and reservations | Express + PostgreSQL | Transactional state transitions; unique idempotency key. |
| Payment references and refunds | Express + PostgreSQL | Sandbox-only provider adapter; no card data is stored. |
| Search quote and ranking | FastAPI | Stateless calculations; does not own reservations or user data. |
| Search cache | Redis | Optional and disposable. Cache failure falls back to PostgreSQL. |
| Notifications and audit history | Express + PostgreSQL | Console notification adapter; do not log secrets or guest payment data. |

## State transitions

`held → confirmed` only after successful sandbox payment. `held → expired` after failed payment or expiry. `held → cancelled` when explicitly cancelled. `confirmed → cancelled` restores inventory and records a refund state for a paid sandbox payment. Closed states cannot be confirmed by client requests. The API never trusts a frontend payment flag: the server accepts only the named sandbox outcome in this local adapter.

## Consistency choices

Each night is represented by a row with a nonnegative inventory count. The reservation transaction locks all nights in ascending date order before decrementing. `SERIALIZABLE` isolation plus row locks and an idempotency constraint protect against overlapping concurrent requests, duplicate submits, and duplicate payment commands. Hold expiry uses `FOR UPDATE SKIP LOCKED`, so multiple API workers can safely sweep the same table. Retried payment commands with an existing idempotency key return the previously persisted payment.
