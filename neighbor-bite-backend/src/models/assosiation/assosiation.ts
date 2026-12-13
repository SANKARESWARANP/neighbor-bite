import { Setting } from "../admin/index.js";
import { AiConversation, AiMessage, AiUsage } from "../ai/index.js";
import {
  Allergen,
  FoodCategory,
  FoodImage,
  FoodPost,
  FoodPostAllergen,
} from "../food/index.js";
import { Notification, NotificationPreference } from "../notifications/index.js";
import { Report, ReportEvent, ReportImage } from "../reports/index.js";
import { IdempotencyKey, Reservation } from "../reservations/index.js";
import { Review } from "../reviews/index.js";
import {
  Address,
  AuditLog,
  RefreshToken,
  User,
  UserPreference,
  VerificationCode,
} from "../public/index.js";

// ============================================================================
// PHASE 1 — Foundation associations
// ============================================================================
User.hasMany(RefreshToken, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "refresh_tokens",
});
RefreshToken.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

RefreshToken.belongsTo(RefreshToken, {
  foreignKey: "replaced_by_token_id",
  targetKey: "refresh_token_id",
  as: "replaced_by_token",
});
RefreshToken.hasOne(RefreshToken, {
  foreignKey: "replaced_by_token_id",
  sourceKey: "refresh_token_id",
  as: "replaces_token",
});

User.hasMany(VerificationCode, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "verification_codes",
});
VerificationCode.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

User.hasMany(Address, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "addresses",
});
Address.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

User.hasOne(UserPreference, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "preferences",
});
UserPreference.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

User.hasMany(AuditLog, {
  foreignKey: "actor_user_id",
  sourceKey: "user_id",
  as: "audit_logs",
});
AuditLog.belongsTo(User, {
  foreignKey: "actor_user_id",
  targetKey: "user_id",
  as: "actor",
});

// ============================================================================
// PHASE 2 — Food management associations
// ============================================================================
User.hasMany(FoodPost, {
  foreignKey: "owner_id",
  sourceKey: "user_id",
  as: "food_posts",
});
FoodPost.belongsTo(User, {
  foreignKey: "owner_id",
  targetKey: "user_id",
  as: "owner",
});

FoodCategory.hasMany(FoodPost, {
  foreignKey: "category_id",
  sourceKey: "food_category_id",
  as: "food_posts",
});
FoodPost.belongsTo(FoodCategory, {
  foreignKey: "category_id",
  targetKey: "food_category_id",
  as: "category",
});

Address.hasMany(FoodPost, {
  foreignKey: "pickup_address_id",
  sourceKey: "address_id",
  as: "food_posts",
});
FoodPost.belongsTo(Address, {
  foreignKey: "pickup_address_id",
  targetKey: "address_id",
  as: "pickup_address",
});

FoodPost.hasMany(FoodImage, {
  foreignKey: "food_post_id",
  sourceKey: "food_post_id",
  as: "images",
});
FoodImage.belongsTo(FoodPost, {
  foreignKey: "food_post_id",
  targetKey: "food_post_id",
  as: "food_post",
});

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

// ============================================================================
// PHASE 3 — Reservations and pickup associations
// ============================================================================
FoodPost.hasMany(Reservation, {
  foreignKey: "food_post_id",
  sourceKey: "food_post_id",
  as: "reservations",
});
Reservation.belongsTo(FoodPost, {
  foreignKey: "food_post_id",
  targetKey: "food_post_id",
  as: "food_post",
});

User.hasMany(Reservation, {
  foreignKey: "receiver_id",
  sourceKey: "user_id",
  as: "reservations",
});
Reservation.belongsTo(User, {
  foreignKey: "receiver_id",
  targetKey: "user_id",
  as: "receiver",
});

User.hasMany(IdempotencyKey, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "idempotency_keys",
});
IdempotencyKey.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

// ============================================================================
// PHASE 4 — Notifications associations
// ============================================================================
User.hasMany(Notification, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "notifications",
});
Notification.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

FoodPost.hasMany(Notification, {
  foreignKey: "related_food_post_id",
  sourceKey: "food_post_id",
  as: "notifications",
});
Notification.belongsTo(FoodPost, {
  foreignKey: "related_food_post_id",
  targetKey: "food_post_id",
  as: "related_food_post",
});

