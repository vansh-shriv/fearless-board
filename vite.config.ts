import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// Relative paths, so the build works at a domain root or under a GitHub Pages folder.
export default defineConfig({ base: "./", plugins: [react()] });
