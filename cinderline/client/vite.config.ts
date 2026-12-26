import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({ plugins: [react()], server: { port: 5173, fs: { allow: [".."] } }, build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 4000,
  // Libraries change rarely: in files of their own they stay in the browser's cache across updates of the game, and load side by side.
  rolldownOptions: { output: { codeSplitting: { groups: [{ name: "physics", test: /@dimforge/ }, { name: "three", test: /node_modules\/three\// }, { name: "libs", test: /node_modules/ }] } } } } });
