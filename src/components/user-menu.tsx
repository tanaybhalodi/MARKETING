"use client";

import { ChevronsUpDown, LogOut } from "lucide-react";
import { logout } from "@/app/actions";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "./ui/menu";

export function UserMenu({ name, email, role }: { name: string; email: string; role: string }) {
  return (
    <Menu>
      <MenuTrigger className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left outline-none hover:bg-zinc-200/60 focus-visible:ring-2 focus-visible:ring-zinc-300">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-zinc-900">{name}</span>
          <span className="block truncate text-xs text-zinc-500">{role === "ADMIN" ? "Admin" : "Staff"}</span>
        </span>
        <ChevronsUpDown className="size-4 text-zinc-400" />
      </MenuTrigger>
      <MenuContent align="start" side="top" className="w-52">
        <MenuLabel className="truncate">{email}</MenuLabel>
        <MenuItem onSelect={() => logout()}>
          <LogOut /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
