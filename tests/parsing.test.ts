import { describe, expect, it } from "vitest";
import { autoMap, detectHeaderRow, DEALER_FIELDS } from "@/lib/import-fields";
import { renderMessage, waLink } from "@/lib/messages";
import { nameKey } from "@/lib/names";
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

describe("party names", () => {
  it("matches spelling variants of a name", () => {
    expect(nameKey("SURAJ TIME HOUSE(GANDHI ROAD)")).toBe(nameKey("Suraj Time House (Gandhi Road)"));
    expect(nameKey("M/s. Shree Ganesh & Co.")).toBe("shreeganeshandco");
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
    const rows = [["Ahmedabad Home Appliances"], ["Dealer list 2026"], ["Party Name", "Mobile No.", "City"], ["ABC", "9825012345", "Ahmedabad"]];
    expect(detectHeaderRow(rows, DEALER_FIELDS)).toBe(2);
  });

});

describe("messages", () => {
  it("fills placeholders, keeps unknown ones and drops the gap of an empty value", () => {
    const text = renderMessage("Hello {dealer_name},\n\n{note}\n\nNew stock in {city} {typo}", { dealer_name: "SHUBHAM", note: "", city: "Ahmedabad" });
    expect(text).toBe("Hello SHUBHAM,\n\nNew stock in Ahmedabad {typo}");
  });

  it("builds a click-to-chat link", () => {
    expect(waLink("9800000010", "Hello & ₹10")).toBe("https://wa.me/919800000010?text=Hello%20%26%20%E2%82%B910");
  });
});
