import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    preserveSymlinks: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/testSetup.js",
  },
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("livekit-client")) {
              return "livekit";
            }
            if (id.includes("@mediapipe")) {
              return "mediapipe";
            }
            if (id.includes("react-router-dom") || id.includes("react-dom") || id.includes("react")) {
              return "vendor";
            }
            return "dependencies";
          }
        },
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    fs: {
      strict: false,
    },
  },
});
