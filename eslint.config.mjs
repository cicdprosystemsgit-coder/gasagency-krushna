import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Phase 1 item 8 of docs/SECURITY_HARDENING_PLAN.md: the raw (unscoped) Prisma client
// belongs to the data-access layer (src/lib/**), Inngest jobs, prisma/ and scripts/.
const rawPrisma = (message) => ({
  paths: [
    { name: "@/lib/prisma", message },
    { name: "@/generated/prisma", importNames: ["PrismaClient"], message },
  ],
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Client code must never touch the database client.
    files: ["src/components/**", "src/hooks/**", "src/app/**/*Client.tsx"],
    rules: {
      "no-restricted-imports": ["error", rawPrisma(
        "Client components must not import the database client. Call a server action instead.",
      )],
    },
  },
  {
    // Server actions and route handlers: use ctx.db from authorize()/withRouteAuth(), which
    // scopes every query to the caller's agency. A warning (not an error) until the
    // remaining actions/routes are migrated; new code should not add to the count.
    files: ["src/app/**/*.ts", "src/app/**/page.tsx", "src/app/**/layout.tsx"],
    ignores: ["src/app/**/*Client.tsx"],
    rules: {
      "no-restricted-imports": ["warn", rawPrisma(
        "Prefer ctx.db (tenant-scoped) from authorize()/withRouteAuth() over the global prisma client.",
      )],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
