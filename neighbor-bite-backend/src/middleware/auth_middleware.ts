import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { accountOf } from "./account_status";

export interface AuthenticatedRequest extends Request {
    user?: {
        id: number;
        role: "USER" | "ADMIN";
        /** This login's refresh token row; missing in tokens issued before it was added. */
        sessionId?: number;
    };
}

export async function AuthRequest(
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

    let userId: number;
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
        userId = payload.userId;
    } catch {
        return res.status(401).json({ message: "Invalid or expired access token" });
    }

    // A suspended, deactivated or deleted account stops working straight away.
    // 401 makes the app try a refresh, which then fails and logs the user out.
    const account = await accountOf(userId);
    if (!account || account.status !== "ACTIVE") {
        return res.status(401).json({
            message: account?.status === "SUSPENDED" ? "Your account has been suspended" : "Your account is not active",
            code: account?.status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_INACTIVE",
        });
    }
    // The role in the token may be out of date.
    req.user.role = account.role;

    next();
}

// Admin-only routes: a valid login whose account is an admin right now.
export function AdminRequest(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
) {
    return AuthRequest(req, res, () => {
        if (req.user?.role !== "ADMIN") {
            return res.status(403).json({ message: "Admins only", code: "FORBIDDEN" });
        }
        next();
    });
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