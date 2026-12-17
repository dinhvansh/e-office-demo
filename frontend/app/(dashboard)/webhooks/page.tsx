"use client";

import '@/features/admin/admin-table.css';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Braces, Copy, Edit, History, KeyRound, Plus, RefreshCw, Search, Send, Trash2, Webhook } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DashboardHeaderPortal } from "@/components/ui/dashboard-header-portal";

const AVAILABLE_EVENTS = [
  { value: "*", label: "Tất cả sự kiện" },
  { value: "webhook.test", label: "Kiểm tra webhook" },
  { value: "document.created", label: "Tài liệu được tạo" },
  { value: "document.deleted", label: "Tài liệu bị xóa" },
  { value: "approval.started", label: "Phê duyệt bắt đầu" },
  { value: "approval.completed", label: "Phê duyệt hoàn thành" },
  { value: "approval.rejected", label: "Phê duyệt bị từ chối" },
  { value: "sign.started", label: "Ký điện tử bắt đầu" },
  { value: "sign.completed", label: "Ký điện tử hoàn thành" },
  { value: "sign.declined", label: "Ký điện tử bị từ chối" },
  { value: "sign.signature_submitted", label: "Một người đã ký" },
  { value: "signer.activated", label: "Người ký được kích hoạt" },
  { value: "document.rejected", label: "Tài liệu bị từ chối" },
  { value: "workflow.step_activated", label: "Bước workflow được kích hoạt" },
  { value: "workflow.completed", label: "Workflow hoàn tất" },
];

type WebhookItem = {
  id: number;
  name: string;
  url: string;
  events: string[];
  has_secret: boolean;
  active: boolean;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  created_at: string;
};

type WebhookLogItem = {
  id: number;
  webhook_id: number;
  delivery_id: string;
  attempt_no: number;
  event: string;
  payload: unknown;
  outcome: "SUCCEEDED" | "PERMANENT_FAILURE" | "RETRYABLE_FAILURE" | "SKIPPED";
  status_code: number | null;
  duration_ms: number | null;
  response: string | null;
  error_code: string | null;
  error: string | null;
  sent_at: string;
};

const WEBHOOK_OUTCOME_LABELS: Record<WebhookLogItem["outcome"], string> = {
  SUCCEEDED: "Thành công",
  PERMANENT_FAILURE: "Lỗi vĩnh viễn",
  RETRYABLE_FAILURE: "Sẽ thử lại",
  SKIPPED: "Bỏ qua",
};

const WEBHOOK_OUTCOME_STYLES: Record<WebhookLogItem["outcome"], string> = {
  SUCCEEDED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PERMANENT_FAILURE: "border-red-200 bg-red-50 text-red-700",
  RETRYABLE_FAILURE: "border-amber-200 bg-amber-50 text-amber-700",
  SKIPPED: "border-slate-200 bg-slate-50 text-slate-600",
};

type ApiTokenItem = {
  id: string;
  name: string;
  token_prefix: string;
  created_by_email: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

type CreateApiTokenResponse = {
  token: string;
  metadata: ApiTokenItem;
};

type WebhookQueryParam = {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
};

const newQueryParam = (key = "", value = ""): WebhookQueryParam => ({
  id: crypto.randomUUID(),
  key,
  value,
  enabled: true,
});

const unwrapPastedUrl = (value: string) => {
  const trimmed = value.trim();
  const markdownLink = trimmed.match(/^\[[^\]]*\]\(\s*<?(https?:\/\/.*?)>?\s*\)$/i);
  return markdownLink?.[1] ?? trimmed;
};

const splitWebhookUrl = (value: string) => {
  const parsed = new URL(unwrapPastedUrl(value));
  const queryParams = Array.from(parsed.searchParams.entries()).map(([key, paramValue]) => newQueryParam(key, paramValue));
  parsed.search = "";
  parsed.hash = "";
  return { baseUrl: parsed.toString(), queryParams };
};

const buildWebhookUrl = (baseUrl: string, queryParams: WebhookQueryParam[]) => {
  const parsed = new URL(baseUrl);
  parsed.search = "";
  parsed.hash = "";
  queryParams.filter((param) => param.enabled && param.key.trim()).forEach((param) => {
    parsed.searchParams.append(param.key.trim(), param.value);
  });
  return parsed.toString();
};

const isSensitiveQueryKey = (key: string) => /(^|[-_.])(sig|signature|token|secret|key|code|password|auth|sas)($|[-_.])/i.test(key);

