'use client';

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { WorkflowUser } from "../model/configuration";

function userInitials(user: WorkflowUser) {
  return (user.full_name || user.email || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function WorkflowUserAvatar({
  user,
  fetchMedia,
}: {
  user: WorkflowUser;
  fetchMedia: (path: string) => Promise<Blob>;
}) {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (!user.avatar_url) return;
    let active = true;
    let objectUrl: string | null = null;
    void fetchMedia(`/users/${user.id}/avatar`)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fetchMedia, user.avatar_url, user.id]);
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-xs font-bold text-blue-700">
      {source ? (
        <Image
          src={source}
          alt=""
          width={36}
          height={36}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : (
        userInitials(user)
      )}
    </span>
  );
}

export function WorkflowUserCombobox({
  users,
  label = "Chọn người dùng",
  value,
  onChange,
  fetchMedia,
}: {
  users: WorkflowUser[];
  label?: string;
  value?: number | null;
  onChange: (userId: number) => void;
  fetchMedia: (path: string) => Promise<Blob>;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selectedUser = users.find((user) => user.id === value);
  return (
    <Popover open={open} onOpenChange={next => {
      if (next) trigger.current?.scrollIntoView({ block: "center", behavior: "instant" });
      setOpen(next);
    }}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          ref={trigger}
          aria-expanded={open}
          aria-label={label}
          className="h-auto min-h-12 w-full justify-between px-3 py-2 font-normal"
        >
          {selectedUser ? (
            <span className="flex min-w-0 items-center gap-3 text-left">
              <WorkflowUserAvatar user={selectedUser} fetchMedia={fetchMedia} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {selectedUser.full_name || selectedUser.email}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {selectedUser.email}
                  {selectedUser.position?.name
                    ? ` · ${selectedUser.position.name}`
                    : ""}
                </span>
              </span>
            </span>
          ) : (
            <span className="text-slate-500">Chọn người dùng</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0 sm:min-w-[350px]"
      >
        <Command>
          <CommandInput placeholder="Tìm theo tên hoặc email..." />
          <CommandEmpty>Không tìm thấy người dùng phù hợp.</CommandEmpty>
          <CommandGroup className="max-h-72 overflow-y-auto p-1">
            {users.map((user) => (
              <CommandItem
                key={user.id}
                value={`${user.full_name || ""} ${user.email} ${user.position?.name || ""}`}
                onSelect={() => {
                  onChange(user.id);
                  setOpen(false);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5"
              >
                <WorkflowUserAvatar user={user} fetchMedia={fetchMedia} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {user.full_name || user.email}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {user.email}
                  </span>
                  <span className="block truncate text-xs text-slate-400">
                    {user.position?.name || "Chưa có chức danh"}
                  </span>
                </span>
                <Check
                  className={cn(
                    "h-4 w-4 shrink-0 text-blue-600",
                    value === user.id ? "opacity-100" : "opacity-0",
                  )}
                />
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
