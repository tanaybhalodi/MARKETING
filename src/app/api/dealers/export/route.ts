import * as XLSX from "xlsx";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dealerWhere, filtersFromParams } from "@/lib/dealer-query";
import { getCompanyFilter } from "@/lib/settings";

// Header names match the import's column names, so an export can be edited and imported back.
const HEADERS = ["Customer ID", "Dealer Name", "Alternate Mobile", "City", "Area", "State", "Dealer Type", "Customer Type", "Companies", "Product Categories", "WhatsApp Opt-in", "Opted Out"];

export async function GET(request: Request) {
  await requireUser();
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const where = await dealerWhere(filtersFromParams(sp, await getCompanyFilter()));
  const dealers = await db.dealer.findMany({
    where,
    orderBy: { name: "asc" },
    include: { companies: { include: { company: true } }, categories: { include: { category: true } } },
  });
  const rows = dealers.map((d) => [
    d.mobile,
    d.name,
    d.altMobile ?? "",
    d.city ?? "",
    d.area ?? "",
    d.state ?? "",
    d.dealerType ?? "",
    d.customerType === "EXISTING" ? "Existing" : "Market",
    d.companies.map((c) => c.company.name).join(", "),
    d.categories.map((c) => c.category.name).join(", "),
    d.whatsappOptIn ? "Yes" : "No",
    d.optedOut ? "Yes" : "No",
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  sheet["!cols"] = [14, 36, 16, 16, 18, 12, 14, 14, 40, 30, 14, 10].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Dealers");
  const file: Buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="dealers-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
