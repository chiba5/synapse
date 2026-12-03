import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
import { globalIgnores } from "eslint/config";

// eslint-config-next 15 は旧形式（{ extends: [...] }）なので FlatCompat で読む
const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  globalIgnores([".next/**", "out/**", "build/**", ".vercel/**", "next-env.d.ts", "public/sw.js"]),
];

export default eslintConfig;
