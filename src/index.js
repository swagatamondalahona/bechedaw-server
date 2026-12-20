import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";

async function startServer() {
  try {
    if (env.mongodbUri) {
      await connectDB();
    } else {
      console.warn(
        "[Warning] MONGODB_URI is empty. Add your MongoDB URI to server/.env to enable database & auth."
      );
    }

    if (!process.env.VERCEL) {
      app.listen(env.port, () => {
        console.log(`Bechedaw.com API running on http://localhost:${env.port}`);
      });
    }
  } catch (err) {
    console.error("Failed to start server:", err.message);
    if (!process.env.VERCEL) {
      process.exit(1);
    }
  }
}

startServer();

export default app;
