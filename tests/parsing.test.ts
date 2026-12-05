import { describe, expect, it } from "vitest";
import { parseDate, todayIST } from "@/lib/dates";
import { autoMap, detectHeaderRow, DEALER_FIELDS, OUTSTANDING_FIELDS, suggestCompany } from "@/lib/import-fields";
import { billsInline, billsText, renderMessage, waLink } from "@/lib/messages";
import { formatINR, parseAmount } from "@/lib/money";
import { areaFromName, nameKey } from "@/lib/names";
import { extractMobiles, normalizeMobile } from "@/lib/phone";

describe("mobile numbers", () => {
  it.each([
    ["9825012345", "9825012345"],
    ["+91 98250 12345", "9825012345"],
    ["91-98250-12345", "9825012345"],
    ["098250 12345", "9825012345"],
    ["919800000002", "9825012345".replace(/.*/, "9800000002")],
    [9800000002, "9800000002"],
  ])("normalizes %s", (input, out) => expect(normalizeMobile(input)).toBe(out));

  it.each(["079-20000000", "26000000", "OO1234", "27", "97000000001", "990000000", "SHOPKEEPER", "5825012345", "", null])(
    "rejects %s",
    (input) => expect(normalizeMobile(input)).toBeNull(),
  );

  it("splits cells with two numbers, first one first", () => {
    expect(extractMobiles("6300000008/9100000009")).toEqual(["6300000008", "9100000009"]);
    expect(extractMobiles("9800000003 / 9800000004")).toEqual(["9800000003", "9800000004"]);
    expect(extractMobiles("-")).toEqual([]);
  });
});

describe("amounts", () => {
  it.each([
    ["10001", 10001],
    [176514, 176514],
    ["1,23,456.50", 123456.5],
    ["12,345.00 Dr", 12345],
    ["500 Cr", -500],
    ["(1,000)", -1000],
    ["₹ 2,500", 2500],
    ["Rs. 99.999", 100],
    ["0", 0],
  ])("parses %s", (input, out) => expect(parseAmount(input)).toBe(out));

  it.each(["", "AMOUNT", "-", "12-10-26", null])("rejects %s", (input) => expect(parseAmount(input)).toBeNull());

  it("formats credit balances", () => {
    expect(formatINR(176514)).toBe("₹1,76,514");
    expect(formatINR(-500)).toBe("₹500 Cr");
  });
});

describe("dates", () => {
  const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
  it.each([
    ["02-09-26", "2026-09-02"],
    ["4-12-26", "2026-12-04"],
    ["20-11-2026", "2026-11-20"],
    ["02/09/2026", "2026-09-02"],
    ["1-Apr-26", "2026-04-01"],
    ["2026-09-02", "2026-09-02"],
    ["OLD", null],
    ["ON", null],
    ["31-02-26", null],
  ])("parses %s day-first", (input, out) => expect(iso(parseDate(input))).toBe(out));

  it("knows today's date in India", () => {
    // 20:00 UTC on 4 Dec is already 5 Dec in India.
    expect(iso(todayIST(new Date("2026-12-04T20:00:00Z")))).toBe("2026-12-05");
  });
});

describe("party names", () => {
  it("matches spelling variants from the ledger", () => {
    expect(nameKey("SURAJ TIME HOUSE(GANDHI ROAD)")).toBe(nameKey("Suraj Time House (Gandhi Road)"));
    expect(nameKey("M/s. Shree Ganesh & Co.")).toBe("shreeganeshandco");
    expect(areaFromName("OMKAR ENTERPRISE (CHANDKHEDA)")).toBe("CHANDKHEDA");
    expect(areaFromName("ILU ILU")).toBeNull();
  });

  it("keeps names in Gujarati apart instead of reducing them to nothing", () => {
    expect(nameKey("શ્રી રામ ટ્રેડર્સ")).toBe(nameKey("શ્રી રામ  ટ્રેડર્સ."));
    expect(nameKey("શ્રી રામ ટ્રેડર્સ")).not.toBe(nameKey("શ્રી ગણેશ ટ્રેડર્સ"));
    expect(nameKey("રામ")).not.toBe(nameKey("રમ")); // vowel signs count
    expect(nameKey("Cafe\u0301")).toBe(nameKey("Café"));
    expect(nameKey("- / -")).toBe("");
  });
});