const maskWebhookUrl = (value: string) => {
  try {
    const parsed = new URL(value);
    const entries = Array.from(parsed.searchParams.entries());
    parsed.search = "";
    entries.forEach(([key, paramValue]) => parsed.searchParams.append(key, isSensitiveQueryKey(key) ? "••••••" : paramValue));
    return parsed.toString().replace(/%E2%80%A2/gi, "•");
  } catch {
    return value;
  }
};

const webhookHost = (value: string) => {
  try {
    return new URL(value).hostname;
  } catch {
    return value;
  }
};

const webhookEventLabel = (value: string) => AVAILABLE_EVENTS.find((event) => event.value === value)?.label ?? value;

const webhookErrorLabel = (log: WebhookLogItem) => {
  if (!log.error_code && !log.error) return "—";
  if (log.error_code === "ERR_INVALID_IP_ADDRESS") return "Lỗi kết nối IP cũ (đã khắc phục)";
  if (log.error_code === "WEBHOOK_URL_NETWORK_BLOCKED") return "Địa chỉ mạng không được phép";
  if (log.error_code === "RESPONSE_TOO_LARGE") return "Phản hồi vượt quá giới hạn";
  if (log.error_code === "NETWORK_ERROR") return "Không thể kết nối tới endpoint";
  if (log.error_code?.startsWith("HTTP_")) {
    const status = log.error_code.slice(5);
    return status.startsWith("4") ? `Endpoint từ chối yêu cầu (HTTP ${status})` : `Endpoint trả lỗi HTTP ${status}`;
  }
  return log.error ?? log.error_code ?? "—";
};

const formatRawValue = (value: unknown, emptyLabel: string) => {
  if (value === null || value === undefined || value === "") return emptyLabel;
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
};

