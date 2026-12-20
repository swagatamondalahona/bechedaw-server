import dns from "dns";
import mongoose from "mongoose";
import { env } from "./env.js";

let connectionPromise = null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!env.mongodbUri) {
    throw new Error(
      "MONGODB_URI is not defined in server/.env. Please configure your MongoDB Atlas URI."
    );
  }

  if (!connectionPromise) {
    const attemptConnect = () =>
      mongoose.connect(env.mongodbUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
      });

    connectionPromise = attemptConnect()
      .catch(async (err) => {
        // Windows / local ISP DNS sometimes refuses SRV queries; fallback to public DNS
        if (
          env.mongodbUri.startsWith("mongodb+srv://") &&
          /querySrv|ECONNREFUSED|ENOTFOUND/i.test(err?.message || "")
        ) {
          dns.setServers(["8.8.8.8", "1.1.1.1"]);
          return attemptConnect();
        }
        throw err;
      })
      .then((conn) => {
        console.log(`MongoDB connected: ${conn.connection.name}`);
        return conn.connection;
      })
      .catch((err) => {
        connectionPromise = null;
        throw err;
      });
  }

  return connectionPromise;
}

export function getNativeDb() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB is not connected yet.");
  }
  return mongoose.connection.db;
}

export function getMongoClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB is not connected yet.");
  }
  return mongoose.connection.getClient();
}
