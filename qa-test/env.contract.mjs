import { defineContract } from "@xlameiro/env-typegen";

export default defineContract({
  vars: [
    { name: "DATABASE_URL", expectedType: "url", required: true },
    { name: "DATABASE_READONLY_URL", expectedType: "url", required: false },
    { name: "DATABASE_POOL_SIZE", expectedType: "number", required: false },
    { name: "PORT", expectedType: "number", required: true },
    { name: "NODE_ENV", expectedType: "string", required: true },
    { name: "DEBUG", expectedType: "boolean", required: false },
    { name: "LOG_LEVEL", expectedType: "string", required: false },
    { name: "AUTH_SECRET", expectedType: "string", required: true },
    { name: "AUTH_TOKEN_EXPIRY", expectedType: "number", required: false },
    { name: "STRIPE_SECRET_KEY", expectedType: "string", required: true },
    { name: "STRIPE_WEBHOOK_SECRET", expectedType: "string", required: false },
    { name: "NEXT_PUBLIC_APP_URL", expectedType: "url", required: true },
    { name: "NEXT_PUBLIC_API_URL", expectedType: "url", required: true },
    {
      name: "NEXT_PUBLIC_ANALYTICS_ID",
      expectedType: "string",
      required: false,
    },
    {
      name: "NEXT_PUBLIC_FEATURE_FLAGS",
      expectedType: "string",
      required: false,
    },
    { name: "ENABLE_ANALYTICS", expectedType: "boolean", required: false },
    {
      name: "ENABLE_MAINTENANCE_MODE",
      expectedType: "boolean",
      required: false,
    },
    { name: "ENABLE_BETA_FEATURES", expectedType: "boolean", required: false },
    { name: "APP_VERSION", expectedType: "string", required: false },
    { name: "ALLOWED_ORIGINS", expectedType: "string", required: false },
    { name: "MAX_UPLOAD_SIZE", expectedType: "number", required: false },
  ],
});
