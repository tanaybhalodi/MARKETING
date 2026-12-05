import { APP_NAME } from "@/lib/utils";

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-7 items-center justify-center rounded-lg bg-zinc-900 text-[13px] font-semibold text-white">D</div>
      <span className="text-[15px] font-semibold tracking-tight text-zinc-900">{APP_NAME}</span>
    </div>
  );
}