Reservation.hasMany(Notification, {
  foreignKey: "related_reservation_id",
  sourceKey: "reservation_id",
  as: "notifications",
});
Notification.belongsTo(Reservation, {
  foreignKey: "related_reservation_id",
  targetKey: "reservation_id",
  as: "related_reservation",
});

User.hasOne(NotificationPreference, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "notification_preferences",
});
NotificationPreference.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

// ============================================================================
// PHASE 5 — AI associations
// ============================================================================
User.hasMany(AiConversation, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "ai_conversations",
});
AiConversation.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

AiConversation.hasMany(AiMessage, {
  foreignKey: "conversation_id",
  sourceKey: "ai_conversation_id",
  as: "messages",
});
AiMessage.belongsTo(AiConversation, {
  foreignKey: "conversation_id",
  targetKey: "ai_conversation_id",
  as: "conversation",
});

User.hasMany(AiUsage, {
  foreignKey: "user_id",
  sourceKey: "user_id",
  as: "ai_usage",
});
AiUsage.belongsTo(User, {
  foreignKey: "user_id",
  targetKey: "user_id",
  as: "user",
});

// ============================================================================
// PHASE 6 — Reviews, reports, and admin associations
// ============================================================================
Reservation.hasMany(Review, {
  foreignKey: "reservation_id",
  sourceKey: "reservation_id",
  as: "reviews",
});
Review.belongsTo(Reservation, {
  foreignKey: "reservation_id",
  targetKey: "reservation_id",
  as: "reservation",
});

User.hasMany(Review, {
  foreignKey: "reviewer_id",
  sourceKey: "user_id",
  as: "given_reviews",
});
Review.belongsTo(User, {
  foreignKey: "reviewer_id",
  targetKey: "user_id",
  as: "reviewer",
});

User.hasMany(Review, {
  foreignKey: "reviewee_id",
  sourceKey: "user_id",
  as: "received_reviews",
});
Review.belongsTo(User, {
  foreignKey: "reviewee_id",
  targetKey: "user_id",
  as: "reviewee",
});

User.hasMany(Report, {
  foreignKey: "reporter_id",
  sourceKey: "user_id",
  as: "filed_reports",
});
Report.belongsTo(User, {
  foreignKey: "reporter_id",
  targetKey: "user_id",
  as: "reporter",
});

User.hasMany(Report, {
  foreignKey: "assigned_admin_id",
  sourceKey: "user_id",
  as: "assigned_reports",
});
Report.belongsTo(User, {
  foreignKey: "assigned_admin_id",
  targetKey: "user_id",
  as: "assigned_admin",
});

FoodPost.hasMany(Report, {
  foreignKey: "food_post_id",
  sourceKey: "food_post_id",
  as: "reports",
});
Report.belongsTo(FoodPost, {
  foreignKey: "food_post_id",
  targetKey: "food_post_id",
  as: "food_post",
});

Reservation.hasMany(Report, {
  foreignKey: "reservation_id",
  sourceKey: "reservation_id",
  as: "reports",
});
Report.belongsTo(Reservation, {
  foreignKey: "reservation_id",
  targetKey: "reservation_id",
  as: "reservation",
});

Report.hasMany(ReportImage, {
  foreignKey: "report_id",
  sourceKey: "report_id",
  as: "images",
});
ReportImage.belongsTo(Report, {
  foreignKey: "report_id",
  targetKey: "report_id",
  as: "report",
});

Report.hasMany(ReportEvent, {
  foreignKey: "report_id",
  sourceKey: "report_id",
  as: "events",
});
ReportEvent.belongsTo(Report, {
  foreignKey: "report_id",
  targetKey: "report_id",
  as: "report",
});

User.hasMany(ReportEvent, {
  foreignKey: "actor_user_id",
  sourceKey: "user_id",
  as: "report_events",
});
ReportEvent.belongsTo(User, {
  foreignKey: "actor_user_id",
  targetKey: "user_id",
  as: "actor",
});

User.hasMany(Setting, {
  foreignKey: "updated_by",
  sourceKey: "user_id",
  as: "updated_settings",
});
Setting.belongsTo(User, {
  foreignKey: "updated_by",
  targetKey: "user_id",
  as: "updater",
});
