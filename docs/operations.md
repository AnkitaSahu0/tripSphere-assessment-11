# Operations and release notes

## Local release checklist

- Use distinct random access and refresh secrets; provide them through a managed secret store in shared environments.
- Keep PostgreSQL and Redis on a private network. Do not publish their container ports in production.
- Set `NODE_ENV=production`, configure `WEB_ORIGIN`, enforce HTTPS at the reverse proxy, and enable secure cookies.
- Run schema migrations before the API rollout. The initial SQL file is for a new local database volume.
- Check `/health/live` and `/health/ready`; alert on elevated readiness failures, API 5xx responses, and repeated pricing timeouts.
- Configure PostgreSQL backup retention and run a restore drill before accepting real booking data.
- Replace the local payment, notification, geocoding, and provider adapters with separately reviewed implementations before production use.
- Keep request IDs and reservation state transitions in logs; exclude passwords, tokens, guest email, and payment credentials.

## Failure recovery

1. Capture the request ID, reservation reference, room type, dates and current state. Do not copy access tokens or passwords into an incident ticket.
2. Inspect `reservations`, `inventory_days`, `payments`, and matching `audit_events` in a read-only session first.
3. For a stale hold, confirm that no successful payment exists before reconciling the reservation and releasing inventory.
4. For a payment mismatch, reconcile the provider/sandbox event by its idempotency key and provider reference. Never repeat a non-idempotent charge blindly.
5. Make a transactional repair with an audit record and an approved operator identity; run a regression test for the reproduced case.
6. Record customer impact, root cause, data repair, and preventive action.

## Incident simulation template

| Field | Record |
| --- | --- |
| Incident / date | |
| User impact and time window | |
| Request IDs / reservation references | |
| Detection and timeline | |
| Root cause | |
| Inventory/payment reconciliation | |
| Fix and regression test | |
| Prevention and owner | |

## Deployment evidence still required

The repository supplies Dockerfiles, Compose health checks, CI configuration and local operations guidance. A real cloud host, DNS zone, TLS certificate, private managed database, external provider credentials, backup evidence and a production monitoring workspace must be supplied by the deployment owner.
