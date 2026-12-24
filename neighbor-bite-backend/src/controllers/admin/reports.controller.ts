import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import type { ReportPriority, SuspensionReason } from "../../models";
import { REMOVE_REASONS, type RemoveReason } from "../../services/admin/foods/admin_foods.service";
import {
  actOnReport,
  getAdminReport,
  listAdminReports,
  REPORT_ACTIONS,
  REPORT_TABS,
  updateAdminReport,
  type ActionInput,
  type ReportAction,
  type ReportPatch,
  type ReportTab,
} from "../../services/admin/reports/admin_reports.service";
import { SUSPENSION_DAYS, SUSPENSION_REASONS } from "../../services/admin/users/suspension.service";

const PRIORITIES: ReportPriority[] = ["URGENT", "HIGH", "NORMAL"];
const NOTE_MAX = 1000;

function id(value: unknown, field = "id") {
  const text = String(value ?? "");
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 2147483647) throw new AppError(400, `${field} must be a positive whole number`);
  return Number(text);
}

function text(value: unknown, field: string, max: number) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new AppError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new AppError(400, `${field} must be at most ${max} characters`);
  return trimmed || null;
}

// GET /api/admin/reports?tab=open|in_review|resolved & priority & post & page & limit
export const listReportsForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const { tab = "open", priority, post, page = "1", limit = "20" } = req.query as Record<string, unknown>;
  if (!(REPORT_TABS as readonly unknown[]).includes(tab)) throw new AppError(400, `tab must be one of: ${REPORT_TABS.join(", ")}`);
  if (priority !== undefined && !(PRIORITIES as unknown[]).includes(priority)) throw new AppError(400, `priority must be one of: ${PRIORITIES.join(", ")}`);
  const pageNumber = Number(page);
  const limitNumber = Number(limit);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 100000) throw new AppError(400, "page must be 1 or more");
  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 100) throw new AppError(400, "limit must be 1 to 100");
  const data = await listAdminReports({
    tab: tab as ReportTab,
    priority: (priority as ReportPriority | undefined) ?? null,
    food_post_id: post === undefined || post === "" ? null : id(post, "post"),
    page: pageNumber,
    limit: limitNumber,
  });
  return res.status(200).json({ data });
};

// GET /api/admin/reports/:id
export const getReportForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await getAdminReport(id(req.params.id)) });
};

// PATCH /api/admin/reports/:id { status?: OPEN|UNDER_REVIEW, assign?: "me"|null, note? }
export const updateReportForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const patch: ReportPatch = {};
  if (body.status !== undefined) {
    if (body.status !== "OPEN" && body.status !== "UNDER_REVIEW") throw new AppError(400, "status must be OPEN or UNDER_REVIEW (close a report with an action)");
    patch.status = body.status;
  }
  if (body.assign !== undefined) {
    if (body.assign !== "me" && body.assign !== null) throw new AppError(400, 'assign must be "me" or null');
    patch.assign = body.assign;
  }
  patch.note = text(body.note, "note", NOTE_MAX);
  if (patch.status === undefined && patch.assign === undefined && !patch.note) throw new AppError(400, "Nothing to change");
  const data = await updateAdminReport(req.user!.id, id(req.params.id), patch, req.ip ?? null);
  return res.status(200).json({ message: "Report updated", data });
};

// POST /api/admin/reports/:id/actions { type, note?, message?, remove_reason?, alert_collected?, suspend_reason?, suspend_days? }
export const actOnReportForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (!(REPORT_ACTIONS as readonly unknown[]).includes(body.type)) throw new AppError(400, `type must be one of: ${REPORT_ACTIONS.join(", ")}`);
  const input: ActionInput = { type: body.type as ReportAction, note: text(body.note, "note", NOTE_MAX) };

  if (input.type === "WARN") {
    const message = text(body.message, "message", NOTE_MAX);
    if (!message || message.length < 10) throw new AppError(400, "message is required (at least 10 characters)");
    input.message = message;
  }
  if (input.type === "REMOVE_LISTING") {
    if (!(REMOVE_REASONS as readonly unknown[]).includes(body.remove_reason)) throw new AppError(400, `remove_reason must be one of: ${REMOVE_REASONS.join(", ")}`);
    if (body.alert_collected !== undefined && typeof body.alert_collected !== "boolean") throw new AppError(400, "alert_collected must be true or false");
    input.remove_reason = body.remove_reason as RemoveReason;
    input.alert_collected = body.alert_collected === true;
  }
  if (input.type === "SUSPEND") {
    if (!(SUSPENSION_REASONS as readonly unknown[]).includes(body.suspend_reason)) throw new AppError(400, `suspend_reason must be one of: ${SUSPENSION_REASONS.join(", ")}`);
    if (body.suspend_days !== null && !(SUSPENSION_DAYS as readonly unknown[]).includes(body.suspend_days)) throw new AppError(400, `suspend_days must be ${SUSPENSION_DAYS.join(", ")} or null (permanent)`);
    input.suspend_reason = body.suspend_reason as SuspensionReason;
    input.suspend_days = body.suspend_days as 7 | 30 | null;
  }
  const data = await actOnReport(req.user!.id, id(req.params.id), input, req.ip ?? null);
  return res.status(200).json({ message: "Report closed", data });
};
