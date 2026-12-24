import { Router } from "express";
import { getMyReports, getReportContext, postReport } from "../../../controllers/public/reports/reports.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";
import { reportImagesUpload } from "../../../middleware/upload";

const reportRoutes = Router();

reportRoutes.use(AuthRequest);

reportRoutes.get("/context", getReportContext);
reportRoutes.get("/mine", getMyReports);
reportRoutes.post("/", reportImagesUpload, postReport);

export default reportRoutes;
