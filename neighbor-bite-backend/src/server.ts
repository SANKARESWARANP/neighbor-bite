import express from "express";
import cors from "cors";
import "dotenv/config";
import { sequelize } from "./config/db/database";

const app = express()

app.use(express.json())
app.use(cors())

app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "Neighbor Bite backend is running" })
})

const port = Number(process.env.port);

async function start_server() {
    try {
        await sequelize.authenticate();

        app.listen(port, () => {
            console.log(`server is running on ${port}`)
        })

    } catch (error) {
        console.error("Unable to connect to MySQL:", error);
        process.exit(1);
    }
}

start_server();
