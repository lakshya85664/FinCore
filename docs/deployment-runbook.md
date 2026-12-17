
# FinCore Deployment and Recovery Runbook

## 1. Deployment Environment

FinCore runs using Docker Desktop and Docker Compose.

The demonstration uses ngrok HTTPS with Google OAuth access protection.

Public URL:

https://quartered-justifier-alone.ngrok-free.dev

Local gateway:

http://localhost:8082

This is a temporary local-hosted demonstration, not permanent cloud VM hosting.

## 2. Start Services

From the project root:

```cmd
docker compose -f docker-compose.yml -f docker-compose.app.yml -f docker-compose.gateway.yml -f docker-compose.isolated.yml up -d
```

For the HTTPS demonstration, include the configured docker-compose.demo.yml override.

Do not expose the development environment without access protection.

## 3. Health Verification

```cmd
docker ps
curl -f http://localhost:8082/gateway/health
curl -f http://localhost:8082/gateway/ready
```

Expected results:

- Gateway healthy
- API ready
- Database connected
- Application containers healthy
- Background workers running

## 4. HTTPS Demonstration

Start ngrok using the locally configured OAuth traffic policy.

```cmd
ngrok http 8082 --url=https://quartered-justifier-alone.ngrok-free.dev --traffic-policy-file "%TEMP%\fincore-ngrok-policy.yml"
```

Keep APP_ORIGIN aligned with the HTTPS domain.

Do not commit the private OAuth policy or authentication credentials.

Stop the tunnel when the demonstration is finished.

## 5. Resource Monitoring

```cmd
docker stats --no-stream
```

Verified deployment:

| Service | Memory |
|---|---:|
| PostgreSQL | 83 MiB |
| Analytics | 64.74 MiB |
| API | 53.27 MiB |
| Web | 50.76 MiB |
| Notification Worker | 40.41 MiB |
| Payment Worker | 33.70 MiB |
| Reconciliation Worker | 22.20 MiB |
| Gateway | 12.94 MiB |
| Redis | 10.33 MiB |

All nine FinCore services were running.

Six services had healthy status. Three workers were running without dedicated health probes.

## 6. Database Backup

```cmd
if not exist backups mkdir backups
docker exec fincore-postgres pg_dump -U fincore -d fincore -Fc -f /tmp/fincore_backup.dump
docker cp fincore-postgres:/tmp/fincore_backup.dump backups\fincore_backup.dump
```

Never commit database dumps to Git.

## 7. Restore Validation

Create a separate temporary database:

```cmd
docker exec fincore-postgres createdb -U fincore fincore_restore_validation
```

Restore:

```cmd
docker exec fincore-postgres pg_restore -U fincore -d fincore_restore_validation --exit-on-error --no-owner --no-privileges /tmp/fincore_backup.dump
```

Verify exit code and database records.

After verification, remove only the temporary validation database.

```cmd
docker exec fincore-postgres dropdb -U fincore fincore_restore_validation
```

## 8. Verified Recovery Results

Date: 17 December 2026.

- Backup size: 796215 bytes
- Restore exit code: 0
- Users: 178
- Wallets: 141
- Transactions: 619
- Ledger entries: 1238
- Knowledge documents: 8
- Unbalanced transactions: 0

## 9. Incident Handling

When an incident occurs:

1. Identify the affected service.
2. Preserve request IDs and relevant logs.
3. Prevent unsafe financial mutations.
4. Verify durable outbox and database state.
5. Restore the failed dependency.
6. Resume authorized workflows.
7. Verify financial invariants.
8. Record recovery evidence.

## 10. Rollback

Use a previously validated application image or Git commit.

Review database migration compatibility before rolling back.

Never execute docker compose down -v against persistent project data.

Do not modify WorkSphere containers or volumes.

## 11. Suggested Monitoring Thresholds

| Metric | Suggested Alert |
|---|---|
| Ledger imbalance | Greater than zero |
| AI p95 latency | Greater than 2000 ms |
| Sustained error rate | Greater than 5 percent |
| Stale settlement event | Greater than 5 minutes |

These thresholds are operational recommendations, not configured continuous alerts.

## 12. Remaining Production Requirements

- Permanent cloud infrastructure
- Encrypted offsite backups
- Automated backup scheduling
- Continuous monitoring and alerts
- Managed secrets
- Staging deployment
- Tested production rollback
- Live provider integration
