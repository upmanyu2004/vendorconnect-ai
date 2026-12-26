import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: mode === "demo" ? { "import.meta.env.VITE_SERVER": JSON.stringify("false") } : {},
  server: { proxy: { "/api": "http://127.0.0.1:8321" } },
}));
