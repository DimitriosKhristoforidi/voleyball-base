import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const src = (p: string) => path.resolve(__dirname, "./src", p);

/** `vite --mode mock`: swap Supabase + services for in-memory demo data. */
const mockAliases = [
  "lib/supabase",
  "services/gamesService",
  "services/playersService",
  "services/venuesService",
  "services/telegramService",
  "services/ratingsService",
  "services/publicStatsService",
  "services/ratingLogService",
  "services/paymentQrService",
  "services/receiptsService",
  "services/roundsService",
  "services/boardService",
  "services/identityService",
].map((p) => ({
  find: `@/${p}`,
  replacement: src(`mocks/${p.split("/")[1]}.ts`),
}));

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: {
    // A new build drops the cache saved in the browser (data shapes may change).
    __BUILD_ID__: JSON.stringify(String(Date.now())),
  },
  resolve: {
    alias: [
      ...(mode === "mock" ? mockAliases : []),
      { find: "@", replacement: path.resolve(__dirname, "./src") },
    ],
  },
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          radix: [
            "@radix-ui/react-dialog",
            "@radix-ui/react-alert-dialog",
            "@radix-ui/react-select",
            "@radix-ui/react-switch",
            "@radix-ui/react-toggle-group",
            "@radix-ui/react-label",
          ],
        },
      },
    },
  },
}));
