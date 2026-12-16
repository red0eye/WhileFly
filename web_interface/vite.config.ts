import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // Short hashes keep every offline asset within the embedded filesystem's filename limit.
    rolldownOptions: {
      output: {
        assetFileNames: "assets/[hash][extname]",
        entryFileNames: "assets/[hash].js",
      },
    },
  },
});
