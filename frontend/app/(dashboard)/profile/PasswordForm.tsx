import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { TranslationKey } from "@/i18n";

export function PasswordForm() {
  const { fetchJson, user } = useAuth();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const oldPassword = data.get("current");
    const newPassword = data.get("next");
    if (newPassword !== data.get("confirm")) return setMessage("profile.mismatch");
    if (oldPassword === newPassword) return setMessage("profile.unchanged");
    setMessage(null);
    setBusy(true);
    try {
      await fetchJson("/users/change-password", {
        method: "POST",
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      form.reset();
      setMessage("profile.changed");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      setMessage(reason === "Invalid old password" ? "profile.incorrect"
        : reason === "Tài khoản dùng thử không thể đổi mật khẩu" ? "profile.locked" : "profile.changeFailed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader><CardTitle>{t("profile.password")}</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={submit} onInput={() => setMessage(null)} className="max-w-md space-y-4">
          <input hidden readOnly autoComplete="username" value={user?.email ?? ""} />
          {(["current", "next", "confirm"] as const).map(name => (
            <div key={name} className="space-y-2">
              <Label htmlFor={"password-" + name}>
                {t(name === "current" ? "profile.currentPassword" : name === "next" ? "profile.newPassword" : "profile.confirmPassword")}
              </Label>
              <Input id={"password-" + name} type="password" name={name} disabled={busy} required
                minLength={name === "current" ? 1 : 6} autoComplete={name === "current" ? "current-password" : "new-password"}
                aria-describedby={name === "next" ? "password-hint" : undefined} />
              {name === "next" && <p id="password-hint" className="text-xs text-slate-600">{t("profile.minimum")}</p>}
            </div>
          ))}
          {message && (message === "profile.changed"
            ? <p role="status" className="text-sm text-emerald-700">{t(message)}</p>
            : <p role="alert" className="text-sm text-red-700">{t(message)}</p>)}
          <Button type="submit" disabled={busy}><KeyRound className="mr-2 h-4 w-4" />{t(busy ? "common.saving" : "profile.password")}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
