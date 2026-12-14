export type DealerRow = {
  id: string;
  name: string;
  mobile: string;
  altMobile: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  dealerType: string | null;
  customerType: "EXISTING" | "MARKET";
  whatsappOptIn: boolean;
  optedOut: boolean;
  companyIds: string[];
  categoryIds: string[];
};

export type CompanyRef = { id: string; name: string; shortName: string };
export type { CategoryRef } from "@/components/category";

export const CUSTOMER_TYPES = [
  { value: "EXISTING", label: "Existing dealer" },
  { value: "MARKET", label: "Market / potential dealer" },
];
