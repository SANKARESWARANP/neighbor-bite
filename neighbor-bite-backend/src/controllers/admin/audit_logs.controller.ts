import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import {
  AUDIT_ACTORS,
  AUDIT_AREAS,
  exportAuditCsv,
  listAuditLogs,
  type AuditQuery,
} from "../../services/admin/audit/audit_logs.service";

function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T | null {
  if (value === undefined || value === "") return null;
  if (!(allowed as readonly unknown[]).includes(value)) {
    throw new AppError(400, `${field} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

function whole(value: unknown, field: string, max: number) {
  if (value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw new AppError(400, `${field} must be a whole number from 1 to ${max}`);
  }
  return number;
}

// ?q & area & actor=admins|users|system & days
function auditQuery(req: AuthenticatedRequest): AuditQuery {
  const { q, area, actor, days } = req.query;
  if (q !== undefined && (typeof q !== "string" || q.length > 100)) {
    throw new AppError(400, "q must be text of at most 100 characters");
  }
  return {
    q: q?.trim() || null,
    area: oneOf(area, "area", AUDIT_AREAS),
    actor: oneOf(actor, "actor", AUDIT_ACTORS),
    days: whole(days, "days", 3650),
  };
}

// GET /api/admin/audit-logs (& before & limit)
export const getAuditLogs = async (req: AuthenticatedRequest, res: Response) => {
  const limit = whole(req.query.limit, "limit", 100) ?? 50;
  const before = whole(req.query.before, "before", 2147483647) ?? undefined;
  return res.status(200).json({ data: await listAuditLogs(auditQuery(req), limit, before) });
};

// GET /api/admin/audit-logs/export (CSV; audit-logged)
export const exportAuditLogs = async (req: AuthenticatedRequest, res: Response) => {
  const csv = await exportAuditCsv(req.user!.id, auditQuery(req), req.ip ?? null);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="neighborbite-audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  // The byte-order mark makes Excel read the file as UTF-8.
  return res.status(200).send("\uFEFF" + csv);
};
