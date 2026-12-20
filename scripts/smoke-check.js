/**
 * Automated RBAC, Pagination, Aggregation & API Smoke Verification Script
 * Run with: node scripts/smoke-check.js (while server is running on PORT 5000)
 */
const API = process.env.API_URL || "http://localhost:5000";

async function req(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function loginAndGetJwt(email, password) {
  const signInRes = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
    },
    body: JSON.stringify({ email, password }),
  });

  if (!signInRes.ok) {
    throw new Error(`Sign-in failed for ${email}: ${signInRes.status}`);
  }

  const setCookie = signInRes.headers.getSetCookie?.() || [];
  const cookieHeader = setCookie.map((c) => c.split(";")[0]).join("; ");

  const tokenRes = await fetch(`${API}/api/auth/token`, {
    headers: { Cookie: cookieHeader },
  });
  const tokenJson = await tokenRes.json();
  if (!tokenJson?.token) {
    throw new Error(`Failed to fetch JWT for ${email}`);
  }
  return tokenJson.token;
}

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("PASS:", msg);
  }
}

async function main() {
  console.log(`Running smoke checks against ${API}...\n`);

  // 1. Health
  const health = await req("/api/health");
  assert(health.status === 200 && health.data.success, "Health check returns 200");

  // 2. Public listings + pagination (Challenge 2)
  const listingsPage1 = await req("/api/listings?page=1&limit=8&sort=price_asc");
  assert(
    listingsPage1.status === 200 && listingsPage1.data.pagination?.totalPages >= 2,
    `Listings pagination has >= 2 pages (got ${listingsPage1.data.pagination?.totalPages})`
  );

  // 3. Unauthenticated access blocked (Challenge 3)
  const unauthAdmin = await req("/api/analytics/admin");
  assert(unauthAdmin.status === 401, "Unauthenticated /api/analytics/admin returns 401");

  // 4. Sign in all 4 test accounts & verify JWT + RBAC
  const [adminToken, sellerToken, pendingSellerToken, buyerToken] =
    await Promise.all([
      loginAndGetJwt("admin@bechedaw.com", "Admin123"),
      loginAndGetJwt("seller@bechedaw.com", "Seller123"),
      loginAndGetJwt("pending.seller@bechedaw.com", "Seller123"),
      loginAndGetJwt("buyer@bechedaw.com", "Buyer123"),
    ]);

  // Buyer cannot access Admin analytics
  const buyerAdmin = await req("/api/analytics/admin", {
    headers: { Authorization: `Bearer ${buyerToken}` },
  });
  assert(buyerAdmin.status === 403, "Buyer accessing Admin analytics returns 403");

  // Pending seller CANNOT access seller-only APIs
  const pendingSellerCreate = await req("/api/listings", {
    method: "POST",
    headers: { Authorization: `Bearer ${pendingSellerToken}` },
    body: JSON.stringify({
      title: "Blocked Listing",
      description: "Should be rejected for pending seller",
      price: 1000,
      categoryId: "000000000000000000000000",
      condition: "used",
      location: "Dhaka",
      images: ["https://example.com/a.jpg"],
    }),
  });
  assert(
    pendingSellerCreate.status === 403,
    "Pending seller creating listing returns 403"
  );

  // Aggregation analytics for all 3 roles (Challenge 4)
  const [adminAgg, sellerAgg, userAgg] = await Promise.all([
    req("/api/analytics/admin", {
      headers: { Authorization: `Bearer ${adminToken}` },
    }),
    req("/api/analytics/seller", {
      headers: { Authorization: `Bearer ${sellerToken}` },
    }),
    req("/api/analytics/user", {
      headers: { Authorization: `Bearer ${buyerToken}` },
    }),
  ]);
  assert(adminAgg.status === 200 && adminAgg.data.success, "Admin aggregation analytics 200");
  assert(sellerAgg.status === 200 && sellerAgg.data.success, "Seller aggregation analytics 200");
  assert(userAgg.status === 200 && userAgg.data.success, "User aggregation analytics 200");

  // Deleting a category with listings attached must be blocked
  const cats = await req("/api/categories");
  const catWithListings = (cats.data.data || []).find((c) => c.listingCount > 0);
  if (catWithListings) {
    const delCat = await req(`/api/categories/${catWithListings._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(delCat.status === 400, "Deleting category with attached listings returns 400");
  }

  console.log("\nSmoke check completed.");
}

main().catch((err) => {
  console.error("Smoke check crashed:", err);
  process.exit(1);
});
