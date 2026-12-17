import { defineConfig, loadEnv } from "vite";

// Same project and bucket, separate Firebase web app for Wrapped Hosting.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "VITE_");
  const appId =
    env.VITE_RECAP_FIREBASE_APP_ID ||
    (env.VITE_FIREBASE_PROJECT_ID === "kissing-awards"
      ? "1:32332305126:web:23097f5c2105668c12a127"
      : env.VITE_FIREBASE_APP_ID);
  return {
    envDir: "..",
    optimizeDeps: { include: ["react/jsx-dev-runtime", "react/jsx-runtime"] },
    define: { "import.meta.env.VITE_FIREBASE_APP_ID": JSON.stringify(appId || "demo-app") },
  };
});
