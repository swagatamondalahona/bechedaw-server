import { createLocalJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { getAuth } from "../config/auth.js";
import { User } from "../modules/users/user.model.js";

let cachedJWKS = null;
let lastJwksFetch = 0;
const JWKS_TTL_MS = 5 * 60 * 1000;

async function getJwksResolver(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJWKS && now - lastJwksFetch < JWKS_TTL_MS) {
    return cachedJWKS;
  }

  const auth = getAuth();
  const jwks = await auth.api.getJwks();
  cachedJWKS = createLocalJWKSet(jwks);
  lastJwksFetch = now;
  return cachedJWKS;
}

async function resolveUserFromPayload(payload) {
  const userId = payload?.sub || payload?.id;
  if (!userId) return null;

  const query = mongoose.Types.ObjectId.isValid(userId)
    ? { _id: new mongoose.Types.ObjectId(userId) }
    : { email: payload.email };

  const user = await User.findOne(query).lean();
  if (!user) return null;

  return {
    ...user,
    id: user._id.toString(),
    profileImage: user.profileImage || user.image || "",
  };
}

async function verifyTokenString(token) {
  let jwks = await getJwksResolver(false);
  try {
    const { payload } = await jwtVerify(token, jwks);
    return payload;
  } catch (err) {
    if (err?.code === "ERR_JWKS_NO_MATCHING_KEY") {
      jwks = await getJwksResolver(true);
      const { payload } = await jwtVerify(token, jwks);
      return payload;
    }
    throw err;
  }
}

export async function verifyJWT(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    let user = null;

    if (token) {
      const payload = await verifyTokenString(token);
      user = await resolveUserFromPayload(payload);
    } else {
      // Fallback to BetterAuth session cookie for direct browser requests
      const auth = getAuth();
      const session = await auth.api.getSession({ headers: req.headers });
      if (session?.user?.id) {
        user = await resolveUserFromPayload({
          sub: session.user.id,
          email: session.user.email,
        });
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in to continue.",
      });
    }

    if (user.isBanned) {
      return res.status(403).json({
        success: false,
        message: "Your account has been suspended by an administrator.",
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (token) {
      const payload = await verifyTokenString(token);
      const user = await resolveUserFromPayload(payload);
      if (user && !user.isBanned) {
        req.user = user;
      }
    }
  } catch {
    // Ignore invalid optional tokens
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access this resource.",
      });
    }

    next();
  };
}

export function requireApprovedSeller(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  if (req.user.role === "admin") {
    return next();
  }

  if (req.user.role !== "seller") {
    return res.status(403).json({
      success: false,
      message: "Seller account required to perform this action.",
    });
  }

  if (req.user.sellerStatus !== "approved") {
    return res.status(403).json({
      success: false,
      message:
        req.user.sellerStatus === "rejected"
          ? "Your seller application was rejected. You cannot access seller tools."
          : "Your seller account is pending admin approval. You cannot create listings or access seller tools yet.",
    });
  }

  next();
}
