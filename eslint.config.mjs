import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintConfigPrettier from "eslint-config-prettier";
import sonarjs from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // SonarJS recommended rules
  sonarjs.configs.recommended,
  // Global rules for unused variables and code quality
  {
    plugins: {
      unicorn: unicorn,
    },
    rules: {
      // Unused variables
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // ============================================
      // Type Safety & Reliability (SonarQube Issues)
      // ============================================

      // Prevent implicit any (SonarQube S4323, S4328)
      "@typescript-eslint/no-explicit-any": "error",

      // Forbid non-null assertion operator (!) — use type narrowing or guards instead
      "@typescript-eslint/no-non-null-assertion": "error",

      // Consistent type imports (better tree-shaking)
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "inline-type-imports",
        },
      ],

      // Enforce `type` over `interface` — intersection types eliminate all valid reasons for interface
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],

      // Cognitive complexity (like SonarQube)
      "sonarjs/cognitive-complexity": ["error", 15],

      // ============================================
      // Maintainability & Code Quality
      // ============================================

      // Complexity limits
      complexity: ["error", 15],
      "max-depth": ["error", 4],
      "max-params": ["error", 3],

      // LLM context window optimization — files > 300 meaningful lines (non-blank, non-comment)
      // cannot be fully processed by AI tools in a single reasoning pass; they fragment context,
      // reduce completion quality, and degrade refactor safety.
      // When approaching the limit, split along natural seams: sub-component, *.utils.ts,
      // actions.ts + queries.ts split, etc.
      // Counted after stripping blank lines and comments (formatting ≠ logic density).
      "max-lines": [
        "error",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],

      // Prevent unnecessary code
      "prefer-const": "error",
      "no-var": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],

      // Enforce Boolean(value) over !!value — copilot-instructions.md
      "no-implicit-coercion": ["error", { boolean: true }],

      // Prevent dynamic code execution — security-and-owasp.instructions.md
      "no-eval": "error",
      "no-implied-eval": "error",

      // TypeScript readonly rules (require type checking setup - see TypeScript files config below)
      "@typescript-eslint/prefer-readonly": "off",
      "@typescript-eslint/prefer-readonly-parameter-types": "off",

      // Additional SonarJS quality rules
      "sonarjs/no-duplicate-string": ["error", { threshold: 3 }],
      "sonarjs/no-identical-functions": "warn",
      "sonarjs/no-small-switch": "warn",
      "sonarjs/no-nested-conditional": "warn",
      "sonarjs/prefer-immediate-return": "warn",

      // ============================================
      // Rules for issues fixed in this session
      // ============================================

      // Prefer modern array methods
      "prefer-destructuring": [
        "warn",
        {
          array: false, // Allow array[0] - common pattern
          object: true,
        },
      ],

      // Block class declarations outside lib/errors.ts, enum declarations, and other restricted syntax
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSEnumDeclaration",
          message:
            "Never use TypeScript enums. Use string union types instead: type Status = 'active' | 'inactive'",
        },
        {
          selector: "ClassDeclaration",
          message:
            "Never use classes for business logic. Use functions and types. Only lib/errors.ts may define Error subclasses.",
        },
        {
          selector: "ClassExpression",
          message:
            "Never use class expressions. Use functions and types instead.",
        },
      ],

      // ============================================
      // Rules to prevent Sonar issues
      // ============================================

      // Prevent components defined inside components (S6478)
      // Note: This is enforced by sonarjs plugin - no additional ESLint rule needed
      // Best practice: Extract components outside parent or use useMemo/useCallback

      // Prevent negated conditions in ternaries (S7735)
      "sonarjs/prefer-single-boolean-return": "warn",
      "sonarjs/no-inverted-boolean-check": "error",

      // Prefer Number.parseFloat over global parseFloat (S7773) & globalThis over window (S7764)
      "no-restricted-globals": [
        "error",
        {
          name: "parseFloat",
          message: "Use Number.parseFloat() instead of global parseFloat()",
        },
        {
          name: "parseInt",
          message: "Use Number.parseInt() instead of global parseInt()",
        },
        {
          name: "window",
          message:
            "Use globalThis instead of window for cross-platform compatibility",
        },
      ],

      // Require node: prefix for Node.js built-in modules (S7772)
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "fs",
                "path",
                "http",
                "https",
                "crypto",
                "stream",
                "util",
                "os",
                "events",
                "buffer",
                "child_process",
              ],
              message:
                "Import Node.js built-in modules with 'node:' prefix (e.g., 'node:fs' instead of 'fs')",
            },
          ],
          paths: [
            {
              name: "react",
              importNames: ["FC", "FunctionComponent"],
              message:
                "Never use React.FC or React.FunctionComponent. Write function MyComponent({ prop }: { prop: string }) directly.",
            },
          ],
        },
      ],

      // Accessibility: Enforce keyboard handlers on interactive elements (S1082, S6848, S6819)
      // Note: These are primarily caught by Next.js's built-in jsx-a11y rules
      // The following rules are already enabled via eslint-config-next:
      // - jsx-a11y/click-events-have-key-events
      // - jsx-a11y/no-static-element-interactions
      // - jsx-a11y/interactive-supports-focus
      // - jsx-a11y/prefer-tag-over-role (prevents <div role="button">, use <button> instead)

      // Prevent deprecated React APIs (S1874)

      // Prevent unnecessary type assertions (S4325)
      "@typescript-eslint/no-unnecessary-type-assertion": "off", // Requires type-checking setup

      // Ambiguous JSX spacing (S6772)
      // Note: This is a Sonar-specific formatting rule - use Prettier for consistent formatting
      // No direct ESLint equivalent

      // Empty object patterns (S3799)
      "@typescript-eslint/no-empty-object-type": "off", // Too strict for component props

      // Deprecated Recharts Cell component (S1874)
      // Note: This is library-specific and should be handled during library updates
      // Consider using import restrictions if needed

      // Components defined inside components (S6478)
      // Note: Enforced by sonarjs plugin's no-identical-functions rule
      // Best practice: Extract or memoize components

      // Prefer replaceAll over replace with regex (S7781)
      "prefer-named-capture-group": "off", // Not directly related
      // Note: No direct ESLint rule - requires manual code review

      // Prefer .at() over [array.length - index] (S7755)
      "unicorn/prefer-at": "error",

      // Prefer for...of over for(let i=0; ...) indexed loops
      "unicorn/no-for-loop": "error",

      // Prefer .includes() over .indexOf() !== -1
      "unicorn/prefer-includes": "error",

      // Prefer .slice() over .substring() / .substr()
      "unicorn/prefer-string-slice": "error",

      // Prefer globalThis over window (S7764)
      // Note: Already covered by no-restricted-globals above

      // Negated conditions (S7735)
      // Note: Already covered by sonarjs rules above

      // Prefer export from (S7763, S7787)
      // Note: This is a style preference - not critical for functionality
      // Can be enforced via custom rules if needed

      // ============================================
      // SonarQube PR Issues - Required Rules
      // ============================================

      // Mark the props of the component as read-only (TypeScript S6759)
      "sonarjs/prefer-read-only-props": "error",

      // Require explicit return types on exported functions (library code + AI readability)
      // Helps Copilot provide accurate completions without inferring shapes from function bodies.
      // See: typescript-5-es2022.instructions.md § Return Types
      // .tsx files are excluded via override below — React components are exempt (JSX inference).
      "@typescript-eslint/explicit-module-boundary-types": [
        "error",
        {
          allowArgumentsExplicitlyTypedAsAny: false,
          allowDirectConstAssertionInArrowFunctions: true,
          allowHigherOrderFunctions: false,
          allowTypedFunctionExpressions: true,
        },
      ],
    },
  },
  // TypeScript files with type-checking (for @typescript-eslint/no-misused-promises)
  // Spread recommendedTypeChecked configs directly (flat config, no deprecated `extends` inside config objects)
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: ["**/*.ts", "**/*.tsx"],
  })),
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Promise-returning function provided to property where a void return was expected
      "@typescript-eslint/no-misused-promises": [
        "error",
        {
          checksVoidReturn: {
            attributes: true,
            properties: true,
          },
        },
      ],

      // Type-safety rules — zero current violations; enforced at "error" to prevent regressions.
      // Test files override no-unsafe-assignment to "off" (response.json() returns any from DOM types).
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      // Off: produces false positives when type assertions are used for documentation purposes
      // or when the widened type is necessary for downstream inference (e.g. satisfies patterns).
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      // Off: Next.js route segments and server utilities commonly use dynamic template expressions
      // (e.g. `${params.slug}`, `${user.id ?? 'unknown'}`) where the type may include null/undefined.
      // The rule produces high noise against third-party types; tighten per-file when needed.
      "@typescript-eslint/restrict-template-expressions": "off",
      // Off: false positives with router.push(), async Server Action handlers, and RHF's
      // form.handleSubmit(). Enforced manually via code review — see copilot-instructions.md.
      "@typescript-eslint/no-floating-promises": "off",
      // Off: Server Actions and Route Handler exports are declared async for interface consistency
      // even when the current implementation body is synchronous. Requiring await forces
      // unnecessary await expressions or return-wrapping that obscures intent.
      "@typescript-eslint/require-await": "off",
      // Off: triggers on React Testing Library patterns (e.g. `expect(spy).toHaveBeenCalled()`)
      // and on RHF's form.handleSubmit / form.register when extracted to variables.
      "@typescript-eslint/unbound-method": "off",

      // Enforce explicit `export type { Foo }` for type-only exports
      "@typescript-eslint/consistent-type-exports": [
        "error",
        { fixMixedExportsWithInlineTypeSpecifier: true },
      ],
    },
  },
  // lib/errors.ts — the only file permitted to define class declarations (Error subclasses)
  {
    files: ["lib/errors.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
  // React components — explicit return types not required (JSX inference handles them)
  {
    files: ["**/*.tsx"],
    rules: {
      "@typescript-eslint/explicit-module-boundary-types": "off",
    },
  },
  // Disable no-floating-promises for profile-form.tsx to avoid false positive with useActionState
  {
    files: ["app/profile/profile-form.tsx"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "scripts/**",
    "coverage/**",
    "test-results/**",
    ".vercel/**",
    // Standalone Node.js MCP server scripts — not part of the Next.js app bundle
    ".agents/mcp/**",
    // dotenv-codegen package has its own eslint.config.mjs — exclude from root linting
    "packages/env-typegen/**",
    // QA test fixtures, outputs, and scripts — not application code, not linted by root config
    "qa-test/**",
    // Auto-generated by fumadocs-mdx — not authored code, should not be linted
    ".source/**",
  ]),
  // E2E tests and test files - Relaxed rules for testing
  {
    files: [
      "e2e/**/*.ts",
      "e2e/**/*.tsx",
      "tests/**/*.ts",
      "**/*.test.ts",
      "**/*.test.tsx",
      "**/*.mock.ts",
      "**/*.mock.tsx",
      "**/mocks/**/*.ts",
      "e2e/setup/**/*.ts",
    ],
    rules: {
      "react-hooks/rules-of-hooks": "off",
      "max-lines-per-function": "off",
      "max-lines": "off",
      complexity: "off",
      "no-console": "off",
      "@typescript-eslint/no-explicit-any": "error",
      // Allow unsafe assignments in tests: response.json() returns `any` from DOM types
      "@typescript-eslint/no-unsafe-assignment": "off",
      "sonarjs/no-duplicate-string": "off", // Allow duplicate strings in tests for clarity
    },
  },
  // Config and script files
  {
    files: [
      "*.config.ts",
      "*.config.js",
      "*.config.mjs",
      "scripts/**/*.ts",
      "scripts/**/*.js",
    ],
    rules: {
      "no-console": "off",
      // Config files are inherently declarative and long (no logic, only configuration)
      "max-lines": "off",
    },
  },
  // eslint-config-prettier must be last — disables all ESLint rules that Prettier handles,
  // preventing conflicts between ESLint formatting rules and Prettier output.
  eslintConfigPrettier,
]);

export default eslintConfig;
