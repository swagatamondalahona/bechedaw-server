import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { getAuth } from "../config/auth.js";
import { User } from "../modules/users/user.model.js";
import { Category } from "../modules/categories/category.model.js";
import { Listing } from "../modules/listings/listing.model.js";
import { Order } from "../modules/orders/order.model.js";
import { Payment } from "../modules/payments/payment.model.js";
import { Review } from "../modules/reviews/review.model.js";
import { SellerApplication } from "../modules/sellerApplications/sellerApplication.model.js";

async function ensureUser({
  name,
  email,
  password,
  role,
  sellerStatus = "",
  profileImage = "",
  phone = "",
  address = "",
  businessName = "",
  businessDescription = "",
}) {
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    existing.role = role;
    existing.sellerStatus = sellerStatus;
    existing.businessName = businessName || existing.businessName;
    existing.businessDescription =
      businessDescription || existing.businessDescription;
    if (profileImage) {
      existing.profileImage = profileImage;
      existing.image = profileImage;
    }
    if (phone) existing.phone = phone;
    if (address) existing.address = address;
    await existing.save();
    return existing;
  }

  const auth = getAuth();
  await auth.api.signUpEmail({
    body: {
      name,
      email,
      password,
      role: role === "seller" ? "seller" : "user",
      profileImage,
      phone,
      address,
      businessName,
      businessDescription,
    },
  });

  const created = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    {
      $set: {
        role,
        sellerStatus,
        profileImage,
        image: profileImage,
        phone,
        address,
        businessName,
        businessDescription,
        isBanned: false,
      },
    },
    { new: true }
  );

  return created;
}

const CATEGORIES = [
  {
    name: "Electronics",
    description: "Smartphones, laptops, cameras, audio gear, and gaming consoles.",
    image:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Furniture",
    description: "Sofas, ergonomic desks, dining tables, and home decor.",
    image:
      "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Vehicles",
    description: "Pre-owned bicycles, scooters, motorcycles, and car accessories.",
    image:
      "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Books",
    description: "Academic textbooks, novels, tech books, and collector editions.",
    image:
      "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Fashion",
    description: "Watches, jackets, sneakers, leather bags, and ethnic wear.",
    image:
      "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Home Appliances",
    description: "Coffee makers, air fryers, microwaves, and kitchen essentials.",
    image:
      "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=800&q=80",
  },
];

