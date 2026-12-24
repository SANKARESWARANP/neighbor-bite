import { ModelStatic, Model } from "sequelize";
import { sequelize } from "../config/db/database.js";

import { User } from "./public/users.js";
import { RefreshToken } from "./public/refresh_tokens.js";
import { VerificationCode } from "./public/verification_codes.js";
import { Address } from "./public/addresses.js";
import { UserPreference } from "./public/user_preferences.js";
import { AuditLog } from "./public/audit_logs.js";
import { PasswordHistory } from "./public/password_history.js";
import { UserSuspension } from "./public/user_suspensions.js";
import { HiddenProvider } from "./public/hidden_providers.js";

import { FoodCategory } from "./food/food_categories.js";
import { FoodPost } from "./food/food_posts.js";
import { FoodImage } from "./food/food_images.js";
import { Allergen } from "./food/allergens.js";
import { FoodPostAllergen } from "./food/food_post_allergens.js";

import { Reservation } from "./reservations/reservations.js";
import { IdempotencyKey } from "./reservations/idempotency_keys.js";

import { Notification } from "./notifications/notifications.js";
import { NotificationPreference } from "./notifications/notification_preferences.js";

import { AiConversation } from "./ai/ai_conversations.js";
import { AiMessage } from "./ai/ai_messages.js";
import { AiUsage } from "./ai/ai_usage.js";

import { Review } from "./reviews/reviews.js";

import { Report } from "./reports/reports.js";
import { ReportImage } from "./reports/report_images.js";
import { ReportEvent } from "./reports/report_events.js";

import { Setting } from "./admin/settings.js";
import { DailyStat } from "./admin/daily_stats.js";
import { AreaDailyStat } from "./admin/area_daily_stats.js";

type OnDelete = "RESTRICT" | "CASCADE" | "SET NULL";

/// Declares both sides of a one-to-many link on one foreign key and delete rule.
/// The parent's primary key (user_id, food_post_id, ...) is the referenced key.
const link = (
  parent: ModelStatic<Model>,
  child: ModelStatic<Model>,
  foreignKey: string,
  childrenAs: string,
  parentAs: string,
  onDelete: OnDelete
): void => {
  const key = parent.primaryKeyAttribute;
  const rule = { foreignKey, onDelete, onUpdate: "CASCADE" };
  parent.hasMany(child, { ...rule, sourceKey: key, as: childrenAs });
  child.belongsTo(parent, { ...rule, targetKey: key, as: parentAs });
};

/// Declares both sides of a one-to-one link on one foreign key and delete rule.
const linkOne = (
  parent: ModelStatic<Model>,
  child: ModelStatic<Model>,
  foreignKey: string,
  childAs: string,
  parentAs: string,
  onDelete: OnDelete
): void => {
  const key = parent.primaryKeyAttribute;
  const rule = { foreignKey, onDelete, onUpdate: "CASCADE" };
  parent.hasOne(child, { ...rule, sourceKey: key, as: childAs });
  child.belongsTo(parent, { ...rule, targetKey: key, as: parentAs });
};

// ── Users ──
link(User, RefreshToken, "user_id", "refresh_tokens", "user", "CASCADE");
linkOne(RefreshToken, RefreshToken, "replaced_by_token_id", "replaces_token", "replaced_by_token", "SET NULL");
link(User, VerificationCode, "user_id", "verification_codes", "user", "CASCADE");
link(User, Address, "user_id", "addresses", "user", "CASCADE");
linkOne(User, UserPreference, "user_id", "preferences", "user", "CASCADE");
link(User, AuditLog, "actor_user_id", "audit_logs", "actor", "SET NULL");
link(User, PasswordHistory, "user_id", "password_history", "user", "CASCADE");
link(User, UserSuspension, "user_id", "suspensions", "user", "CASCADE");
link(User, UserSuspension, "suspended_by", "suspensions_made", "suspender", "SET NULL");
link(User, UserSuspension, "lifted_by", "suspensions_lifted", "lifter", "SET NULL");

