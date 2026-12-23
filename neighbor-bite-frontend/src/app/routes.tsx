import { Link, Routes, Route, useNavigate } from "react-router-dom";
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

// Temporary placeholder until the real feature pages are built.
// Shows who is logged in, so login, refresh and logout can be tested.
function Placeholder({ title }: { title: string }) {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div style={{ padding: "2rem" }}>
      <h1>{title}</h1>
      {loading && <p>Checking your session…</p>}
      {!loading && user && (
        <p>
          Logged in as <b>{user.display_name}</b> ({user.email}){" "}
          <button type="button" onClick={handleLogout}>Log out</button>
        </p>
      )}
      {!loading && !user && <p>Not logged in. <Link to="/login">Log in</Link></p>}
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Placeholder title="Home" />} />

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
          <Route path="/feed" element={<FindFoodPage />} />
          <Route path="/food/:id" element={<FoodDetailsPage />} />
          <Route path="/post-food" element={<PostFoodPage />} />
          <Route path="/my/reservations" element={<MyReservationsPage />} />
          <Route path="/my/reservations/:id" element={<ReservationDetailsPage />} />
          <Route path="/my/verify" element={<VerifyPickupPage />} />
          <Route path="/my/verify/success" element={<PickupVerifiedPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      {/* Admins only */}
      <Route element={<ProtectedRoute role="ADMIN" />}>
        <Route path="/admin" element={<Placeholder title="Admin Console" />} />
      </Route>

      <Route path="*" element={<h1>Page not found</h1>} />
    </Routes>
  );
}
