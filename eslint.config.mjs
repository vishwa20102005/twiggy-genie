import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

/**
 * ESLint flat config (ESLint 9 + eslint-config-next).
 * `any` is allowed in the legacy agent/UI/tool-argument seams where payloads
 * are genuinely dynamic JSON; everything else follows Next core-web-vitals.
 */
const eslintConfig = [
  ...nextCoreWebVitals,
  {
    ignores: [".next/**", "node_modules/**", "data/**", "eval-results.json"],
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];

export default eslintConfig;
