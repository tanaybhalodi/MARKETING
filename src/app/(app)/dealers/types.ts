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
export type CategoryRef = { id: string; name: string; parentId: string | null };

/** Parents first, each followed by its sub-categories (Electric, Power Strip, ...). */
export const sortCategories = <T extends CategoryRef>(cats: T[]) =>
  cats.filter((c) => !c.parentId).flatMap((p) => [p, ...cats.filter((c) => c.parentId === p.id)]);

export const CUSTOMER_TYPES = [
  { value: "EXISTING", label: "Existing dealer" },
  { value: "MARKET", label: "Market / potential dealer" },
];
