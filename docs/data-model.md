# TripSphere data model

The diagram reflects the PostgreSQL source of truth. Money uses `NUMERIC(12,2)`; stay nights are half-open date ranges (`check_in <= night < check_out`).

```mermaid
erDiagram
  USERS ||--o{ REFRESH_SESSIONS : has
  USERS ||--o{ RESERVATIONS : books
  PROPERTIES ||--o{ ROOM_TYPES : contains
  USERS o|--o{ PROPERTIES : manages
  ROOM_TYPES ||--o{ RATE_PLANS : offers
  ROOM_TYPES ||--o{ INVENTORY_DAYS : stocks
  ROOM_TYPES ||--o{ RESERVATIONS : reserved_for
  RATE_PLANS ||--o{ RESERVATIONS : prices
  PROPERTIES ||--o{ RESERVATIONS : receives
  RESERVATIONS ||--o{ PAYMENTS : paid_by
  PAYMENTS ||--o{ REFUNDS : refunds
  USERS ||--o{ NOTIFICATIONS : receives
  RESERVATIONS o|--o{ NOTIFICATIONS : about
  USERS o|--o{ AUDIT_EVENTS : acts

  USERS {
    uuid id PK
    text email UK
    text password_hash
    app_role role
  }
  PROPERTIES {
    uuid id PK
    text slug UK
    text city
    text country
    uuid manager_id FK
  }
  ROOM_TYPES {
    uuid id PK
    uuid property_id FK
    int inventory_count
    numeric base_rate
  }
  RATE_PLANS {
    uuid id PK
    uuid room_type_id FK
    numeric nightly_adjustment
    int free_cancellation_hours
    boolean active
  }
  INVENTORY_DAYS {
    uuid room_type_id PK,FK
    date stay_date PK
    int available_count
    numeric rate_override
  }
  RESERVATIONS {
    uuid id PK
    text reference UK
    uuid user_id FK
    uuid room_type_id FK
    uuid rate_plan_id FK
    date check_in
    date check_out
    booking_status status
    text idempotency_key UK
  }
  PAYMENTS {
    uuid id PK
    uuid reservation_id FK
    text provider_reference
    payment_status status
    text idempotency_key UK
  }
  REFUNDS {
    uuid id PK
    uuid payment_id FK
    numeric amount
    text idempotency_key UK
  }
```

## Integrity constraints

- One row per `(room_type_id, stay_date)` with a nonnegative `available_count`.
- `check_out > check_in`; confirmed or held stays decrement every night atomically.
- Unique request keys on reservations, payments and refunds make retry behavior explicit.
- Holds have an expiry timestamp; an idempotent sweeper returns inventory after timeout.
- Users can only create traveler accounts through the public route. Manager/support/admin roles are assigned privately by an administrator.
- Refund rows preserve the refund amount separately from the original payment amount and are linked to that payment.

## Migration discipline

`infra/postgres/init.sql` creates an empty local database, schema, and synthetic property catalog. It is mounted by Compose only when the PostgreSQL volume is first initialized. Subsequent changes belong in ordered files under `infra/postgres/migrations/`; record their application in the deployment notes and test them against a disposable database before rollout. Do not edit an already-applied migration to change a shared environment.
