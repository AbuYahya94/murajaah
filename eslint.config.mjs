import vitals from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  ...vitals,
  ...ts,
  { ignores: [".next/**", "node_modules/**", ".cache/**", "next-env.d.ts", ".open-next/**", ".wrangler/**", "cloudflare-env.d.ts"] },
];

export default config;