const formatDate = (value?: string | null) => {
  if (!value) {
    return "Chưa có";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
};

export default function WebhooksPage() {
  const { fetchJson, user, tenant, hasPermission } = useAuth();
  const canCreate = hasPermission("webhooks:create");
  const canUpdate = hasPermission("webhooks:update");
  const canDelete = hasPermission("webhooks:delete");
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState<WebhookItem | null>(null);
  const [deletingWebhook, setDeletingWebhook] = useState<WebhookItem | null>(null);
  const [deletingApiToken, setDeletingApiToken] = useState<ApiTokenItem | null>(null);
  const [latestToken, setLatestToken] = useState<string | null>(null);
  const [apiTokenName, setApiTokenName] = useState("");

  const [url, setUrl] = useState("");
  const [webhookName, setWebhookName] = useState("");
  const [queryParams, setQueryParams] = useState<WebhookQueryParam[]>([]);
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [secret, setSecret] = useState("");
  const [active, setActive] = useState(true);
  const [removeSecret, setRemoveSecret] = useState(false);
  const [selectedLogWebhookId, setSelectedLogWebhookId] = useState<number | null>(null);
  const [selectedWebhookLog, setSelectedWebhookLog] = useState<WebhookLogItem | null>(null);
  const [activeTab, setActiveTab] = useState("webhooks");

  const { data: webhooks = [], isError: hooksFailed, isLoading: loadingHooks, refetch: retryHooks } = useQuery<WebhookItem[]>({
    queryKey: ["webhooks", tenant?.id, user?.id],
    queryFn: () => fetchJson("/webhooks"),
  });

  const { data: apiTokens = [], isError: tokensFailed, isLoading: loadingTokens, refetch: retryTokens } = useQuery<ApiTokenItem[]>({
    queryKey: ["webhooks", tenant?.id, user?.id, "api-tokens"],
    queryFn: () => fetchJson("/webhooks/api-tokens"),
  });

  const { data: webhookEvents = AVAILABLE_EVENTS.map((event) => event.value) } = useQuery<string[]>({
    queryKey: ["webhooks", tenant?.id, user?.id, "events"],
    queryFn: () => fetchJson("/webhooks/events"),
  });

  const { data: webhookLogs = [], isError: logsFailed, isFetching: isLoadingLogs, refetch: refetchWebhookLogs } = useQuery<WebhookLogItem[]>({
    queryKey: ["webhooks", tenant?.id, user?.id, selectedLogWebhookId, "logs"],
    queryFn: () => fetchJson(`/webhooks/${selectedLogWebhookId}/logs?limit=100`),
    enabled: selectedLogWebhookId !== null,
    refetchInterval: selectedLogWebhookId !== null ? 5000 : false,
  });

  const createWebhookMutation = useMutation({
    mutationFn: async (data: { name: string; url: string; events: string[]; secret?: string | null; active: boolean }) => {
      const endpoint = editingWebhook ? `/webhooks/${editingWebhook.id}` : "/webhooks";
      const method = editingWebhook ? "PUT" : "POST";

      await fetchJson(endpoint, {
        method,
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      toast.success(editingWebhook ? "Đã cập nhật webhook." : "Đã tạo webhook.");
      resetForm();
      setIsDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["webhooks", tenant?.id, user?.id] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Không thể lưu webhook.");
    },
  });

  const testWebhookMutation = useMutation({
    mutationFn: async (id: number) => fetchJson<{ queued: boolean; delivery_id: string }>(`/webhooks/${id}/test`, { method: "POST" }),
    onSuccess: (_response, id) => {
      setSelectedLogWebhookId(id);
      setActiveTab("logs");
      queryClient.invalidateQueries({ queryKey: ["webhooks", tenant?.id, user?.id, id, "logs"] });
      toast.success("Đã xếp hàng gửi thử. Nhật ký sẽ tự cập nhật.");
    },
    onError: (error: Error) => toast.error(error.message || "Không thể gửi thử webhook."),
  });

  const deleteWebhookMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetchJson(`/webhooks/${id}`, {
        method: "DELETE",
      });
    },
    onSuccess: (_response, id) => {
      if (selectedLogWebhookId === id) setSelectedLogWebhookId(null);
      queryClient.invalidateQueries({ queryKey: ["webhooks", tenant?.id, user?.id] });
      toast.success("Đã xóa webhook.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Không thể xóa webhook.");
    },
  });

  const createApiTokenMutation = useMutation({
    mutationFn: async (name: string) =>
      fetchJson<CreateApiTokenResponse>("/webhooks/api-tokens", {
        method: "POST",
        body: JSON.stringify({ name }),
      }),
    onSuccess: (response) => {
      setLatestToken(response.token);
      setApiTokenName("");
      queryClient.invalidateQueries({ queryKey: ["webhooks", tenant?.id, user?.id, "api-tokens"] });
      toast.success("Đã tạo API token. Token đầy đủ chỉ hiển thị một lần.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Không thể tạo API token.");
    },
  });

  const revokeApiTokenMutation = useMutation({
    mutationFn: async (id: string) =>
      fetchJson(`/webhooks/api-tokens/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["webhooks", tenant?.id, user?.id, "api-tokens"] });
      toast.success("Đã thu hồi API token.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Không thể thu hồi API token.");
    },
  });

  const resetForm = () => {
    setUrl("");
    setWebhookName("");
    setQueryParams([]);
    setSelectedEvents([]);
    setSecret("");
    setRemoveSecret(false);
    setActive(true);
    setEditingWebhook(null);
  };

  const handleOpenDialog = (webhook?: WebhookItem) => {
    if (webhook) {
      setEditingWebhook(webhook);
      setWebhookName(webhook.name);
      try {
        const parsed = splitWebhookUrl(webhook.url);
        setUrl(parsed.baseUrl);
        setQueryParams(parsed.queryParams);
      } catch {
        setUrl(webhook.url);
        setQueryParams([]);
      }
      setSelectedEvents(webhook.events);
      setSecret("");
      setRemoveSecret(false);
      setActive(webhook.active);
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleSubmitWebhook = () => {
    if (webhookName.trim().length < 2) {
      toast.error("Vui lòng nhập tên webhook có ít nhất 2 ký tự.");
      return;
    }

    if (!url) {
      toast.error("Vui lòng nhập URL.");
      return;
    }

    let requestUrl: string;
    try {
      requestUrl = buildWebhookUrl(url, queryParams);
      const parsedUrl = new URL(requestUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        toast.error("URL phải bắt đầu bằng http:// hoặc https://.");
        return;
      }
    } catch {
      toast.error("URL không hợp lệ. Ví dụ: https://api.example.com/webhook");
      return;
    }

    if (selectedEvents.length === 0) {
      toast.error("Vui lòng chọn ít nhất một sự kiện.");
      return;
    }

    createWebhookMutation.mutate({
      name: webhookName.trim(),
      url: requestUrl,
      events: selectedEvents,
      secret: removeSecret ? null : (secret || undefined),
      active,
    });
  };

  const toggleEvent = (eventValue: string) => {
    setSelectedEvents((prev) => {
      if (eventValue === "*") return prev.includes("*") ? [] : ["*"];
      const withoutWildcard = prev.filter((item) => item !== "*");
      return withoutWildcard.includes(eventValue)
        ? withoutWildcard.filter((item) => item !== eventValue)
        : [...withoutWildcard, eventValue];
    });
  };

  const applyPastedUrl = (value: string) => {
    try {
      const parsed = splitWebhookUrl(value);
      setUrl(parsed.baseUrl);
      setQueryParams(parsed.queryParams);
      if (parsed.queryParams.length > 0) toast.success(`Đã tách ${parsed.queryParams.length} query parameter từ URL.`);
    } catch {
      setUrl(unwrapPastedUrl(value));
      setQueryParams([]);
    }
  };

  const updateQueryParam = (id: string, patch: Partial<WebhookQueryParam>) => {
    setQueryParams((current) => current.map((param) => param.id === id ? { ...param, ...patch } : param));
  };

  const handleCopy = async (value: string, successMessage = "Đã sao chép.") => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(successMessage);
    } catch {
      toast.error("Không thể sao chép vào clipboard.");
    }
  };

  const filteredWebhooks = webhooks.filter(
    (webhook) =>
      webhook.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      webhook.url.toLowerCase().includes(searchQuery.toLowerCase()) ||
      webhook.events.some((event) => event.toLowerCase().includes(searchQuery.toLowerCase()))
  );
  const selectedLogWebhook = webhooks.find((webhook) => webhook.id === selectedLogWebhookId);

  return (
    <div className="space-y-6">
      <DashboardHeaderPortal icon={Webhook} title="Webhooks và API Token" mobileTitle="Webhooks" description="Kết nối E-Office với các hệ thống bên ngoài" iconColor="text-amber-600" />
      <div className="flex flex-wrap justify-between items-start gap-4">
        <div className="space-y-1">
          <Link
            href="/docs/webhooks-api-token"
            target="_blank"
            className="inline-flex pt-2 text-sm font-medium text-sky-700 hover:text-sky-800"
          >
            Tài liệu API
          </Link>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          {canCreate && <DialogTrigger asChild>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              Thêm webhook
            </Button>
          </DialogTrigger>}
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingWebhook ? "Chỉnh sửa webhook" : "Thêm webhook mới"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Tên webhook</label>
                <Input
                  value={webhookName}
                  onChange={(event) => setWebhookName(event.target.value)}
                  placeholder="Ví dụ: Power Automate - Thông báo ký hoàn tất"
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">Tên chỉ dùng để quản lý nội bộ, không được gửi tới endpoint.</p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Endpoint URL</label>
                <Input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  onPaste={(event) => {
                    event.preventDefault();
                    applyPastedUrl(event.clipboardData.getData("text"));
                  }}
                  onBlur={() => {
                    if (url.includes("?") || /^\s*\[/.test(url)) applyPastedUrl(url);
                  }}
                  placeholder="https://api.example.com/webhook"
                />
                <p className="text-xs text-muted-foreground">
                  Có thể dán URL đầy đủ hoặc dạng Markdown. Query parameter sẽ được tự tách như Postman.
                </p>
              </div>

              {queryParams.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-sm font-medium">Query Params</label>
                    <Button type="button" variant="outline" size="sm" onClick={() => setQueryParams((current) => [...current, newQueryParam()])}>
                      <Plus className="mr-1 h-3.5 w-3.5" /> Thêm tham số
                    </Button>
                  </div>
                  <div className="overflow-hidden rounded-lg border">
                    <div className="grid grid-cols-[36px_minmax(120px,0.8fr)_minmax(180px,1.2fr)_40px] gap-2 bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
                      <span />
                      <span>Key</span>
                      <span>Value</span>
                      <span />
                    </div>
                    <div className="divide-y">
                      {queryParams.map((param) => (
                        <div key={param.id} className="grid grid-cols-[36px_minmax(120px,0.8fr)_minmax(180px,1.2fr)_40px] items-center gap-2 px-3 py-2">
                          <input
                            type="checkbox"
                            checked={param.enabled}
                            onChange={(event) => updateQueryParam(param.id, { enabled: event.target.checked })}
                            aria-label={`Bật tham số ${param.key || "mới"}`}
                          />
                          <Input value={param.key} onChange={(event) => updateQueryParam(param.id, { key: event.target.value })} placeholder="key" disabled={!param.enabled} />
                          <Input
                            type={isSensitiveQueryKey(param.key) ? "password" : "text"}
                            value={param.value}
                            onChange={(event) => updateQueryParam(param.id, { value: event.target.value })}
                            placeholder="value"
                            disabled={!param.enabled}
                            autoComplete="off"
                          />
                          <Button type="button" variant="ghost" size="icon" onClick={() => setQueryParams((current) => current.filter((item) => item.id !== param.id))} aria-label={`Xóa tham số ${param.key || "mới"}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Các giá trị nhạy cảm như `sig`, `token`, `code` được che nhưng vẫn gửi đầy đủ.</p>
                </div>
              ) : (
                <Button type="button" variant="outline" size="sm" onClick={() => setQueryParams([newQueryParam()])}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Thêm query parameter
                </Button>
              )}

              <div className="space-y-2">
                <label className="text-sm font-medium">Secret</label>
                <Input
                  type="password"
                  value={secret}
                  onChange={(event) => { setSecret(event.target.value); setRemoveSecret(false); }}
                  disabled={removeSecret}
                  placeholder={editingWebhook?.has_secret ? "Để trống để giữ secret hiện tại" : "Tối thiểu 16 ký tự"}
                />
                <p className="text-xs text-muted-foreground">
                  Secret hiện tại không bao giờ được trả lại từ API. Nhập giá trị mới để xoay secret.
                </p>
                {editingWebhook?.has_secret ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={removeSecret} onChange={(event) => { setRemoveSecret(event.target.checked); setSecret(""); }} />
                    Gỡ secret hiện tại
                  </label>
                ) : null}
              </div>

              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium">Trạng thái</p>
                  <p className="text-xs text-muted-foreground">Bật hoặc tắt webhook này.</p>
                </div>
                <Switch checked={active} onCheckedChange={setActive} />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Sự kiện đăng ký</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border p-4">
                  {webhookEvents.map((eventValue) => {
                    const event = AVAILABLE_EVENTS.find((candidate) => candidate.value === eventValue);
                    return (
                    <label key={eventValue} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedEvents.includes("*") || selectedEvents.includes(eventValue)}
                        onChange={() => toggleEvent(eventValue)}
                        disabled={eventValue !== "*" && selectedEvents.includes("*")}
                        className="rounded border-gray-300"
                      />
                      <span className="text-sm">{event?.label || eventValue}</span>
                    </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                  Hủy
                </Button>
                <Button onClick={handleSubmitWebhook} disabled={createWebhookMutation.isPending}>
                  {createWebhookMutation.isPending ? "Đang lưu..." : editingWebhook ? "Cập nhật" : "Tạo webhook"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="h-auto max-w-full flex-wrap">
          <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
          <TabsTrigger value="api-token">API Token</TabsTrigger>
          <TabsTrigger value="logs">Nhật ký gửi</TabsTrigger>
        </TabsList>

        <TabsContent value="webhooks" className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Tìm theo tên, URL hoặc sự kiện..."
              className="pl-10"
            />
          </div>

          <div className="rounded-xl border bg-white overflow-hidden">
            <div className="admin-table-panel">
              <table className="w-full table-fixed">
              <thead className="bg-muted/50">
                <tr>
                  <th className="w-[115px] px-4 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Trạng thái
                  </th>
                  <th className="w-[190px] px-4 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Tên webhook
                  </th>
                  <th className="px-4 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Endpoint URL
                  </th>
                  <th className="w-[150px] px-4 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Sự kiện
                  </th>
                  <th className="w-[232px] px-4 py-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Hành động
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {hooksFailed ? <tr><td colSpan={5} className="p-5 text-center"><span role="alert">Không thể tải webhook.</span> <Button variant="outline" onClick={() => void retryHooks()}>Thử lại</Button></td></tr> : loadingHooks ? <tr><td colSpan={5} className="p-5 text-center">Đang tải…</td></tr> : filteredWebhooks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center">
                      <Webhook className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
                      <p className="text-muted-foreground">Chưa có webhook nào.</p>
                      <p className="text-sm text-muted-foreground mt-1">Nhấn &quot;Thêm webhook&quot; để bắt đầu.</p>
                    </td>
                  </tr>
                ) : (
                  filteredWebhooks.map((webhook) => (
                    <tr key={webhook.id} className="hover:bg-muted/50">
                      <td data-label="Trạng thái" className="px-4 py-4 align-top">
                        <Badge variant={webhook.active && webhook.consecutive_failures === 0 ? "default" : "secondary"}>
                          <span className={`w-2 h-2 mr-2 rounded-full ${webhook.active ? "bg-green-500" : "bg-gray-500"}`} />
                          {webhook.active ? "Bật" : "Tắt"}
                        </Badge>
                        {webhook.consecutive_failures > 0 ? (
                          <p className="mt-1 text-xs text-red-600" title={webhook.last_error || undefined}>
                            {webhook.consecutive_failures} lần lỗi liên tiếp
                          </p>
                        ) : null}
                      </td>
                      <td data-label="Tên webhook" className="px-4 py-4 align-top">
                        <p className="truncate text-sm font-medium" title={webhook.name}>{webhook.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{formatDate(webhook.created_at)}</p>
                      </td>
                      <td data-label="Endpoint URL" className="px-4 py-4 align-top text-sm font-mono" title={maskWebhookUrl(webhook.url)}>
                        <p className="truncate">{maskWebhookUrl(webhook.url)}</p>
                      </td>
                      <td data-label="Sự kiện" className="px-4 py-4 align-top text-sm">
                        {webhook.events.length > 2
                          ? `${webhook.events.slice(0, 2).join(", ")}...`
                          : webhook.events.join(", ")}
                      </td>
                      <td className="px-4 py-4 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {canUpdate && <Button
                            variant="outline"
                            size="sm"
                            onClick={() => testWebhookMutation.mutate(webhook.id)}
                            disabled={!webhook.active || testWebhookMutation.isPending}
                            title="Gửi thử"
                          >
                            <Send className="mr-1.5 h-4 w-4" /> Gửi thử
                          </Button>}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setSelectedLogWebhookId(webhook.id); setActiveTab("logs"); }}
                            title="Xem nhật ký"
                          >
                            <History className="h-4 w-4" />
                          </Button>
                          {canUpdate && <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenDialog(webhook)}
                            title="Chỉnh sửa"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>}
                          {canDelete && <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeletingWebhook(webhook)}
                            title="Xóa"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          </div>
        </TabsContent>

        <TabsContent value="api-token" className="space-y-4">
          {canCreate && <div className="rounded-lg border p-4 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Tạo API token</h2>
              <p className="text-sm text-muted-foreground">
                Token dùng để hệ thống ngoài gọi API. Token kế thừa quyền của user đang tạo token.
              </p>
            </div>

            <div className="flex flex-col md:flex-row gap-3">
              <Input
                value={apiTokenName}
                onChange={(event) => setApiTokenName(event.target.value)}
                placeholder="Ví dụ: ERP Integration"
              />
              <Button
                onClick={() => {
                  if (apiTokenName.trim().length < 3) {
                    toast.error("Tên token phải có ít nhất 3 ký tự.");
                    return;
                  }
                  createApiTokenMutation.mutate(apiTokenName.trim());
                }}
                disabled={createApiTokenMutation.isPending}
              >
                <KeyRound className="h-4 w-4 mr-2" />
                {createApiTokenMutation.isPending ? "Đang tạo..." : "Tạo API token"}
              </Button>
            </div>

            {latestToken ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-amber-900">Token mới tạo</p>
                    <p className="text-sm text-amber-800">
                      Token đầy đủ chỉ hiển thị một lần. Hãy sao chép và lưu ở nơi an toàn.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => handleCopy(latestToken, "Đã sao chép API token.")}>
                    <Copy className="h-4 w-4 mr-2" />
                    Sao chép
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-md bg-white p-3 text-xs border">{latestToken}</pre>
              </div>
            ) : null}
          </div>}

          <div className="rounded-lg border p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Danh sách token</h2>
                <p className="text-sm text-muted-foreground">
                  Chỉ hiển thị tiền tố token. Có thể thu hồi bất cứ lúc nào.
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  handleCopy(
                    "Authorization: Bearer <API_TOKEN>",
                    "Đã sao chép mẫu header Authorization."
                  )
                }
              >
                <Copy className="h-4 w-4 mr-2" />
                Mẫu header
              </Button>
            </div>

            <div className="rounded-xl border bg-white overflow-hidden">
              <div className="admin-table-panel">
              <table className="w-full">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Tên token
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Tiền tố
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Người tạo
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Lần dùng cuối
                    </th>
                    <th className="px-6 py-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Hành động
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tokensFailed ? <tr><td colSpan={5} className="p-5 text-center"><span role="alert">Không thể tải token.</span> <Button variant="outline" onClick={() => void retryTokens()}>Thử lại</Button></td></tr> : loadingTokens ? <tr><td colSpan={5} className="p-5 text-center">Đang tải…</td></tr> : apiTokens.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center">
                        <KeyRound className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
                        <p className="text-muted-foreground">Chưa có API token nào.</p>
                      </td>
                    </tr>
                  ) : (
                    apiTokens.map((token) => (
                      <tr key={token.id} className="hover:bg-muted/50">
                        <td data-label="Tên token" className="px-6 py-4 text-sm font-medium">{token.name}</td>
                        <td data-label="Tiền tố" className="px-6 py-4 text-sm font-mono">{token.token_prefix}</td>
                        <td data-label="Người tạo" className="px-6 py-4 text-sm text-muted-foreground">
                          {token.created_by_email || "N/A"}
                        </td>
                        <td data-label="Lần dùng cuối" className="px-6 py-4 text-sm text-muted-foreground">
                          {token.revoked_at ? "Đã thu hồi" : formatDate(token.last_used_at)}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {canDelete && <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeletingApiToken(token)}
                            disabled={!!token.revoked_at}
                            title="Thu hồi"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
          </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-4 text-sm space-y-2">
              <p className="font-medium">Gọi API bằng token</p>
              <pre className="overflow-x-auto rounded-md bg-background p-3 border text-xs">{`curl -X GET "http://localhost:4000/api/v1/documents" \\
  -H "Authorization: Bearer <API_TOKEN>" \\
  -H "Content-Type: application/json"`}</pre>
              <p className="text-muted-foreground">
                Tài liệu chi tiết nằm tại <code>docs/WEBHOOK-API-TOKEN-GUIDE.md</code>.
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,460px)] lg:items-end">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">Nhật ký gửi webhook</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Theo dõi kết quả từng lần gửi. Dữ liệu tự cập nhật mỗi 5 giây.
                </p>
              </div>
              <div className="min-w-0 space-y-1.5">
                <label htmlFor="webhook-log-filter" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Webhook</label>
                <div className="flex min-w-0 gap-2">
                  <Select
                    value={selectedLogWebhookId === null ? "none" : String(selectedLogWebhookId)}
                    onValueChange={(value) => setSelectedLogWebhookId(value === "none" ? null : Number(value))}
                  >
                    <SelectTrigger id="webhook-log-filter" className="h-10 min-w-0 flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Chọn webhook để xem nhật ký</SelectItem>
                      {webhooks.map((webhook) => (
                        <SelectItem key={webhook.id} value={String(webhook.id)}>
                          {webhook.name} — {webhookHost(webhook.url)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => void refetchWebhookLogs()}
                    disabled={selectedLogWebhookId === null || isLoadingLogs}
                    title="Làm mới nhật ký"
                    aria-label="Làm mới nhật ký"
                  >
                    <RefreshCw className={`h-4 w-4 ${isLoadingLogs ? "animate-spin" : ""}`} />
                  </Button>
                </div>
              </div>
            </div>
            {selectedLogWebhook ? (
              <div className="mt-4 flex min-w-0 flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
                <span className="shrink-0 text-sm font-medium">{selectedLogWebhook.name}</span>
                <span className="hidden text-muted-foreground sm:inline">•</span>
                <span className="truncate font-mono text-xs text-muted-foreground" title={maskWebhookUrl(selectedLogWebhook.url)}>
                  {webhookHost(selectedLogWebhook.url)}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground sm:ml-auto">{webhookLogs.length} bản ghi gần nhất</span>
              </div>
            ) : null}
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <div className="admin-table-panel">
              <table className="w-full table-fixed">
              <colgroup>
                <col className="w-[145px]" />
                <col className="w-[135px]" />
                <col className="w-[145px]" />
                <col className="w-[75px]" />
                <col className="w-[105px]" />
                <col className="w-[156px]" />
                <col />
              </colgroup>
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Thời gian</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Sự kiện</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Kết quả</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">HTTP</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Thời lượng</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivery / lần thử</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logsFailed ? <tr><td colSpan={7} className="p-5 text-center"><span role="alert">Không thể tải nhật ký.</span> <Button variant="outline" onClick={() => void refetchWebhookLogs()}>Thử lại</Button></td></tr> : selectedLogWebhookId === null || webhookLogs.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-14 text-center text-muted-foreground">
                    <History className="mx-auto mb-3 h-9 w-9 opacity-40" />
                    <p className="font-medium text-foreground">{isLoadingLogs ? "Đang tải nhật ký..." : selectedLogWebhookId !== null ? "Chưa có lần gửi nào" : "Chưa chọn webhook"}</p>
                    <p className="mt-1 text-sm">{selectedLogWebhookId !== null ? "Bấm Gửi thử để kiểm tra kết nối." : "Chọn một webhook ở phía trên để xem lịch sử gửi."}</p>
                  </td></tr>
                ) : webhookLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30">
                    <td data-label="Thời gian" className="whitespace-nowrap px-4 py-3 text-sm">{formatDate(log.sent_at)}</td>
                    <td data-label="Sự kiện" className="px-4 py-3 text-sm"><span className="block truncate" title={log.event}>{webhookEventLabel(log.event)}</span></td>
                    <td data-label="Kết quả" className="px-4 py-3"><Badge variant="outline" className={WEBHOOK_OUTCOME_STYLES[log.outcome]}>{WEBHOOK_OUTCOME_LABELS[log.outcome]}</Badge></td>
                    <td data-label="HTTP" className="px-4 py-3 text-sm font-medium">{log.status_code ?? "—"}</td>
                    <td data-label="Thời lượng" className="px-4 py-3 whitespace-nowrap text-sm">{log.duration_ms === null ? "—" : `${log.duration_ms} ms`}</td>
                    <td data-label="Delivery / lần thử" className="px-4 py-3 text-xs font-mono">
                      <span className="block truncate" title={`${log.delivery_id} / lần ${log.attempt_no}`}>{log.delivery_id} / #{log.attempt_no}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`block min-w-0 flex-1 truncate ${log.outcome === "SUCCEEDED" ? "text-muted-foreground" : "text-red-600"}`} title={[log.error_code, log.error].filter(Boolean).join(": ") || undefined}>
                          {webhookErrorLabel(log)}
                        </span>
                        <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0 px-2" onClick={() => setSelectedWebhookLog(log)}>
                          <Braces className="mr-1 h-3.5 w-3.5" /> Xem JSON
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={selectedWebhookLog !== null} onOpenChange={(open) => !open && setSelectedWebhookLog(null)}>
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chi tiết lần gửi webhook</DialogTitle>
          </DialogHeader>
          {selectedWebhookLog ? (
            <div className="space-y-4 py-2">
              <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Thời gian</p>
                  <p className="mt-1 text-sm font-medium">{formatDate(selectedWebhookLog.sent_at)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Sự kiện</p>
                  <p className="mt-1 text-sm font-medium">{webhookEventLabel(selectedWebhookLog.event)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">HTTP / thời lượng</p>
                  <p className="mt-1 text-sm font-medium">{selectedWebhookLog.status_code ?? "—"} / {selectedWebhookLog.duration_ms === null ? "—" : `${selectedWebhookLog.duration_ms} ms`}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Lần thử</p>
                  <p className="mt-1 text-sm font-medium">#{selectedWebhookLog.attempt_no}</p>
                </div>
              </div>

              <Tabs defaultValue="response" className="space-y-3">
                <TabsList className="h-auto max-w-full flex-wrap">
                  <TabsTrigger value="response">Dữ liệu phản hồi</TabsTrigger>
                  <TabsTrigger value="payload">Payload nghiệp vụ</TabsTrigger>
                </TabsList>
                <TabsContent value="response" className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Nội dung endpoint trả về</p>
                      <p className="text-xs text-muted-foreground">JSON được định dạng tự động; nội dung lưu tối đa 4 KB.</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy(formatRawValue(selectedWebhookLog.response, ""), "Đã sao chép dữ liệu phản hồi.")} disabled={!selectedWebhookLog.response}>
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Sao chép
                    </Button>
                  </div>
                  <pre className="max-h-[380px] min-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-slate-950 p-4 font-mono text-xs leading-5 text-slate-100">{formatRawValue(selectedWebhookLog.response, "(Endpoint không trả dữ liệu)")}</pre>
                  {selectedWebhookLog.error_code || selectedWebhookLog.error ? (
                    <p className="rounded-md border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {[selectedWebhookLog.error_code, selectedWebhookLog.error].filter(Boolean).join(": ")}
                    </p>
                  ) : null}
                </TabsContent>
                <TabsContent value="payload" className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Payload nghiệp vụ đã gửi</p>
                      <p className="text-xs text-muted-foreground">Đây là dữ liệu nằm trong trường `payload` của webhook envelope.</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy(formatRawValue(selectedWebhookLog.payload, "{}"), "Đã sao chép payload.")}>
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Sao chép
                    </Button>
                  </div>
                  <pre className="max-h-[380px] min-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-slate-950 p-4 font-mono text-xs leading-5 text-slate-100">{formatRawValue(selectedWebhookLog.payload, "{}")}</pre>
                </TabsContent>
              </Tabs>

              <div className="rounded-lg border px-3 py-2">
                <p className="text-xs text-muted-foreground">Delivery ID</p>
                <p className="mt-1 break-all font-mono text-xs">{selectedWebhookLog.delivery_id}</p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deletingWebhook}
        onOpenChange={(open) => !open && setDeletingWebhook(null)}
        title="Xóa webhook"
        description={`Bạn có chắc chắn muốn xóa webhook "${deletingWebhook?.name ?? ""}"?`}
        onConfirm={() => {
          if (deletingWebhook) {
            deleteWebhookMutation.mutate(deletingWebhook.id);
            setDeletingWebhook(null);
          }
        }}
        confirmText="Xóa"
        cancelText="Hủy"
      />

      <ConfirmDialog
        open={!!deletingApiToken}
        onOpenChange={(open) => !open && setDeletingApiToken(null)}
        title="Thu hồi API token"
        description={`Bạn có chắc chắn muốn thu hồi token "${deletingApiToken?.name}"?`}
        onConfirm={() => {
          if (deletingApiToken) {
            revokeApiTokenMutation.mutate(deletingApiToken.id);
            setDeletingApiToken(null);
          }
        }}
        confirmText="Thu hồi"
        cancelText="Hủy"
      />
    </div>
  );
}
