import { Navigate, Routes, Route } from "react-router-dom";
import { useAuth } from "../features/auth/context/AuthContext";
import AuthLayout from "../shared/layouts/AuthLayout/AuthLayout";
import LoginPage from "../features/auth/pages/LoginPage";
import RegisterPage from "../features/auth/pages/RegisterPage";
import ForgotPasswordPage from "../features/auth/pages/ForgotPasswordPage";
import ResetPasswordPage from "../features/auth/pages/ResetPasswordPage";
import ProtectedRoute from "../features/auth/components/ProtectedRoute";
import UserLayout from "../shared/layouts/UserLayout/UserLayout";
import ProfilePage from "../features/profile/pages/ProfilePage";
import MyReservationsPage from "../features/reservations/pages/MyReservationsPage";
import ReservationDetailsPage from "../features/reservations/pages/ReservationDetailsPage";
import VerifyPickupPage from "../features/collections/pages/VerifyPickupPage";
import PickupVerifiedPage from "../features/collections/pages/PickupVerifiedPage";
import SettingsPage from "../features/settings/pages/SettingsPage";
import PostFoodPage from "../features/food/pages/PostFoodPage";
import FindFoodPage from "../features/food/pages/FindFoodPage";
import FoodDetailsPage from "../features/food/pages/FoodDetailsPage";
import MyFoodPostsPage from "../features/food/pages/MyFoodPostsPage";
import FoodPostDetailsPage from "../features/food/pages/FoodPostDetailsPage";
import DashboardPage from "../features/dashboard/pages/DashboardPage";
import DonationSummaryPage from "../features/summary/pages/DonationSummaryPage";
import CollectionSummaryPage from "../features/summary/pages/CollectionSummaryPage";
import { homePathFor } from "../features/auth/utils/auth.utils";
import AdminLayout from "../shared/layouts/AdminLayout/AdminLayout";
import AdminHomePage from "../features/admin/pages/AdminHomePage";
import AdminUsersPage from "../features/admin/users/pages/AdminUsersPage";
import AdminCategoriesPage from "../features/admin/categories/pages/AdminCategoriesPage";
import AdminFoodsPage from "../features/admin/foods/pages/AdminFoodsPage";
import AdminReportsPage from "../features/admin/reports/pages/AdminReportsPage";
import AdminReservationsPage from "../features/admin/reservations/pages/AdminReservationsPage";
import AdminSettingsPage from "../features/admin/settings/pages/AdminSettingsPage";
import AuditLogsPage from "../features/admin/audit/pages/AuditLogsPage";
import ReviewsPage from "../features/reviews/pages/ReviewsPage";
import ReportPage from "../features/reports/pages/ReportPage";
import NotificationsPage from "../features/notifications/pages/NotificationsPage";
import AssistantPage from "../features/assistant/pages/AssistantPage";

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? homePathFor(user) : "/login"} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      {/* Auth pages share the split-screen layout */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Logged-in users only, inside the sidebar layout (placeholders until the pages are built) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<UserLayout />}>
          <Route path="/app" element={<DashboardPage />} />
          <Route path="/app/summary/donations" element={<DonationSummaryPage />} />
          <Route path="/app/summary/collections" element={<CollectionSummaryPage />} />
          <Route path="/feed" element={<FindFoodPage />} />
          <Route path="/feed/map" element={<FindFoodPage />} />
          <Route path="/food/:id" element={<FoodDetailsPage />} />
          <Route path="/post-food" element={<PostFoodPage />} />
          <Route path="/my/posts" element={<MyFoodPostsPage />} />
          <Route path="/my/posts/:id" element={<FoodPostDetailsPage />} />
          <Route path="/my/posts/:id/edit" element={<PostFoodPage />} />
          <Route path="/my/reservations" element={<MyReservationsPage />} />
          <Route path="/my/reservations/:id" element={<ReservationDetailsPage />} />
          <Route path="/my/verify" element={<VerifyPickupPage />} />
          <Route path="/my/verify/success" element={<PickupVerifiedPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
        </Route>
      </Route>

      {/* Admins only */}
      <Route element={<ProtectedRoute role="ADMIN" />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminHomePage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/categories" element={<AdminCategoriesPage />} />
          <Route path="/admin/food-posts" element={<AdminFoodsPage />} />
          <Route path="/admin/reservations" element={<AdminReservationsPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
          <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<h1>Page not found</h1>} />
    </Routes>
  );
}
