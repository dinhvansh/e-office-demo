"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, Plus, Search, X } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DirectoryUser = {
  id: number;
  email: string;
  full_name?: string | null;
  department?: { name: string } | null;
  position?: { name: string } | null;
};

interface CCEmailsSectionProps {
  emails: string[];
  onChange: (emails: string[]) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CCEmailsSection({ emails, onChange }: CCEmailsSectionProps) {
  const { fetchJson } = useAuth();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const { data: directoryUsers = [], isLoading } = useQuery<DirectoryUser[]>({
    queryKey: ["users-directory", "cc-picker"],
    queryFn: async () => {
      const data = await fetchJson<{ users: DirectoryUser[] }>("/users/directory");
      return Array.isArray(data?.users) ? data.users : [];
    },
  });

  const userByEmail = useMemo(
    () => new Map(directoryUsers.map((user) => [user.email.toLowerCase(), user])),
    [directoryUsers],
  );
  const suggestions = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return directoryUsers
      .filter((user) => !emails.some((email) => email.toLowerCase() === user.email.toLowerCase()))
      .filter((user) => !keyword || [user.full_name, user.email, user.department?.name, user.position?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword)))
      .slice(0, 6);
  }, [directoryUsers, emails, query]);

  const addEmail = (rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    setError("");
    if (!EMAIL_PATTERN.test(email)) {
      setError("Nhập email hợp lệ hoặc chọn một người trong danh bạ.");
      return;
    }
    if (emails.some((item) => item.toLowerCase() === email)) {
      setError("Người nhận này đã có trong danh sách.");
      return;
    }
    onChange([...emails, email]);
    setQuery("");
    setOpen(false);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Mail className="h-4 w-4 text-emerald-600" />Người nhận bản sao (CC)</h3>
        <p className="mt-1 text-xs text-slate-500">Những người này chỉ nhận thông báo, không có quyền phê duyệt hoặc ký.</p>
      </div>

      <div className="relative space-y-2">
        <Label htmlFor="cc-directory-search">Tìm theo tên hoặc email</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input id="cc-directory-search" value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setError(""); setOpen(true); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addEmail(query); } }} placeholder="Tên người dùng hoặc email ngoài hệ thống" className="pl-9" autoComplete="off" />
          </div>
          <Button type="button" variant="outline" onClick={() => addEmail(query)}><Plus className="mr-2 h-4 w-4" />Thêm email</Button>
        </div>
        {open && query.trim() && (
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border bg-white p-2 shadow-xl">
            {isLoading ? <p className="p-3 text-sm text-slate-500">Đang tìm danh bạ…</p> : suggestions.length ? suggestions.map((user) => (
              <button key={user.id} type="button" onClick={() => addEmail(user.email)} className="flex w-full items-center gap-3 rounded-lg p-3 text-left hover:bg-blue-50 focus-visible:bg-blue-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700">{(user.full_name || user.email).charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-900">{user.full_name || user.email}</span><span className="block truncate text-xs text-slate-500">{user.email}{user.position?.name ? ` · ${user.position.name}` : ""}{user.department?.name ? ` · ${user.department.name}` : ""}</span></span>
              </button>
            )) : <p className="p-3 text-sm text-slate-500">Không có người nội bộ phù hợp. Bạn vẫn có thể thêm email ngoài hệ thống.</p>}
          </div>
        )}
        {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      </div>

      {emails.length > 0 ? <div className="flex flex-wrap gap-2">{emails.map((email) => {
        const user = userByEmail.get(email.toLowerCase());
        return <Badge key={email} variant="secondary" className="gap-2 py-1.5 pl-1.5 pr-1"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[10px] font-semibold text-blue-700">{(user?.full_name || email).charAt(0).toUpperCase()}</span><span className="max-w-56 truncate">{user?.full_name ? `${user.full_name} · ${email}` : email}</span><button type="button" onClick={() => onChange(emails.filter((item) => item !== email))} aria-label={`Xóa ${email}`} className="rounded-full p-1 hover:bg-slate-200"><X className="h-3 w-3" /></button></Badge>;
      })}</div> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Chưa có người nhận bản sao.</p>}
    </section>
  );
}
