import { STORAGE_PREFIX } from '../../brand';
import { adminSupabaseConfigured, getAdminSupabase, isAdminDevSandboxActive } from '../supabaseAdmin';

export interface AdminAuditEntry {
  id: number;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

const SANDBOX_AUDIT_KEY = `${STORAGE_PREFIX}:admin-sandbox-audit:v1`;

function readSandboxAudit(): AdminAuditEntry[] {
  try {
    const raw = localStorage.getItem(SANDBOX_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdminAuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordSandboxAudit(
  action: string,
  targetType: string,
  targetId: string,
  meta: Record<string, unknown> = {},
  summaryText?: string,
): void {
  if (!isAdminDevSandboxActive()) return;
  try {
    const list = readSandboxAudit();
    const nextId = (list[0]?.id ?? 0) + 1;
    const entry: AdminAuditEntry = {
      id: nextId,
      actorId: 'dev-sandbox',
      action,
      targetType,
      targetId,
      summary: summaryText ?? `${action} (${targetType} ${targetId})`,
      meta,
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem(SANDBOX_AUDIT_KEY, JSON.stringify([entry, ...list].slice(0, 250)));
  } catch {
    // Ignore storage quota errors in dev sandbox.
  }
}

export async function listAdminAuditLog(limit = 100, targetTypeFilter?: string): Promise<AdminAuditEntry[]> {
  if (isAdminDevSandboxActive()) {
    const all = readSandboxAudit();
    return targetTypeFilter ? all.filter((e) => e.targetType === targetTypeFilter).slice(0, limit) : all.slice(0, limit);
  }
  if (!adminSupabaseConfigured) return [];
  const sb = getAdminSupabase();
  let query = sb
    .from('admin_audit_log')
    .select('id, actor_id, action, entity_type, entity_id, summary, meta, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (targetTypeFilter) {
    query = query.eq('entity_type', targetTypeFilter);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: Number(row.id),
    actorId: (row.actor_id as string | null) ?? null,
    action: String(row.action),
    targetType: String(row.entity_type),
    targetId: String(row.entity_id ?? ''),
    summary: typeof row.summary === 'string' ? row.summary : JSON.stringify(row.summary ?? ''),
    meta: (row.meta as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  }));
}
