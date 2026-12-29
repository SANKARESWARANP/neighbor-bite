import { literal, Op, QueryTypes } from "sequelize";
import { FoodPost, Report, Reservation, sequelize, User } from "../../../models";
import { REASON_TEXT, reportCode, type ReportReason } from "../../public/reports/reports.service";
import { DAY_MS, startOfToday } from "../../../utils/local_day";
import { utcForSql } from "../../../utils/sql_date";

export interface DailyPickupPoint {
  date: string;
  pickups: number;
  portions: number;
}

export interface OverviewReportItem {
  report_id: number;
  code: string;
  target_type: string;
  reason: string;
  priority: string;
  status: string;
  created_at: Date;
}

export interface AdminOverview {
  users: {
    total: number;
    active: number;
    suspended: number;
    new_7d: number;
  };
  foods: {
    total: number;
    live: number;
    hidden: number;
    posted_7d: number;
  };
  pickups: {
    active_reservations: number;
    completed_total: number;
    /** Over the same days as `daily` */
    completed_7d: number;
    portions_saved: number;
    daily: DailyPickupPoint[];
  };
  reports: {
    open: number;
    under_review: number;
    urgent: number;
    queue: OverviewReportItem[];
  };
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/**
 * Platform-wide KPIs, 7-day pickup trend, and top urgent reports for /admin (A01).
 * The trend is today and the 6 days before it, in the admin's time zone.
 */
export async function getAdminOverview(tzOffset: number): Promise<AdminOverview> {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const chartStart = new Date(startOfToday(tzOffset).getTime() - 6 * DAY_MS);

  const [
    totalUsers,
    activeUsers,
    suspendedUsers,
    newUsers7d,
    totalFoods,
    liveFoods,
    hiddenFoods,
    postedFoods7d,
    activeReservations,
    completedPickups,
    completedPickups7d,
    portionsSavedRaw,
    openReports,
    underReviewReports,
    urgentReports,
    dailyRows,
    urgentQueue,
  ] = await Promise.all([
    User.count({ where: { role: "USER" } }),
    User.count({ where: { role: "USER", status: "ACTIVE" } }),
    User.count({ where: { role: "USER", status: "SUSPENDED" } }),
    User.count({ where: { role: "USER", created_at: { [Op.gte]: sevenDaysAgo } } }),

    FoodPost.count(),
    FoodPost.count({
      where: {
        status: { [Op.in]: ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"] },
        moderation: null,
      },
    }),
    FoodPost.count({ where: { moderation: "HIDDEN" } }),
    FoodPost.count({ where: { created_at: { [Op.gte]: sevenDaysAgo } } }),

    Reservation.count({ where: { status: "ACTIVE" } }),
    Reservation.count({ where: { status: "COMPLETED" } }),
    Reservation.count({
      where: { status: "COMPLETED", verified_at: { [Op.gte]: chartStart } },
    }),
    Reservation.sum("quantity", { where: { status: "COMPLETED" } }),

    Report.count({ where: { status: "OPEN" } }),
    Report.count({ where: { status: "UNDER_REVIEW" } }),
    Report.count({
      where: {
        status: { [Op.in]: ["OPEN", "UNDER_REVIEW"] },
        priority: "URGENT",
      },
    }),

    sequelize.query<{ day: string; pickups: number | string; portions: number | string }>(
      `SELECT DATE_FORMAT(verified_at - INTERVAL :tzOffset MINUTE, '%Y-%m-%d') AS day,
              COUNT(*) AS pickups,
              COALESCE(SUM(quantity), 0) AS portions
         FROM reservations
        WHERE status = 'COMPLETED'
          AND verified_at >= :since
        GROUP BY day
        ORDER BY day ASC`,
      { replacements: { since: utcForSql(chartStart), tzOffset }, type: QueryTypes.SELECT },
    ),

    Report.findAll({
      where: { status: { [Op.in]: ["OPEN", "UNDER_REVIEW"] } },
      attributes: ["report_id", "target_type", "category", "priority", "status", "created_at"],
      order: [
        [literal("FIELD(priority, 'URGENT', 'HIGH', 'NORMAL')"), "ASC"],
        ["created_at", "ASC"],
      ],
      limit: 5,
    }),
  ]);

  const byDay = new Map(
    dailyRows.map((row) => [
      row.day,
      { pickups: Number(row.pickups) || 0, portions: Number(row.portions) || 0 },
    ]),
  );

  const daily: DailyPickupPoint[] = [];
  for (let i = 0; i < 7; i += 1) {
    // Shifted so that its UTC date is the admin's date, like the query does.
    const key = isoDate(new Date(chartStart.getTime() - tzOffset * 60 * 1000 + i * DAY_MS));
    const hit = byDay.get(key);
    daily.push({
      date: key,
      pickups: hit?.pickups ?? 0,
      portions: hit?.portions ?? 0,
    });
  }

  return {
    users: {
      total: totalUsers,
      active: activeUsers,
      suspended: suspendedUsers,
      new_7d: newUsers7d,
    },
    foods: {
      total: totalFoods,
      live: liveFoods,
      hidden: hiddenFoods,
      posted_7d: postedFoods7d,
    },
    pickups: {
      active_reservations: activeReservations,
      completed_total: completedPickups,
      completed_7d: completedPickups7d,
      portions_saved: Number(portionsSavedRaw) || 0,
      daily,
    },
    reports: {
      open: openReports,
      under_review: underReviewReports,
      urgent: urgentReports,
      queue: urgentQueue.map((r) => ({
        report_id: r.report_id,
        code: reportCode(r.report_id),
        target_type: r.target_type,
        reason: REASON_TEXT[r.category as ReportReason] ?? r.category,
        priority: r.priority,
        status: r.status,
        created_at: r.created_at,
      })),
    },
  };
}
