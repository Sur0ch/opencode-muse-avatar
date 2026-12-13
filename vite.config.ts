import { defineConfig } from "vite"
import { gui } from "@opencode/plugin/gui/vite"

// src/gui.tsx をまとめて、OpenCode デスクトップが読む gui-experimental.cjs を書き出す。
export default defineConfig({ plugins: [gui({ outFile: "dist/gui-experimental.cjs" })] })
