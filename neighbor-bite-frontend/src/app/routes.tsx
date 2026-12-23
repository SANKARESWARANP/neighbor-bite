import { Routes, Route } from "react-router-dom";
import LoginPage from "../features/auth/pages/LoginPage";

// Temporary placeholders until you create the real feature pages
const Placeholder = ({ title }: { title: string }) => (
  <div style={{ padding: "2rem" }}>
    <h1>{title}</h1>
  </div>
);

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Placeholder title="Home" />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<Placeholder title="Register" />} />
      <Route path="/verify-otp" element={<Placeholder title="Verify OTP" />} />
      <Route path="/feed" element={<Placeholder title="Food Feed" />} />
      <Route path="/post-food" element={<Placeholder title="Post Food" />} />
      <Route path="*" element={<h1>Page not found</h1>} />
    </Routes>
  );
}