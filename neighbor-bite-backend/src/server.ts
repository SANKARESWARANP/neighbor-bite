import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { env } from "./config/env";
import { sequelize } from "./config/db/database";
import { connectRedis, disconnectRedis, redisStatus } from "./config/redis/redis";
import { SetUpRoutes } from "./routes/index-route";
import { apiLimiter } from "./middleware/rate_limiter";
import { errorHandler, notFoundHandler } from "./middleware/error_handler";
import { UPLOAD_ROOT } from "./middleware/upload";
import { startExpiryJob } from "./jobs/expiry.job";
import { emailsSettled } from "./services/public/notifications/notify.service";

const app = express()

app.use(helmet())
app.use(express.json())
app.use(cookieParser())
app.use(cors({
    origin: env.clientOrigins,
    credentials: true,
}))

app.use("/uploads", (req, res, next) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin")
    next()
}, express.static(UPLOAD_ROOT, { index: false }))

app.use("/api", apiLimiter)
SetUpRoutes(app)

app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "Neighbor Bite backend is running", redis: redisStatus() })
})

// Keep these two last: unknown routes, then every error that reaches Express.
app.use(notFoundHandler)
app.use(errorHandler)

const port = env.port;

async function start_server() {
    try {
        await sequelize.authenticate();
    } catch (error) {
        console.error("Unable to connect to MySQL:", error);
        process.exit(1);
    }

    // try {
    //     await connectRedis();
    // } catch (error) {
    //     console.error("Unable to connect to Redis:", error instanceof Error ? error.message : error);
    //     process.exit(1);
    // }

    const server = app.listen(port, () => {
        console.log(`server is running on ${port}`)
    })

    // Every minute: expires posts and reservations past their deadline and sends pickup reminders.
    const stopExpiryJob = startExpiryJob();

    const shutdown = () => {
        server.close(async () => {
            await stopExpiryJob();
            await emailsSettled();
            await disconnectRedis();
            await sequelize.close();
            process.exit(0);
        });
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
}

start_server();
