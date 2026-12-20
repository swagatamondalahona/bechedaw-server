import mongoose from "mongoose";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { env } from "./env.js";
import { getNativeDb } from "./db.js";
import { SellerApplication } from "../modules/sellerApplications/sellerApplication.model.js";

let authInstance = null;

export function getAuth() {
  if (authInstance) return authInstance;

  const db = getNativeDb();

  const socialProviders = {};
  if (env.googleClientId && env.googleClientSecret) {
    socialProviders.google = {
      clientId: env.googleClientId,
      clientSecret: env.googleClientSecret,
    };
  }

  authInstance = betterAuth({
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: [...env.trustedOrigins, env.betterAuthUrl],
    database: mongodbAdapter(db),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders,
    user: {
      modelName: "users",
      additionalFields: {
        profileImage: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        address: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: true,
        },
        sellerStatus: {
          type: "string",
          required: false,
          defaultValue: "",
          input: false,
        },
        businessName: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        businessDescription: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        isBanned: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
    },
    advanced: {
      useSecureCookies: env.isProd,
      defaultCookieAttributes: {
        sameSite: "lax",
        secure: env.isProd,
        httpOnly: true,
      },
    },
    plugins: [
      jwt({
        jwt: {
          expirationTime: "7d",
          definePayload: ({ user }) => ({
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role || "user",
            sellerStatus: user.sellerStatus || "",
          }),
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const password = ctx.body?.password || "";
          if (
            password.length < 6 ||
            !/[A-Z]/.test(password) ||
            !/[a-z]/.test(password)
          ) {
            throw new APIError("BAD_REQUEST", {
              message:
                "Password must be at least 6 characters and include at least one uppercase and one lowercase letter.",
            });
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            // Strictly prevent self-assigning admin or pre-approved seller roles
            const wantsSeller = user.role === "seller";
            const safeRole = wantsSeller ? "seller" : "user";
            const safeSellerStatus = wantsSeller ? "pending" : "";
            const avatar = user.profileImage || user.image || "";

            return {
              data: {
                ...user,
                role: safeRole,
                sellerStatus: safeSellerStatus,
                profileImage: avatar,
                image: avatar,
                isBanned: false,
                wishlist: [],
              },
            };
          },
          after: async (user) => {
            // Auto-create a pending sellerApplication if registered as a Seller
            if (user.role === "seller") {
              try {
                const existing = await SellerApplication.findOne({
                  userId: user.id,
                  status: "pending",
                });
                if (!existing) {
                  await SellerApplication.create({
                    userId: user.id,
                    businessName: user.businessName || `${user.name}'s Store`,
                    businessDescription:
                      user.businessDescription ||
                      "Community pre-owned seller registered on Bechedaw.com",
                    nidOrDocument: "",
                    status: "pending",
                  });
                }
              } catch (err) {
                console.error("Failed to create initial seller application:", err.message);
              }
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const orQuery = [{ id: session.userId }];
            if (mongoose.Types.ObjectId.isValid(session.userId)) {
              orQuery.push({ _id: new mongoose.Types.ObjectId(session.userId) });
            }
            const userDoc = await db.collection("users").findOne({ $or: orQuery });
            if (userDoc?.isBanned) {
              throw new APIError("FORBIDDEN", {
                message:
                  "Your account has been suspended by an administrator. Contact support for assistance.",
              });
            }
            return { data: session };
          },
        },
      },
    },
  });

  return authInstance;
}