// ── Food ──
link(User, FoodPost, "owner_id", "food_posts", "owner", "CASCADE");
link(FoodCategory, FoodPost, "category_id", "food_posts", "category", "RESTRICT");
link(Address, FoodPost, "pickup_address_id", "food_posts", "pickup_address", "RESTRICT");
link(FoodPost, FoodImage, "food_post_id", "images", "food_post", "CASCADE");
FoodPost.belongsToMany(Allergen, {
  through: FoodPostAllergen,
  foreignKey: "food_post_id",
  otherKey: "allergen_id",
  as: "allergens",
});
Allergen.belongsToMany(FoodPost, {
  through: FoodPostAllergen,
  foreignKey: "allergen_id",
  otherKey: "food_post_id",
  as: "food_posts",
});

// ── Reservations ──
link(FoodPost, Reservation, "food_post_id", "reservations", "food_post", "CASCADE");
link(User, Reservation, "receiver_id", "reservations", "receiver", "CASCADE");
link(User, IdempotencyKey, "user_id", "idempotency_keys", "user", "CASCADE");

// ── Notifications ──
link(User, Notification, "user_id", "notifications", "user", "CASCADE");
link(FoodPost, Notification, "related_food_post_id", "notifications", "related_food_post", "SET NULL");
link(Reservation, Notification, "related_reservation_id", "notifications", "related_reservation", "SET NULL");
linkOne(User, NotificationPreference, "user_id", "notification_preferences", "user", "CASCADE");

// ── AI ──
link(User, AiConversation, "user_id", "ai_conversations", "user", "CASCADE");
link(AiConversation, AiMessage, "conversation_id", "messages", "conversation", "CASCADE");
link(User, AiUsage, "user_id", "ai_usage", "user", "SET NULL");

// ── Reviews ──
link(Reservation, Review, "reservation_id", "reviews", "reservation", "CASCADE");
link(User, Review, "reviewer_id", "given_reviews", "reviewer", "CASCADE");
link(User, Review, "reviewee_id", "received_reviews", "reviewee", "CASCADE");
link(User, Review, "hidden_by", "hidden_reviews", "hider", "SET NULL");
link(User, HiddenProvider, "user_id", "hidden_providers", "user", "CASCADE");
link(User, HiddenProvider, "provider_id", "hidden_by_users", "provider", "CASCADE");

// ── Reports ──
link(User, Report, "reporter_id", "filed_reports", "reporter", "CASCADE");
link(User, Report, "assigned_admin_id", "assigned_reports", "assigned_admin", "SET NULL");
link(FoodPost, Report, "food_post_id", "reports", "food_post", "SET NULL");
link(Reservation, Report, "reservation_id", "reports", "reservation", "SET NULL");
link(User, Report, "reported_user_id", "reports_against", "reported_user", "SET NULL");
link(Review, Report, "review_id", "reports", "review", "SET NULL");
link(Report, ReportImage, "report_id", "images", "report", "CASCADE");
link(Report, ReportEvent, "report_id", "events", "report", "CASCADE");
link(User, ReportEvent, "actor_user_id", "report_events", "actor", "SET NULL");

// ── Admin ──
link(User, Setting, "updated_by", "updated_settings", "updater", "SET NULL");

export type { UserRole, UserStatus } from "./public/users.js";
export type { SuspensionReason } from "./public/user_suspensions.js";
export type { VerificationPurpose } from "./public/verification_codes.js";
export type { FoodPostStatus, PostModeration } from "./food/food_posts.js";
export type { ReservationStatus, VerifiedMethod } from "./reservations/reservations.js";
export type { ReviewRole } from "./reviews/reviews.js";
export type { ReportPriority, ReportStatus, ReportTarget } from "./reports/reports.js";
export type { AiMessageRole } from "./ai/ai_messages.js";
export type { AiFeature } from "./ai/ai_usage.js";

export {
  sequelize,
  User,
  RefreshToken,
  VerificationCode,
  Address,
  UserPreference,
  AuditLog,
  PasswordHistory,
  UserSuspension,
  HiddenProvider,
  FoodCategory,
  FoodPost,
  FoodImage,
  Allergen,
  FoodPostAllergen,
  Reservation,
  IdempotencyKey,
  Notification,
  NotificationPreference,
  AiConversation,
  AiMessage,
  AiUsage,
  Review,
  Report,
  ReportImage,
  ReportEvent,
  Setting,
  DailyStat,
  AreaDailyStat,
};
