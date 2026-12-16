import { PoolClient } from "pg";

export async function audit(
  client: PoolClient,
  input: {
    tenantId: string;
    actorId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }
) {
  await client.query(`
    INSERT INTO audit_events (
      tenant_id, actor_id, action,
      resource_type, resource_id, metadata
    )
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [
    input.tenantId,
    input.actorId,
    input.action,
    input.resourceType,
    input.resourceId,
    JSON.stringify(input.metadata ?? {})
  ]);
}