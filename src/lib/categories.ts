/** The four product categories, in the order the app shows them, with their colour. */
export const CATEGORY_STYLE: Record<string, { color: string; soft: string }> = {
  LED: { color: "#B7791F", soft: "#FDF3DC" },
  Home: { color: "#2563C9", soft: "#E6EEFB" },
  Electric: { color: "#C2410C", soft: "#FCEBE3" },
  Clock: { color: "#6D4AD6", soft: "#EFEAFC" },
};
const FALLBACK = { color: "#52525B", soft: "#F1F1F3" };
export const categoryStyle = (name: string) => CATEGORY_STYLE[name] ?? FALLBACK;

/** Words in old sheets that mean one of the four categories. */
export const CATEGORY_ALIASES: Record<string, string> = {
  powerstrip: "Electric",
  extension: "Electric",
  electrical: "Electric",
  lighting: "LED",
  light: "LED",
  lights: "LED",
  homeappliance: "Home",
  appliances: "Home",
  wallclock: "Clock",
  clocks: "Clock",
};
