import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Em desenvolvimento, o Vite (porta 5173) repassa /api e /ws para o FastAPI (porta 8000).
// Assim o front chama "/api/..." sem se preocupar com CORS ou endereço do back-end.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Permite abrir pelo link público do Cloudflare Tunnel (cloudflared tunnel --url http://localhost:5173).
    allowedHosts: [".trycloudflare.com", ".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app"],
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/ws": { target: "ws://127.0.0.1:8000", ws: true },
    },
  },
});
