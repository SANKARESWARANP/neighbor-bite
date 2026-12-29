import { expireOverduePosts, expireOverdueReservations } from "../services/public/expiry/expiry.service";
import { sendPickupReminders } from "../services/public/notifications/reminders.service";
import { liftExpiredSuspensions } from "../services/admin/users/suspension.service";

const EVERY_MS = 60 * 1000;

/**
 * One pass: posts first (they take their reservations with them), then any
 * reservation still overdue, then suspensions whose time is up, then reminders
 * for the posts that are about to close.
 */
export async function runExpiry() {
  const posts = await expireOverduePosts();
  const reservations = await expireOverdueReservations();
  const suspensions = await liftExpiredSuspensions();
  const reminders = await sendPickupReminders();
  return { posts, reservations, suspensions, reminders };
}

/**
 * Runs the expiry pass now and then every minute. A run never starts while the
 * previous one is still going. Errors are logged and the next run tries again.
 * Returns a function that stops the job and waits for a run in progress.
 */
export function startExpiryJob() {
  let running: Promise<void> | null = null;

  const tick = () => {
    if (running) return;
    running = runExpiry()
      .then(({ posts, reservations, suspensions, reminders }) => {
        if (posts > 0 || reservations > 0) {
          console.log(`Expiry job: ${posts} post(s) and ${reservations} other reservation(s) expired`);
        }
        if (suspensions > 0) console.log(`Expiry job: ${suspensions} suspension(s) ended`);
        if (reminders > 0) console.log(`Expiry job: ${reminders} pickup reminder(s) sent`);
      })
      .catch((error) => {
        console.error("Expiry job failed:", error instanceof Error ? error.message : error);
      })
      .finally(() => {
        running = null;
      });
  };

  tick();
  const timer = setInterval(tick, EVERY_MS);
  // Never keeps the process alive on its own.
  timer.unref();

  return async () => {
    clearInterval(timer);
    await running;
  };
}
