import { dirname } from "path"
import { fileURLToPath } from "url"
import { FlatCompat } from "@eslint/eslintrc"

// eslint-config-next 15 ships only eslintrc-style configs, so load them
// through FlatCompat (the setup the Next.js 15 docs recommend).
const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
})

const eslintConfig = [
  // ESLint 9 lints only *.js/mjs/cjs unless a config names other extensions;
  // keep the coverage the old `--ext .ts,.tsx,.js,.jsx` flag gave.
  { files: ["**/*.{js,jsx,ts,tsx}"] },
  ...compat.extends("next/core-web-vitals"),
]

export default eslintConfig
