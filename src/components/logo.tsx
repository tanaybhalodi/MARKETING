import { APP_NAME } from "@/lib/utils";

/** Four squares in the category colours: the app is organised around them. */
export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-7 grid-cols-2 gap-0.5 rounded-md bg-white p-1 ring-1 ring-line" aria-hidden>
        <span className="rounded-[2px] bg-[#B7791F]" />
        <span className="rounded-[2px] bg-[#2563C9]" />
        <span className="rounded-[2px] bg-[#C2410C]" />
        <span className="rounded-[2px] bg-[#6D4AD6]" />
      </span>
      <span className="text-[16px] font-semibold tracking-tight text-zinc-900">{APP_NAME}</span>
    </div>
  );
}
