"use client";

import { ClipboardEvent, useMemo, useState } from "react";
import { Bug, Copy, ImagePlus, Mail, MessageSquareText, X } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const FEEDBACK_EMAIL = process.env.NEXT_PUBLIC_FEEDBACK_EMAIL || "vanqn95@gmail.com";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

type PastedImage = {
  name: string;
  type: string;
  size: number;
  dataUrl: string;
};

export function FeedbackButton({ inHeader = false }: { inHeader?: boolean }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"feedback" | "bug">("feedback");
  const [message, setMessage] = useState("");
  const [image, setImage] = useState<PastedImage | null>(null);

  const report = useMemo(() => {
    if (typeof window === "undefined") return "";
    return [
      message.trim(),
      "",
      "--- Thông tin tự động ---",
      `Loại: ${kind === "bug" ? "Báo lỗi" : "Góp ý"}`,
      `Tài khoản: ${user?.email || "Chưa đăng nhập"}`,
      `Trang: ${window.location.href}`,
      `Trình duyệt: ${navigator.userAgent}`,
      `Thời gian: ${new Date().toISOString()}`,
      image ? `Ảnh đính kèm: ${image.name} (${Math.ceil(image.size / 1024)} KB)` : "Ảnh đính kèm: Không có",
    ].join("\n");
  }, [image, kind, message, user?.email]);

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = Array.from(event.clipboardData.items)
      .find((item) => item.kind === "file" && item.type.startsWith("image/"))
      ?.getAsFile();
    if (!file) return;
    event.preventDefault();
    if (file.size > MAX_IMAGE_SIZE) {
      toast.error("Ảnh chụp không được vượt quá 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImage({
        name: file.name || `anh-loi-${Date.now()}.png`,
        type: file.type || "image/png",
        size: file.size,
        dataUrl: String(reader.result),
      });
      toast.success("Đã dán ảnh chụp vào phản hồi.");
    };
    reader.onerror = () => toast.error("Không thể đọc ảnh từ clipboard.");
    reader.readAsDataURL(file);
  };

  const validate = () => {
    if (message.trim().length < 10) {
      toast.error("Vui lòng mô tả ít nhất 10 ký tự.");
      return false;
    }
    return true;
  };

  const downloadImage = () => {
    if (!image) return;
    const anchor = document.createElement("a");
    anchor.href = image.dataUrl;
    anchor.download = image.name;
    anchor.click();
  };

  const sendEmail = async () => {
    if (!validate()) return;
    const subject = `[E-Office Beta] ${kind === "bug" ? "Báo lỗi" : "Góp ý"}`;
    let imageInstruction = "";
    if (image) {
      try {
        const blob = await fetch(image.dataUrl).then((response) => response.blob());
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
        imageInstruction = "\n\nẢnh chụp đã được sao chép. Hãy nhấn Ctrl+V trong email để đính kèm.";
      } catch {
        downloadImage();
        imageInstruction = "\n\nẢnh chụp đã được tải xuống. Hãy đính kèm tệp ảnh vào email.";
      }
    }
    window.location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(report + imageInstruction)}`;
    setOpen(false);
  };

  const copyReport = async () => {
    if (!validate()) return;
    try {
      await navigator.clipboard.writeText(report);
      toast.success("Đã sao chép nội dung phản hồi.");
    } catch {
      toast.error("Không thể sao chép tự động. Hãy chọn “Gửi bằng email”.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {inHeader ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("home.feedback")}
            title={t("home.feedback")}
            className="h-9 w-9 text-slate-600"
          >
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          </Button>
        ) : (
          <button
            type="button"
            className={`fixed right-4 z-40 items-center gap-2 rounded-full bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2 md:bottom-6 md:right-6 inline-flex bottom-20`}
            aria-label="Gửi phản hồi hoặc báo lỗi"
          >
            <MessageSquareText className="h-5 w-5" />
            <span className="hidden sm:inline">Phản hồi / Báo lỗi</span>
          </button>
        )}
      </DialogTrigger>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Gửi phản hồi / Báo lỗi</DialogTitle>
            <DialogDescription>
              Nội dung sẽ được gửi đến nhóm phát triển kèm trang hiện tại và thông tin trình duyệt.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant={kind === "feedback" ? "default" : "outline"}
                onClick={() => setKind("feedback")}
              >
                <MessageSquareText /> Góp ý
              </Button>
              <Button
                type="button"
                variant={kind === "bug" ? "default" : "outline"}
                onClick={() => setKind("bug")}
              >
                <Bug /> Báo lỗi
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedback-message">Nội dung *</Label>
              <Textarea
                id="feedback-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onPaste={handlePaste}
                rows={6}
                placeholder={kind === "bug"
                  ? "Bạn đang làm gì, lỗi xảy ra thế nào và kết quả mong đợi là gì?"
                  : "Điểm nào hữu ích hoặc cần cải thiện?"}
              />
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ImagePlus className="h-4 w-4" />
                Bấm vào ô trên rồi nhấn Ctrl+V để dán ảnh chụp màn hình (tối đa 5 MB).
              </p>
              {image && (
                <div className="relative overflow-hidden rounded-xl border bg-muted">
                  <div
                    className="h-44 bg-contain bg-center bg-no-repeat"
                    style={{ backgroundImage: `url(${image.dataUrl})` }}
                    role="img"
                    aria-label={`Ảnh phản hồi ${image.name}`}
                  />
                  <div className="flex items-center justify-between gap-3 border-t bg-background/95 px-3 py-2">
                    <span className="min-w-0 truncate text-xs">
                      {image.name} · {Math.ceil(image.size / 1024)} KB
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setImage(null)}
                      aria-label="Xóa ảnh đã dán"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Email nhận phản hồi: {FEEDBACK_EMAIL}
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={copyReport}>
              <Copy /> Sao chép
            </Button>
            <Button type="button" onClick={sendEmail}>
              <Mail /> Gửi bằng email
            </Button>
          </DialogFooter>
        </DialogContent>
    </Dialog>
  );
}
