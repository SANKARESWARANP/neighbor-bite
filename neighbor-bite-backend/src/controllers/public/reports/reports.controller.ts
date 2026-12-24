import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  ALL_REASONS,
  createReport,
  DETAILS_MAX,
  DETAILS_MIN,
  listHiddenProviders,
  listMyReports,
  reportContext,
  unhideProvider,
  type ReportReason,
  type ReportRef,
} from "../../../services/public/reports/reports.service";

function optionalId(value: unknown, field: string) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value);
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 2147483647) {
    throw new AppError(400, `${field} must be a positive whole number`);
  }
  return Number(text);
}

function refOf(source: Record<string, unknown>, names: { food: string; reservation: string; review: string }): ReportRef {
  const ref = {
    food_post_id: optionalId(source[names.food], names.food),
    reservation_id: optionalId(source[names.reservation], names.reservation),
    review_id: optionalId(source[names.review], names.review),
  };
  if (!ref.food_post_id && !ref.reservation_id && !ref.review_id) {
    throw new AppError(400, `Send ${names.food}, ${names.reservation} or ${names.review}`);
  }
  return ref;
}

/** Multipart fields arrive as text. */
function flag(value: unknown, field: string) {
  if (value === undefined || value === "" || value === "false" || value === false) return false;
  if (value === "true" || value === true) return true;
  throw new AppError(400, `${field} must be true or false`);
}

// GET /api/reports/context?food=&reservation=&review=
export const getReportContext = async (req: AuthenticatedRequest, res: Response) => {
  const ref = refOf(req.query as Record<string, unknown>, { food: "food", reservation: "reservation", review: "review" });
  return res.status(200).json({ data: await reportContext(req.user!.id, ref) });
};

// POST /api/reports (multipart) food_post_id | reservation_id | review_id, reason, illness, details, hide_provider, images[]
export const postReport = async (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const ref = refOf(body, { food: "food_post_id", reservation: "reservation_id", review: "review_id" });
  if (!(ALL_REASONS as readonly unknown[]).includes(body.reason)) {
    throw new AppError(400, `reason must be one of: ${ALL_REASONS.join(", ")}`);
  }
  const details = typeof body.details === "string" ? body.details.trim() : "";
  if (details.length < DETAILS_MIN) throw new AppError(400, `Describe what happened (at least ${DETAILS_MIN} characters)`);
  if (details.length > DETAILS_MAX) throw new AppError(400, `details must be at most ${DETAILS_MAX} characters`);

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const data = await createReport(
    req.user!.id,
    {
      ...ref,
      reason: body.reason as ReportReason,
      illness: flag(body.illness, "illness"),
      details,
      hide_provider: flag(body.hide_provider, "hide_provider"),
    },
    files,
    req.ip ?? null,
  );
  return res.status(201).json({ message: "Report submitted", data });
};

// GET /api/reports/mine
export const getMyReports = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: { items: await listMyReports(req.user!.id) } });
};

// GET /api/me/hidden-providers
export const getHiddenProviders = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: { items: await listHiddenProviders(req.user!.id) } });
};

// DELETE /api/me/hidden-providers/:id
export const deleteHiddenProvider = async (req: AuthenticatedRequest, res: Response) => {
  const id = optionalId(req.params.id, "id");
  if (!id) throw new AppError(400, "id is required");
  await unhideProvider(req.user!.id, id);
  return res.status(200).json({ message: "Their food will show again" });
};
