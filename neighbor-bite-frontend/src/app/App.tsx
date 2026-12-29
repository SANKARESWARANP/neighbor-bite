import { BrowserRouter } from "react-router-dom";
import AuthProvider from "../features/auth/context/AuthProvider";
import ConfigProvider from "../shared/config/ConfigProvider";
import AppRoutes from "./routes";

export default function App() {
  return (
    <BrowserRouter>
      <ConfigProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ConfigProvider>
    </BrowserRouter>
  );
}
