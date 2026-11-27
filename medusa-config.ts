import { loadEnv, defineConfig } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

const authProviders: {
  resolve: string
  id: string
  options?: Record<string, string>
}[] = [
  {
    resolve: "@medusajs/medusa/auth-emailpass",
    id: "emailpass",
  },
]

const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_TEST || "").trim()
const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_TEST_SECRET || "").trim()
const razorpayProviders = razorpayKeyId && razorpayKeySecret
  ? [
      {
        resolve: "./src/modules/razorpay",
        id: "razorpay",
        options: {
          keyId: razorpayKeyId,
          keySecret: razorpayKeySecret,
          webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
        },
      },
    ]
  : []

const redisUrl = (process.env.REDIS_URL || "").trim()
const redisModules = redisUrl
  ? [
      {
        resolve: "@medusajs/medusa/cache-redis",
        options: { redisUrl },
      },
      {
        resolve: "@medusajs/medusa/event-bus-redis",
        options: { redisUrl },
      },
      {
        resolve: "@medusajs/medusa/workflow-engine-redis",
        options: { redis: { url: redisUrl } },
      },
      {
        resolve: "@medusajs/medusa/locking",
        options: {
          providers: [
            {
              resolve: "@medusajs/medusa/locking-redis",
              id: "locking-redis",
              is_default: true,
              options: { redisUrl },
            },
          ],
        },
      },
      {
        resolve: "@medusajs/medusa/caching",
        options: {
          providers: [
            {
              resolve: "@medusajs/medusa/caching-redis",
              id: "caching-redis",
              is_default: true,
              options: { redisUrl },
            },
          ],
        },
      },
    ]
  : []

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  authProviders.push({
    resolve: "@medusajs/medusa/auth-google",
    id: "google",
    options: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackUrl:
        process.env.GOOGLE_CALLBACK_URL || "http://localhost:3000/auth/google/callback",
    },
  })
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: redisUrl || undefined,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    }
  },
  modules: [
    {
      resolve: "@medusajs/medusa/auth",
      options: {
        providers: authProviders,
      },
    },
    { resolve: "./src/modules/marketplace" },
    { resolve: "./src/modules/commission" },
    { resolve: "./src/modules/seller-ledger" },
    { resolve: "./src/modules/settlement" },
    { resolve: "./src/modules/product-review" },
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: razorpayProviders,
      },
    },
    ...redisModules,
  ],
})
