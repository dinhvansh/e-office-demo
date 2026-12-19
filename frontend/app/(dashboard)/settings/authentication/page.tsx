"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, LockKeyhole, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/components/providers/auth-provider";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type AuthConfig = { mode: "local" | "oidc"; sso: boolean };

export default function AuthenticationSettingsPage() {
  const { hasPermission } = useAuth();
  const configQuery = useQuery({
    queryKey: ["authentication-config"],
    queryFn: async () => (await api.get<{ data: AuthConfig }>("/auth/config")).data.data,
    retry: false,
  });
  const config = configQuery.data;
  const loading = configQuery.isLoading || configQuery.isFetching;
  const error = configQuery.isError ? "Không thể tải trạng thái xác thực." : "";

  if (!hasPermission("settings:read")) {
    return <div className="p-6 text-sm text-slate-600">Bạn không có quyền xem cấu hình xác thực.</div>;
  }

  const oidc = config?.mode === "oidc";

  return <div className="min-w-0 space-y-5">
    <PageHeader icon={ShieldCheck} title="Cấu hình xác thực" description="Đăng nhập nội bộ và SSO của doanh nghiệp" />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-600">Nguồn cấu hình hiện tại là biến môi trường của máy chủ. Màn hình này không hiển thị bí mật.</p>
      <Button variant="outline" size="sm" onClick={() => void configQuery.refetch()} disabled={loading}>
        <RefreshCw className={loading ? "animate-spin" : ""} size={16} /> Làm mới
      </Button>
    </div>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className={oidc ? "border-slate-200" : "border-emerald-300 ring-1 ring-emerald-100"}>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base"><LockKeyhole size={18} /> Email và mật khẩu</CardTitle>
            {!oidc && <Badge className="bg-emerald-100 text-emerald-800">Đang dùng</Badge>}
          </div>
          <CardDescription>Chế độ mặc định cho bản cài đặt mới.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-600">
          <p>Người dùng đăng nhập bằng tài khoản E‑Office. Hệ thống cấp JWT nội bộ và refresh token trong cookie HttpOnly.</p>
          {!oidc && <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 size={16} /> Đang hoạt động</p>}
        </CardContent>
      </Card>
      <Card className={oidc ? "border-blue-300 ring-1 ring-blue-100" : "border-slate-200"}>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck size={18} /> SSO với OpenID Connect</CardTitle>
            {oidc ? <Badge className="bg-blue-100 text-blue-800">Đang bật</Badge> : <Badge variant="secondary">Chưa bật</Badge>}
          </div>
          <CardDescription>OAuth 2.0 Authorization Code + PKCE, có xác thực danh tính OIDC.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-600">
          <p>Issuer, client ID, client secret và redirect URI được giữ ở máy chủ. Sau callback, E‑Office vẫn cấp JWT nội bộ.</p>
          {oidc ? <p className="flex items-center gap-2 text-blue-700"><CheckCircle2 size={16} /> Đang dùng theo cấu hình máy chủ</p> :
            <p className="flex items-center gap-2 text-amber-700"><AlertTriangle size={16} /> Chưa bật. Đăng nhập local vẫn được giữ.</p>}
        </CardContent>
      </Card>
    </div>
    <Card>
      <CardHeader><CardTitle className="text-base">Quy tắc an toàn</CardTitle></CardHeader>
      <CardContent className="grid gap-2 text-sm text-slate-600 md:grid-cols-2">
        <p>• Không lưu client secret trong trình duyệt hoặc database nghiệp vụ.</p>
        <p>• SSO chỉ bật khi issuer và redirect URI dùng HTTPS ngoài môi trường local.</p>
        <p>• Không tự rơi về local nếu SSO được bật nhưng cấu hình lỗi.</p>
        <p>• Không tắt tài khoản quản trị dự phòng trước khi kiểm thử SSO.</p>
      </CardContent>
    </Card>
  </div>;
}
