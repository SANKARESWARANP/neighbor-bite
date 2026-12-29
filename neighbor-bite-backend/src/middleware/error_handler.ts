import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import {
  ForeignKeyConstraintError,
  UniqueConstraintError,
  ValidationError,
} from "sequelize";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Optional machine-readable code, e.g. "NOT_ENOUGH_LEFT" */
    public readonly code?: string,
    /** Optional extra fields for the response, e.g. { available_quantity: 2 } */
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.path}` });
}

function isBodyParserError(error: unknown): error is { type: string; status: number } {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { type?: unknown }).type === "string" &&
    typeof (error as { status?: unknown }).status === "number"
  );
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    return res.status(error.status).json({
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
      ...error.extra,
    });
  }

  // Size and count limits already have their own message (middleware/upload.ts).
  if (error instanceof MulterError) {
    return res.status(400).json({ message: "Invalid file upload" });
  }

  if (isBodyParserError(error)) {
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ message: "Request body is not valid JSON" });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ message: "Request body is too large" });
    }
    return res.status(error.status).json({ message: "Invalid request body" });
  }

  if (error instanceof UniqueConstraintError) {
    return res.status(409).json({ message: "A record with these details already exists" });
  }
  if (error instanceof ValidationError) {
    return res.status(400).json({
      message: error.errors[0]?.message ?? "Validation failed",
    });
  }
  if (error instanceof ForeignKeyConstraintError) {
    return res.status(409).json({ message: "A related record is missing or still in use" });
  }

  console.error(`Unhandled error on ${req.method} ${req.originalUrl}:`, error);
  return res.status(500).json({ message: "Internal server error" });
}