describe("column mapping on the real sheets", () => {
  const map = (headers: string[], fields = DEALER_FIELDS, sample: string[][] = []) => {
    const m = autoMap(headers, sample, fields);
    return Object.fromEntries(Object.entries(m).filter(([, i]) => i >= 0).map(([k, i]) => [k, headers[i]]));
  };

  it("maps the ledger sheet whose party column is titled with the company name", () => {
    const headers = ["AHMEDABAD HOME APPLIANCES", "MOBILE NO.", "BILL NO.", "DATE", "AMOUNT ", "PRODUCT", "SALES MAN", "REMARK", "WHATSPP", "DAYS"];
    const sample = [["OMKAR ENTERPRISE (CHANDKHEDA)", "7400000007", "585", "02-09-26", "10001", "RACKET", "SURESHBHAI K", "CALL", "💬Send Reminder", "94 Days"]];
    expect(map(headers, OUTSTANDING_FIELDS, sample)).toEqual({
      party: "AHMEDABAD HOME APPLIANCES",
      mobile: "MOBILE NO.",
      amount: "AMOUNT ",
      billNo: "BILL NO.",
      billDate: "DATE",
    });
    expect(map(["VK ASSOCIATES", "PHONE", "BILL NO", "DATE", "AMOUNT"], OUTSTANDING_FIELDS, [["MOHAN WATCH (KUDASAN)", "9800000006", "GST-1544", "08-09-26", "13463"]]).mobile).toBe("PHONE");
  });

  it("maps every dealer database layout", () => {
    expect(map(["Branch", "TM", "Dealer Name", "District", "Town", "DHQ/THQ/Rural", "NUMBER", "Number with cc", "FALSE"])).toEqual({
      name: "Dealer Name", mobile: "NUMBER", city: "District", area: "Town", state: "Branch",
    });
    expect(map(["SHOP / FIRM NAME", "CITY", "AREA", "PERSON NAME", "NUMBER", "ADDRESS 1"])).toEqual({
      name: "SHOP / FIRM NAME", mobile: "NUMBER", city: "CITY", area: "AREA",
    });
    expect(map(["SR", "AccountName", "CONTACT PERSON NAME", "Mobile Number", "Address 1", "Address 2", "City Name", "PostalCode"])).toEqual({
      name: "AccountName", mobile: "Mobile Number", city: "City Name",
    });
    expect(map(["", "PARTY NAME", "OWNER NAME", "AREA", "CATEGORY", "PHONE NUMBER"])).toEqual({
      name: "PARTY NAME", mobile: "PHONE NUMBER", area: "AREA", categories: "CATEGORY",
    });
  });

  it("prefers the header saved from the last import", () => {
    const m = autoMap(["Party", "Cell 1", "Cell 2"], [], DEALER_FIELDS, { mobile: "Cell 2" });
    expect(m.mobile).toBe(2);
  });

  it("finds the header row below title rows", () => {
    const rows = [["Ahmedabad Home Appliances"], ["Outstanding as on 05-12-2026"], ["Party Name", "Mobile No.", "Amount"], ["ABC", "9825012345", "100"]];
    expect(detectHeaderRow(rows, OUTSTANDING_FIELDS)).toBe(2);
  });

  it("suggests the company for each ledger sheet", () => {
    const companies = [
      { id: "aha", name: "Ahmedabad Home Appliances", shortName: "AHA" },
      { id: "clock", name: "Ahmedabad Home Appliances (Clock Division)", shortName: "AHA Clock" },
      { id: "vk", name: "VK Associates", shortName: "VK" },
    ];
    expect(suggestCompany(["AHMEDABAD HOME APPLIANCES", "AHA GST"], companies)).toBe("aha");
    expect(suggestCompany(["AHMEDABAD HOME APPLIANCES (CLOCK)", "AHA GSTC"], companies)).toBe("clock");
    expect(suggestCompany(["VK ASSOCIATES", "VK ASSOCIATES"], companies)).toBe("vk");
    expect(suggestCompany(["MODEL", "REPLACEMENT STOCK"], companies)).toBeNull();
  });
});

describe("reminder message", () => {
  const today = new Date(Date.UTC(2026, 11, 5));
  const bills = [
    { billNo: "374", billDate: new Date(Date.UTC(2026, 6, 28)), dueDate: null, amount: 17516 },
    { billNo: "1019", billDate: new Date(Date.UTC(2026, 10, 26)), dueDate: null, amount: 28201 },
  ];

  it("lists bills like the ledger sheet, flagging the old one", () => {
    expect(billsText(bills, today)).toBe(
      "1)\nBill - 374 (🚨OVERDUE)\nDate - 28-07-2026\nAmount - ₹17,516\n\n2)\nBill - 1019\nDate - 26-11-2026\nAmount - ₹28,201",
    );
  });

  it("fills placeholders, keeps unknown ones and drops the gap of an empty bill list", () => {
    const text = renderMessage("Hello {dealer_name},\n\nBills:\n\n{bills}\n\nTotal ₹{amount} {typo}", { dealer_name: "SHUBHAM", bills: "", amount: "45,717" });
    expect(text).toBe("Hello SHUBHAM,\n\nBills:\n\nTotal ₹45,717 {typo}");
  });

  it("keeps the one-line bill list short enough for a template variable", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ billNo: String(1000 + i), billDate: new Date(Date.UTC(2026, 10, 1)), dueDate: null, amount: 12345 }));
    const text = billsInline(many, 120);
    expect(text.length).toBeLessThan(140);
    expect(text).toMatch(/^1000 \(01-11-2026\) ₹12,345; .*; \+\d+ more$/);
  });

  it("builds a click-to-chat link", () => {
    expect(waLink("9800000010", "Hello & ₹10")).toBe("https://wa.me/919800000010?text=Hello%20%26%20%E2%82%B910");
  });
});
