import { Op } from "sequelize";
import { FoodPost, Notification, Reservation, sequelize } from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { setting } from "../settings/settings.service";
import { notify, type Notice } from "./notify.service";

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

/**
 * Reminds receivers who haven't collected yet, and the provider who is waiting
 * for them, when a post is about to close. The expiry job runs this every minute.
 * Returns how many notifications were created.
 */
export async function sendPickupReminders() {
  // How long before the deadline people are reminded (30 minutes unless an admin changes it).
  const remindBeforeMs = (await setting("reservations.reminder_minutes")) * 60 * 1000;
  const posts = await FoodPost.findAll({
    where: { ...closingSoon(remindBeforeMs), reserved_quantity: { [Op.gt]: 0 } },
    attributes: ["food_post_id"],
    order: [["available_until", "ASC"]],
  });
  let sent = 0;
  for (const post of posts) sent += await remindForPost(post.food_post_id, remindBeforeMs);
  return sent;
}

function closingSoon(remindBeforeMs: number) {
  const now = Date.now();
  return {
    status: OPEN_STATUSES,
    available_until: { [Op.gt]: new Date(now), [Op.lte]: new Date(now + remindBeforeMs) },
  };
}

function remindForPost(foodPostId: number, remindBeforeMs: number) {
  return sequelize.transaction(async (transaction) => {
    // Locked first, like every other change to a post. SKIP LOCKED: if someone is
    // reserving or cancelling right now (or another server is sending these same
    // reminders), the next run picks it up.
    const post = await FoodPost.findOne({
      where: { food_post_id: foodPostId, ...closingSoon(remindBeforeMs) },
      lock: transaction.LOCK.UPDATE,
      skipLocked: true,
      transaction,
    });
    if (!post) return 0;

    const windowStart = new Date(post.available_until.getTime() - remindBeforeMs);
    const waiting = await Reservation.findAll({
      where: { food_post_id: foodPostId, status: "ACTIVE" },
      attributes: ["reservation_id", "receiver_id", "quantity", "created_at"],
      transaction,
    });
    // Someone who reserved inside that window has only just seen the deadline.
    const due = waiting.filter((r) => r.created_at < windowStart);
    if (due.length === 0) return 0;

    // Already reminded for this deadline. If the provider moves the deadline
    // later, the window moves with it and a new reminder is sent.
    const earlier = await Notification.findAll({
      where: {
        type: ["COLLECTION_REMINDER", "DEADLINE_APPROACHING"],
        related_food_post_id: foodPostId,
        created_at: { [Op.gte]: windowStart },
      },
      attributes: ["type", "related_reservation_id"],
      transaction,
    });
    const reminded = new Set(earlier.map((n) => n.related_reservation_id));
    const providerReminded = earlier.some((n) => n.type === "DEADLINE_APPROACHING");

    const minutes = Math.max(1, Math.ceil((post.available_until.getTime() - Date.now()) / 60_000));
    const left = `${minutes} minute${minutes === 1 ? "" : "s"}`;
    const notices: Notice[] = due
      .filter((r) => !reminded.has(r.reservation_id))
      .map((r) => ({
        user_id: r.receiver_id,
        type: "COLLECTION_REMINDER",
        title: "Don't forget your pickup",
        message: `You have about ${left} left to collect ${r.quantity} ${post.quantity_unit} of ${post.title}. After that, your reservation expires.`,
        related_food_post_id: foodPostId,
        related_reservation_id: r.reservation_id,
      }));
    if (!providerReminded) {
      notices.push({
        user_id: post.owner_id,
        type: "DEADLINE_APPROACHING",
        title: "Your food post closes soon",
        message: `${post.title} closes in about ${left}. ${
          waiting.length === 1 ? "1 pickup is" : `${waiting.length} pickups are`
        } still waiting.`,
        related_food_post_id: foodPostId,
      });
    }

    await notify(notices, transaction);
    return notices.length;
  });
}
