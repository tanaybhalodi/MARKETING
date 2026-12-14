import { describe, expect, it } from "vitest";
import { type ExistingDealer, planDealerImport } from "@/lib/import/plan-dealers";

const companies = [
  { id: "aha", name: "Ahmedabad Home Appliances", shortName: "AHA" },
  { id: "clock", name: "Ahmedabad Home Appliances (Clock Division)", shortName: "AHA Clock" },
  { id: "vk", name: "VK Associates", shortName: "VK" },
];
const categories = [
  { id: "led", name: "LED" },
  { id: "home", name: "Home" },
  { id: "electric", name: "Electric" },
  { id: "clock", name: "Clock" },
];

describe("dealer import plan", () => {
  const sheets = [
    { name: "ELECTRIC", customerType: "MARKET" as const, companyIds: [], categoryIds: ["electric"], optIn: false },
    { name: "Clock Scheme Dealer", customerType: "EXISTING" as const, companyIds: ["clock"], categoryIds: ["clock"], optIn: false },
  ];
  const existing = (over: Partial<ExistingDealer> = {}): Map<string, ExistingDealer> =>
    new Map([["9800000001", { id: "d1", mobile: "9800000001", name: "Suraj Time House", altMobile: null, city: null, area: "GANDHI ROAD", state: null, dealerType: null, customerType: "MARKET", whatsappOptIn: false, companyIds: [], categoryIds: [], ...over }]]);
  const ctx = (mode: "fill" | "overwrite" | "skip", ex = existing()) => ({ existing: ex, companies, categories, mode });

  it("merges a dealer listed on two sheets, keeping both categories, and prefers 'existing'", () => {
    const plan = planDealerImport(
      {
        sheets,
        rows: [
          { sheet: "ELECTRIC", row: 2, name: "Nirmal Enterprise", mobile: "9800000002", city: "Ahmedabad" },
          { sheet: "Clock Scheme Dealer", row: 5, name: "NIRMAL ENTERPRISE", mobile: "919800000002 / 9427012345", area: "Char Rasta" },
        ],
      },
      ctx("fill", new Map()),
    );
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0]).toMatchObject({
      mobile: "9800000002",
      name: "Nirmal Enterprise",
      city: "Ahmedabad",
      area: "Char Rasta",
      altMobile: "9427012345", // the first row had none, so the second row's extra number fills the gap
      customerType: "EXISTING",
      categoryIds: ["electric", "clock"],
      companyIds: ["clock"],
    });
    expect(plan.duplicates).toEqual([{ row: { sheet: "Clock Scheme Dealer", row: 5 }, name: "NIRMAL ENTERPRISE", mobile: "9800000002", mergedInto: { sheet: "ELECTRIC", row: 2 } }]);
  });

  it("keeps the second number of a cell as the alternate mobile", () => {
    const plan = planDealerImport({ sheets, rows: [{ sheet: "ELECTRIC", row: 2, name: "A", mobile: "9800000003 / 9800000004" }] }, ctx("fill", new Map()));
    expect(plan.creates[0]).toMatchObject({ mobile: "9800000003", altMobile: "9800000004" });
  });

  it("reports rows it cannot import", () => {
    const plan = planDealerImport(
      {
        sheets,
        rows: [
          { sheet: "ELECTRIC", row: 3, name: "", mobile: "9800000002" },
          { sheet: "ELECTRIC", row: 4, name: "Landline Shop", mobile: "26000000" },
          { sheet: "ELECTRIC", row: 5, name: "Rout 1 MONDAY (RAMESH)", mobile: "" },
        ],
      },
      ctx("fill", new Map()),
    );
    expect(plan.invalid.map((i) => i.reason)).toEqual(["Name is missing", "Not a valid Indian mobile number", "Mobile number is missing"]);
  });

  it("fill mode only fills empty fields, adds links, and upgrades market to existing", () => {
    const plan = planDealerImport(
      { sheets, rows: [{ sheet: "Clock Scheme Dealer", row: 3, name: "SURAJ TIME HOUSE (GANDHI ROAD)", mobile: "9800000001", city: "AHMEDABAD", area: "Relief Road" }] },
      ctx("fill"),
    );
    expect(plan.updates).toHaveLength(1);
    const u = plan.updates[0];
    expect(u.data).toEqual({ city: "AHMEDABAD", customerType: "EXISTING" });
    expect(u.addCompanyIds).toEqual(["clock"]);
    expect(u.addCategoryIds).toEqual(["clock"]);
    expect(u.changes.map((c) => `${c.label}: ${c.from} → ${c.to}`)).toEqual(["City: — → AHMEDABAD", "Customer type: MARKET → EXISTING"]);
  });

  it("fill mode never turns an existing dealer into a market dealer", () => {
    const plan = planDealerImport({ sheets, rows: [{ sheet: "ELECTRIC", row: 2, name: "Suraj", mobile: "9800000001" }] }, ctx("fill", existing({ customerType: "EXISTING", categoryIds: ["electric"] })));
    expect(plan.updates).toHaveLength(0);
    expect(plan.unchanged).toHaveLength(1);
  });

  it("overwrite mode replaces values; skip mode leaves existing dealers alone", () => {
    const rows = [{ sheet: "ELECTRIC", row: 2, name: "Suraj Time House (Gandhi Rd)", mobile: "9800000001", area: "Relief Road" }];
    expect(planDealerImport({ sheets, rows }, ctx("overwrite")).updates[0].data).toEqual({ name: "Suraj Time House (Gandhi Rd)", area: "Relief Road" });
    const skipped = planDealerImport({ sheets, rows }, ctx("skip"));
    expect(skipped.updates).toHaveLength(0);
    expect(skipped.unchanged).toHaveLength(1);
  });

  it("reads company and category columns, including short and partial names", () => {
    const plan = planDealerImport(
      { sheets, rows: [{ sheet: "ELECTRIC", row: 2, name: "B", mobile: "9800000005", companies: "VK, AHA Clock", categories: "LED / Clock / Stationery" }] },
      ctx("fill", new Map()),
    );
    expect(plan.creates[0].companyIds).toEqual(["vk", "clock"]);
    expect(plan.creates[0].categoryIds).toEqual(["electric", "led", "clock"]);
    expect(plan.unknownNames).toEqual(["Stationery"]);
  });

  it("reads the old category names from earlier sheets as the four new ones", () => {
    const plan = planDealerImport(
      { sheets, rows: [{ sheet: "ELECTRIC", row: 2, name: "B", mobile: "9800000005", categories: "LED Lighting, Home Appliances, Power Strip, Wall Clock" }] },
      ctx("fill", new Map()),
    );
    expect(plan.creates[0].categoryIds.sort()).toEqual(["clock", "electric", "home", "led"]);
    expect(plan.unknownNames).toEqual([]);
  });
});
