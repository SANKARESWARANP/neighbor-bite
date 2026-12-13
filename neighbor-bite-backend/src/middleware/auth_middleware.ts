import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
    user?: {
        id: number;
        role: "USER" | "ADMIN";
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
        const secret = process.env.JWT_ACCESS_SECRET;
        if (!secret) {
            throw new Error("JWT_ACCESS_SECRET is not configured");
        }

        const payload = jwt.verify(token, secret);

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
        };

        next();
    } catch {
        return res.status(401).json({ message: "Invalid or expired access token" });
    }
}