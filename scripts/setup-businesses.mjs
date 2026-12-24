// Creates the two known Meesho businesses. Safe to run again: ones that already exist are left alone.
// Other businesses, such as the Flipkart account, are added in the app with "Add business".
import { PrismaClient } from "@prisma/client";

const BUSINESSES = [
  {
    businessName: "Ruhi Enterprise",
    ownerName: "Himmatbhai Dholariya",
    city: "Surat",
    businessGstin: "24AITPD3068N1ZT",
    businessAddress: "Plot No.53, Nilkanth Bungalows-1, Abrama, Valak Bridge, Surat, Gujarat, 395013",
  },
  // Its other details are filled in under Settings.
  { businessName: "Aruhi Traders" },
];

const prisma = new PrismaClient();
try {
  for (const data of BUSINESSES) {
    const { businessName } = data;
    const where = { platform_businessName: { platform: "MEESHO", businessName } };
    const exists = await prisma.business.findUnique({ where });
    if (!exists) await prisma.business.create({ data: { ...data, platform: "MEESHO" } });
    console.log(`${businessName}: ${exists ? "already there" : "created"}`);
  }
} finally {
  await prisma.$disconnect();
}
