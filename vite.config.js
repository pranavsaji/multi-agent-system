import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const apiHost = env.VITE_API_HOST || "localhost";
  const apiPort = env.VITE_API_PORT || env.PORT || "3001";
  const devPort = Number(env.VITE_PORT || 5173);

  return {
    plugins: [react()],
    server: {
      port: devPort,
      proxy: {
        "/api": `http://${apiHost}:${apiPort}`,
      },
    },
  };
});
