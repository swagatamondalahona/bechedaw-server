import Stripe from "stripe";
import { env } from "./env.js";

let stripeInstance = null;

export function getStripe() {
  if (!env.stripeSecretKey || env.stripeSecretKey.includes("replace_me")) {
    return null;
  }
  if (!stripeInstance) {
    stripeInstance = new Stripe(env.stripeSecretKey);
  }
  return stripeInstance;
}