async function runSeed() {
  await connectDB();
  console.log("Seeding Bechedaw.com database...");

  const admin = await ensureUser({
    name: "Bechedaw Admin",
    email: "admin@bechedaw.com",
    password: "Admin123",
    role: "admin",
    profileImage:
      "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=300&q=80",
    phone: "+8801711000001",
    address: "Gulshan-2, Dhaka",
  });

  const seller1 = await ensureUser({
    name: "Rafiqul Islam",
    email: "seller@bechedaw.com",
    password: "Seller123",
    role: "seller",
    sellerStatus: "approved",
    businessName: "Dhaka Verified Tech & Gear",
    businessDescription:
      "Curated pre-owned electronics, laptops, and gadgets inspected before listing.",
    profileImage:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80",
    phone: "+8801711223344",
    address: "Dhanmondi, Dhaka",
  });

  const seller2 = await ensureUser({
    name: "Nusrat Jahan",
    email: "seller2@bechedaw.com",
    password: "Seller123",
    role: "seller",
    sellerStatus: "approved",
    businessName: "Chattogram Living & Crafts",
    businessDescription:
      "Quality pre-loved furniture, home appliances, books, and lifestyle pieces.",
    profileImage:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80",
    phone: "+8801819334455",
    address: "Agrabad, Chattogram",
  });

  const pendingSeller = await ensureUser({
    name: "Tanvir Ahmed",
    email: "pending.seller@bechedaw.com",
    password: "Seller123",
    role: "seller",
    sellerStatus: "pending",
    businessName: "Sylhet Vintage Finds",
    businessDescription:
      "Pre-owned watches, vintage cameras, and collector books from Sylhet.",
    profileImage:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80",
    phone: "+8801911556677",
    address: "Zindabazar, Sylhet",
  });

  const buyer = await ensureUser({
    name: "Farhana Akter",
    email: "buyer@bechedaw.com",
    password: "Buyer123",
    role: "user",
    profileImage:
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=300&q=80",
    phone: "+8801611889900",
    address: "Uttara Sector 7, Dhaka",
  });

  // Ensure seller applications exist for auditability
  const appSeeds = [
    {
      userId: seller1._id,
      businessName: seller1.businessName,
      businessDescription: seller1.businessDescription,
      nidOrDocument:
        "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80",
      status: "approved",
      reviewedBy: admin._id,
      reviewedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20),
    },
    {
      userId: seller2._id,
      businessName: seller2.businessName,
      businessDescription: seller2.businessDescription,
      nidOrDocument:
        "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80",
      status: "approved",
      reviewedBy: admin._id,
      reviewedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 15),
    },
    {
      userId: pendingSeller._id,
      businessName: pendingSeller.businessName,
      businessDescription: pendingSeller.businessDescription,
      nidOrDocument:
        "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80",
      status: "pending",
    },
  ];

  for (const appSeed of appSeeds) {
    await SellerApplication.findOneAndUpdate(
      { userId: appSeed.userId },
      { $set: appSeed },
      { upsert: true, new: true }
    );
  }

  // Upsert Categories
  const categoryMap = new Map();
  for (const cat of CATEGORIES) {
    const doc = await Category.findOneAndUpdate(
      { name: cat.name },
      { $setOnInsert: { ...cat, isActive: true } },
      { upsert: true, new: true }
    );
    categoryMap.set(cat.name, doc._id);
  }

  // Seed 16 realistic listings across categories & locations (guarantees 2+ pages of pagination)
  const existingListingsCount = await Listing.countDocuments();
  let createdListings = [];

  if (existingListingsCount === 0) {
    const listingData = [
      {
        title: "iPhone 13 128GB Midnight - Battery 89%",
        description:
          "Gently used iPhone 13 128GB in Midnight color. Original display, True Tone and Face ID working flawlessly. Comes with original box and USB-C to Lightning cable.",
        images: [
          "https://images.unsplash.com/photo-1632661674596-df8be070a5c5?auto=format&fit=crop&w=900&q=80",
          "https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=900&q=80",
        ],
        price: 28500,
        categoryId: categoryMap.get("Electronics"),
        condition: "used",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: true,
        views: 184,
      },
      {
        title: "MacBook Air M1 8GB/256GB Space Gray",
        description:
          "Clean MacBook Air M1 with 92% battery health and only 95 charge cycles. Zero dents or dead pixels. Ideal for developers and university students.",
        images: [
          "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80",
        ],
        price: 68000,
        categoryId: categoryMap.get("Electronics"),
        condition: "like-new",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: true,
        views: 241,
      },
      {
        title: "Sony WH-1000XM4 Noise Cancelling Headphones",
        description:
          "Refurbished Sony XM4 over-ear wireless headphones with fresh ear pads, carrying case, and airplane adapter. Crisp bass and 30-hour battery.",
        images: [
          "https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?auto=format&fit=crop&w=900&q=80",
        ],
        price: 16500,
        categoryId: categoryMap.get("Electronics"),
        condition: "refurbished",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: true,
        views: 132,
      },
      {
        title: "Scandinavian Teak Wood 3-Seater Sofa",
        description:
          "Solid Chittagong teak frame 3-seater sofa with washable oatmeal linen cushions. Used for 10 months in a smoke-free apartment.",
        images: [
          "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=900&q=80",
        ],
        price: 24000,
        categoryId: categoryMap.get("Furniture"),
        condition: "like-new",
        location: "Chattogram",
        sellerId: seller2._id,
        status: "active",
        isFeatured: true,
        views: 118,
      },
      {
        title: "Ergonomic Mesh Study & Work Chair",
        description:
          "Adjustable lumbar support, breathable mesh back, smooth hydraulic lift, and headrest. Perfect for remote work setups.",
        images: [
          "https://images.unsplash.com/photo-1580480055273-228ff5388ef8?auto=format&fit=crop&w=900&q=80",
        ],
        price: 9500,
        categoryId: categoryMap.get("Furniture"),
        condition: "used",
        location: "Dhaka",
        sellerId: seller2._id,
        status: "active",
        isFeatured: false,
        views: 87,
      },
      {
        title: "Giant Escape 3 Hybrid Commuter Bicycle",
        description:
          "Lightweight aluminum frame hybrid bicycle with Shimano 21-speed gears, freshly tuned brakes, and rear mudguard. Smooth city ride.",
        images: [
          "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=900&q=80",
        ],
        price: 22500,
        categoryId: categoryMap.get("Vehicles"),
        condition: "used",
        location: "Sylhet",
        sellerId: seller1._id,
        status: "active",
        isFeatured: true,
        views: 159,
      },
      {
        title: "Canon EOS M50 Mark II Mirrorless Kit (15-45mm)",
        description:
          "Low shutter count (under 4,500) mirrorless camera for photography and 4K vlogging. Includes 2 batteries, charger, and camera strap.",
        images: [
          "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80",
        ],
        price: 54000,
        categoryId: categoryMap.get("Electronics"),
        condition: "like-new",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: false,
        views: 112,
      },
      {
        title: "Software Engineering Classics 5-Book Bundle",
        description:
          "Includes Clean Code, Designing Data-Intensive Applications, Pragmatic Programmer, Refactoring, and System Design Interview. Hardly marked.",
        images: [
          "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=900&q=80",
        ],
        price: 3800,
        categoryId: categoryMap.get("Books"),
        condition: "like-new",
        location: "Rajshahi",
        sellerId: seller2._id,
        status: "active",
        isFeatured: false,
        views: 94,
      },
      {
        title: "DeLonghi Dedica Espresso Coffee Machine",
        description:
          "Slim stainless steel espresso maker with milk frother wand. Descaled regularly and includes tamper and 2 filter baskets.",
        images: [
          "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=900&q=80",
        ],
        price: 18500,
        categoryId: categoryMap.get("Home Appliances"),
        condition: "refurbished",
        location: "Chattogram",
        sellerId: seller2._id,
        status: "active",
        isFeatured: true,
        views: 145,
      },
      {
        title: "Seiko 5 Automatic Stainless Steel Watch",
        description:
          "Classic Japanese automatic wristwatch with exhibition case back and extra links. Keeps accurate time with minor bezel wear.",
        images: [
          "https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80",
        ],
        price: 11200,
        categoryId: categoryMap.get("Fashion"),
        condition: "used",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: false,
        views: 103,
      },
      {
        title: "Philips Essential Digital Air Fryer 4.1L",
        description:
          "Rapid Air technology digital air fryer in excellent working condition. Easy-clean non-stick basket, barely used for 3 months.",
        images: [
          "https://images.unsplash.com/photo-1585515320310-259814833e62?auto=format&fit=crop&w=900&q=80",
        ],
        price: 8200,
        categoryId: categoryMap.get("Home Appliances"),
        condition: "like-new",
        location: "Khulna",
        sellerId: seller2._id,
        status: "active",
        isFeatured: false,
        views: 76,
      },
      {
        title: "Solid Oak Minimalist Study Desk (120cm)",
        description:
          "Sturdy 120x60cm oak wood desk with cable management tray and matte steel legs. Easy to disassemble for transport.",
        images: [
          "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=900&q=80",
        ],
        price: 12500,
        categoryId: categoryMap.get("Furniture"),
        condition: "used",
        location: "Dhaka",
        sellerId: seller2._id,
        status: "active",
        isFeatured: false,
        views: 68,
      },
      {
        title: "Nike Air Force 1 Low White (EU 42) - Box Fresh",
        description:
          "Unworn gift pair with original box and tags. Authentic crisp white leather sneaker.",
        images: [
          "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=80",
        ],
        price: 7800,
        categoryId: categoryMap.get("Fashion"),
        condition: "new",
        location: "Chattogram",
        sellerId: seller2._id,
        status: "active",
        isFeatured: false,
        views: 121,
      },
      {
        title: "iPad Air 4th Gen 64GB Wi-Fi + Apple Pencil 2",
        description:
          "Sky Blue iPad Air with magnetic folio case and authentic Apple Pencil 2nd gen. Paperlike screen protector applied since day one.",
        images: [
          "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=900&q=80",
        ],
        price: 42000,
        categoryId: categoryMap.get("Electronics"),
        condition: "used",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "active",
        isFeatured: false,
        views: 134,
      },
      {
        title: "Keychron K2 V2 Mechanical Keyboard (Brown Switch)",
        description:
          "Wireless Bluetooth mechanical keyboard with white backlight and Mac/Windows keycaps. Pending moderator verification.",
        images: [
          "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80",
        ],
        price: 6900,
        categoryId: categoryMap.get("Electronics"),
        condition: "like-new",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "pending",
        isFeatured: false,
        views: 0,
      },
      {
        title: "Vintage Leather Messenger Laptop Bag",
        description:
          "Handcrafted full-grain brown leather bag fitting up to 15-inch laptops. Already sold to showcase completed order history and verified review.",
        images: [
          "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=80",
        ],
        price: 5500,
        categoryId: categoryMap.get("Fashion"),
        condition: "like-new",
        location: "Dhaka",
        sellerId: seller1._id,
        status: "sold",
        isFeatured: false,
        views: 92,
      },
    ];

    createdListings = await Listing.insertMany(listingData);

    // Add 2 items to Buyer's wishlist
    await User.findByIdAndUpdate(buyer._id, {
      $set: { wishlist: [createdListings[0]._id, createdListings[3]._id] },
    });

    // Seed a completed delivered order + paid payment + verified review for testimonials & analytics
    const soldListing = createdListings[createdListings.length - 1];
    const pastDate = new Date(Date.now() - 1000 * 60 * 60 * 24 * 12);

    const sampleOrder = await Order.create({
      buyerId: buyer._id,
      sellerId: seller1._id,
      listingId: soldListing._id,
      listingSnapshot: {
        title: soldListing.title,
        image: soldListing.images[0],
        price: soldListing.price,
        condition: soldListing.condition,
        location: soldListing.location,
      },
      amount: soldListing.price,
      status: "delivered",
      paymentStatus: "paid",
      shippingAddress: {
        fullName: buyer.name,
        phone: buyer.phone,
        street: "House 14, Road 9, Sector 7",
        city: "Dhaka",
        postalCode: "1230",
        notes: "Call before delivery",
      },
      timeline: [
        { status: "pending", note: "Order placed.", at: pastDate },
        {
          status: "confirmed",
          note: "Payment verified via Stripe.",
          at: new Date(pastDate.getTime() + 600000),
        },
        {
          status: "shipped",
          note: "Seller shipped via Pathao Parcel.",
          at: new Date(pastDate.getTime() + 86400000),
        },
        {
          status: "delivered",
          note: "Buyer confirmed delivery.",
          at: new Date(pastDate.getTime() + 172800000),
        },
      ],
      createdAt: pastDate,
    });

    await Payment.create({
      orderId: sampleOrder._id,
      buyerId: buyer._id,
      sellerId: seller1._id,
      transactionId: "BCH-SEED-9001A",
      amount: sampleOrder.amount,
      method: "stripe",
      status: "paid",
      gatewayResponse: { seeded: true, currency: "bdt" },
      createdAt: pastDate,
    });

    await Review.create({
      orderId: sampleOrder._id,
      reviewerId: buyer._id,
      sellerId: seller1._id,
      listingId: soldListing._id,
      rating: 5,
      comment:
        "Exactly as described! Fast delivery in Dhaka and super smooth checkout on Bechedaw.com. Highly recommend this verified seller.",
      createdAt: new Date(pastDate.getTime() + 200000000),
    });
  }

  console.log("Seed completed successfully!");
  console.log("Test Credentials:");
  console.log("  Admin:          admin@bechedaw.com / Admin123");
  console.log("  Approved Seller: seller@bechedaw.com / Seller123");
  console.log("  Pending Seller: pending.seller@bechedaw.com / Seller123");
  console.log("  Buyer (User):   buyer@bechedaw.com / Buyer123");

  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
