import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export interface AuthenticatedRequest extends Request {
    user?: {
        id: number;
        role: "USER" | "ADMIN";
        /** This login's refresh token row; missing in tokens issued before it was added. */
        sessionId?: number;
    };
}

export function AuthRequest(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
) {
    const authorization = req.headers.authorization;
    const token = authorization?.startsWith("Bearer ")
        ? authorization.slice("Bearer ".length)
        : undefined;

    if (!token) {
        return res.status(401).json({ message: "Authentication required" });
    }

    try {
        const payload = jwt.verify(token, env.jwtAccessSecret);

        if (
            typeof payload !== "object" ||
            payload === null ||
            typeof payload.userId !== "number" ||
            (payload.role !== "USER" && payload.role !== "ADMIN")
        ) {
            return res.status(401).json({ message: "Invalid access token" });
        }

        req.user = {
            id: payload.userId,
            role: payload.role,
            sessionId: typeof payload.sid === "number" ? payload.sid : undefined,
        };

        next();
    } catch {
        return res.status(401).json({ message: "Invalid or expired access token" });
    }
}

// For routes guests can use too: with no token the request goes on as a guest;
// a token that is sent must be valid, so the client knows to refresh it.
export function OptionalAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
) {
    if (!req.headers.authorization) {
        return next();
    }
    return AuthRequest(req, res, next);
}