import { useCallback, useEffect, useState, type ReactNode } from 'react';
import api from '../utils/api/client';
import { ConfigContext, DEFAULT_CONFIG, type AppConfig } from './ConfigContext';

const REFRESH_MS = 60_000;

export default function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<{ data: AppConfig }>('/api/config', { signal: controller.signal })
      .then(({ data }) => setConfig(data.data))
      .catch(() => {
        // Keep the last known settings; the server checks them anyway.
      });
    return () => controller.abort();
  }, [loads]);

  // So the maintenance notice shows up, and goes away, without reloading the page.
  useEffect(() => {
    const timer = setInterval(() => setLoads((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const reloadConfig = useCallback(() => setLoads((n) => n + 1), []);

  return <ConfigContext.Provider value={{ config, reloadConfig }}>{children}</ConfigContext.Provider>;
}
