import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  turbopack: { root: process.env.TURBOPACK_ROOT ?? path.join(__dirname, "../..") }, // TURBOPACK_ROOT: solo desde una copia con node_modules enlazado
};

export default config;
