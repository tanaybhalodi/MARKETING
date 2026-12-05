import { describe, expect, it } from "vitest";
import { type ExistingDealer, planDealerImport } from "@/lib/import/plan-dealers";
import { partyKey, planOutstandingImport } from "@/lib/import/plan-outstanding";

const companies = [
  { id: "aha", name: "Ahmedabad Home Appliances", shortName: "AHA" },
  { id: "clock", name: "Ahmedabad Home Appliances (Clock Division)", shortName: "AHA Clock" },
  { id: "vk", name: "VK Associates", shortName: "VK" },
];
const categories = [
  { id: "clock", name: "Clock" },
  { id: "electric", name: "Electric" },
  { id: "led", name: "LED Lighting" },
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
});

describe("outstanding import plan", () => {
  const sheets = [
    { name: "AHA GSTC", companyId: "clock", billWise: true },
    { name: "VK ASSOCIATES", companyId: "vk", billWise: true },
  ];
  const dealers = [
    { id: "mohan", name: "Mohan Watch", mobile: "9800000006" },
    { id: "suraj", name: "Suraj Time House", mobile: "9800000001" },
    { id: "prime", name: "The Classic Time", mobile: "9876543210" },
  ];
  const base = { dealers, aliases: new Map<string, string>(), balances: [] as { dealerId: string; companyId: string; amount: number }[], mode: "full" as const, resolutions: {} };

  it("groups bills per party and keeps each company's balance separate", () => {
    const plan = planOutstandingImport(
      {
        sheets,
        rows: [
          { sheet: "AHA GSTC", row: 3, party: "MOHAN WATCH (KUDASAN)", mobile: "9800000006", billNo: "382", billDate: "19-09-26", amount: "14257" },
          { sheet: "VK ASSOCIATES", row: 3, party: "MOHAN WATCH (KUDASAN)", mobile: "9800000006", billNo: "GST-1544", billDate: "08-09-26", amount: "13463" },
          { sheet: "VK ASSOCIATES", row: 4, party: "MOHAN WATCH (KUDASAN)", mobile: "9800000006", billNo: "GST-1867", billDate: "08-10-26", amount: "6495" },
        ],
      },
      base,
    );
    expect(plan.balances.map((b) => [b.companyId, b.dealerId, b.amount, b.bills.length])).toEqual([
      ["clock", "mohan", 14257, 1],
      ["vk", "mohan", 19958, 2],
    ]);
    expect(plan.balances[1].bills[0]).toMatchObject({ billNo: "GST-1544", billDate: new Date(Date.UTC(2026, 8, 8)) });
    expect(plan.totals).toEqual({ file: 34215, imported: 34215, notImported: 0 });
  });

  it("flags exact duplicate bills but keeps different 'ON' entries", () => {
    const plan = planOutstandingImport(
      {
        sheets,
        rows: [
          { sheet: "VK ASSOCIATES", row: 3, party: "MOHAN WATCH", mobile: "9800000006", billNo: "ON", billDate: "ON", amount: "500" },
          { sheet: "VK ASSOCIATES", row: 4, party: "MOHAN WATCH", mobile: "9800000006", billNo: "ON", billDate: "ON", amount: "700" },
          { sheet: "VK ASSOCIATES", row: 5, party: "MOHAN WATCH", mobile: "9800000006", billNo: "ON", billDate: "ON", amount: "700" },
        ],
      },
      base,
    );
    expect(plan.balances[0].amount).toBe(1200);
    expect(plan.duplicates).toEqual([{ row: { sheet: "VK ASSOCIATES", row: 5 }, partyName: "MOHAN WATCH", reason: "Same bill as row 4" }]);
  });

  it("party-wise sheets list a party once", () => {
    const plan = planOutstandingImport(
      {
        sheets: [{ name: "Sheet1", companyId: "aha", billWise: false }],
        rows: [
          { sheet: "Sheet1", row: 2, party: "Mohan Watch", amount: "1,000.00 Dr" },
          { sheet: "Sheet1", row: 3, party: "MOHAN WATCH", amount: "500" },
        ],
      },
      base,
    );
    expect(plan.balances).toMatchObject([{ dealerId: "mohan", amount: 1000, matchedBy: "name", bills: [] }]);
    expect(plan.duplicates[0].reason).toBe("Party already listed in row 2");
  });

  it("never lumps parties together because their names are not in English letters", () => {
    const plan = planOutstandingImport(
      {
        sheets: [{ name: "Sheet1", companyId: "aha", billWise: false }],
        rows: [
          { sheet: "Sheet1", row: 2, party: "શ્રી રામ ટ્રેડર્સ", amount: "1000" },
          { sheet: "Sheet1", row: 3, party: "શ્રી ગણેશ ટ્રેડર્સ", amount: "500" },
          { sheet: "Sheet1", row: 4, party: "-", amount: "70" },
        ],
      },
      { ...base, dealers: [...dealers, { id: "ganesh", name: "શ્રી ગણેશ ટ્રેડર્સ", mobile: "9800000011" }] },
    );
    expect(plan.balances).toMatchObject([{ dealerId: "ganesh", amount: 500, matchedBy: "name" }]);
    expect(plan.unmatched).toMatchObject([{ partyName: "શ્રી રામ ટ્રેડર્સ", amount: 1000 }]);
    expect(plan.invalid).toMatchObject([{ row: { row: 4 }, reason: "Party name is missing" }]);
  });

  it("creates dealers for unknown parties with a mobile, and leaves the rest unmatched", () => {
    const plan = planOutstandingImport(
      {
        sheets,
        rows: [
          { sheet: "VK ASSOCIATES", row: 7, party: "OMKAR ENTERPRISE (CHANDKHEDA)", mobile: "7400000007", billNo: "585", amount: "10001" },
          { sheet: "VK ASSOCIATES", row: 8, party: "SAMRAT TRADING CO (GANDHI ROAD)", mobile: "OO1234", billNo: "GST-1826", amount: "6270" },
          { sheet: "VK ASSOCIATES", row: 9, party: "ILU ILU", mobile: "", billNo: "1", amount: "100" },
        ],
      },
      { ...base, resolutions: { [partyKey("vk", "ILU ILU")]: { action: "link" as const, dealerId: "suraj" } } },
    );
    expect(plan.balances.map((b) => [b.dealerName, b.matchedBy, b.newDealer?.area ?? null])).toEqual([
      ["OMKAR ENTERPRISE (CHANDKHEDA)", "create", "CHANDKHEDA"],
      ["Suraj Time House", "link", null],
    ]);
    expect(plan.unmatched.map((u) => u.partyName)).toEqual(["SAMRAT TRADING CO (GANDHI ROAD)"]);
    expect(plan.totals.notImported).toBe(6270);
  });

  it("combines parties that share one mobile into one balance", () => {
    const plan = planOutstandingImport(
      {
        sheets,
        rows: [
          { sheet: "VK ASSOCIATES", row: 3, party: "SURAJ TIME HOUSE(GANDHI ROAD)", mobile: "9800000001", billNo: "GST-1978", amount: "45626" },
          { sheet: "VK ASSOCIATES", row: 9, party: "THE CLASSIC TIME (NAVRANGPURA)", mobile: "9800000001", billNo: "GST-2001", amount: "1000" },
        ],
      },
      base,
    );
    expect(plan.balances).toHaveLength(1);
    expect(plan.balances[0]).toMatchObject({ dealerId: "suraj", amount: 46626, partyNames: ["SURAJ TIME HOUSE(GANDHI ROAD)", "THE CLASSIC TIME (NAVRANGPURA)"] });
  });

  it("marks new, changed and unchanged balances, and zeroes paid-up dealers only in full mode", () => {
    const balances = [
      { dealerId: "mohan", companyId: "vk", amount: 19958 },
      { dealerId: "suraj", companyId: "vk", amount: 5000 },
      { dealerId: "prime", companyId: "vk", amount: 800 }, // not in the new sheet: paid
      { dealerId: "prime", companyId: "aha", amount: 900 }, // other company: untouched
    ];
    const input = {
      sheets: [sheets[1]],
      rows: [
        { sheet: "VK ASSOCIATES", row: 3, party: "MOHAN WATCH", mobile: "9800000006", billNo: "1", amount: "19958" },
        { sheet: "VK ASSOCIATES", row: 4, party: "SURAJ", mobile: "9800000001", billNo: "2", amount: "7000" },
        { sheet: "VK ASSOCIATES", row: 5, party: "PRIME", mobile: "", billNo: "3", amount: "" },
        { sheet: "VK ASSOCIATES", row: 6, party: "", mobile: "", billNo: "TOTAL", amount: "3053443" },
      ],
    };
    const full = planOutstandingImport(input, { ...base, balances });
    expect(full.balances.map((b) => [b.dealerId, b.status, b.oldAmount])).toEqual([
      ["mohan", "unchanged", 19958],
      ["suraj", "updated", 5000],
    ]);
    expect(full.zeroed).toEqual([{ companyId: "vk", dealerId: "prime", dealerName: "The Classic Time", oldAmount: 800 }]);
    expect(full.invalid.map((i) => i.reason)).toEqual(["Amount is missing", "Party name is missing"]);
    expect(planOutstandingImport(input, { ...base, balances, mode: "partial" }).zeroed).toEqual([]);
  });

  it("uses a remembered party-name link, and ignores names shared by two dealers", () => {
    const twins = [...dealers, { id: "x1", name: "Gopal Watch", mobile: "9000000001" }, { id: "x2", name: "GOPAL WATCH", mobile: "9000000002" }];
    const plan = planOutstandingImport(
      {
        sheets,
        rows: [
          { sheet: "AHA GSTC", row: 3, party: "TIME PLAZA (RELIEF ROAD)", mobile: "", billNo: "1", amount: "10" },
          { sheet: "AHA GSTC", row: 4, party: "Gopal Watch", mobile: "", billNo: "2", amount: "20" },
        ],
      },
      { ...base, dealers: twins, aliases: new Map([["timeplazareliefroad", "prime"]]) },
    );
    expect(plan.balances.map((b) => [b.dealerId, b.matchedBy])).toEqual([["prime", "alias"]]);
    expect(plan.unmatched.map((u) => u.partyName)).toEqual(["Gopal Watch"]);
  });
});
