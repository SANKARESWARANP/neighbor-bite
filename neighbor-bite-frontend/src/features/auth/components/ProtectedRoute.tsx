import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

interface ProtectedRouteProps {
  /** Set to "ADMIN" for admin-only pages. */
  role?: "ADMIN";
}

export default function ProtectedRoute({ role }: ProtectedRouteProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p style={{ padding: "2rem" }}>Loading…</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to="/feed" replace />;
  }

  return <Outlet />;
}
