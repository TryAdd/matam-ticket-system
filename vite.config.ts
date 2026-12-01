import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        checkIn: "index.html",
        ticket: "ticket/index.html",
      },
    },
  },
});
