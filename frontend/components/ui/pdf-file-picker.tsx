"use client";

import { useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  file: File | null;
  disabled: boolean;
  large?: boolean;
  onChange: (file: File | null) => void;
};

export function PdfFilePicker({ id, file, disabled, large, onChange }: Props) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  function select(files: FileList | null) {
    if (disabled || !files?.length) return;
    if (files.length !== 1) return setError(t("pdf.single"));
    const next = files[0];
    if (!next.size || !/\.pdf$/i.test(next.name) || (next.type && next.type !== "application/pdf")) {
      setError(t("documents.library.invalidPdf"));
      return;
    }
    setError("");
    onChange(next);
  }

  return (
    <div className={cn("min-w-0 space-y-2", large && !file && "flex flex-1 flex-col")}>
      <input ref={input} type="file" className="hidden" id={id} accept=".pdf,application/pdf"
        aria-label={t("pdf.select")} disabled={disabled}
        onChange={event => { select(event.currentTarget.files); event.currentTarget.value = ""; }} />
      <div className={cn("flex min-w-0 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 p-4 text-center sm:flex-row sm:justify-start sm:gap-4 sm:p-6 sm:text-left",
        large && !file && "min-h-44 flex-1 gap-4 rounded-xl sm:flex-col sm:justify-center sm:text-center lg:min-h-80",
        large && file && "flex-row flex-wrap justify-start gap-2 p-3 text-left sm:p-3",
        dragging && "border-blue-600 bg-blue-100", file && !dragging && "border-solid border-slate-200 bg-slate-50")}
        onDragOver={event => {
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? "none" : "copy";
          if (!disabled) setDragging(true);
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
        }}
        onDrop={event => { event.preventDefault(); setDragging(false); select(event.dataTransfer.files); }}>
        <span className={cn("rounded-xl bg-blue-100 p-3 text-blue-700", large && !file && "rounded-2xl p-4", large && file && "p-2")} aria-hidden>
          {file ? <FileText size={24} /> : <Upload size={large ? 32 : 24} />}
        </span>
        <div className={cn("min-w-0 max-w-full flex-1 space-y-1", large && !file && "flex-none")} aria-live="polite">
          {file ? <>
            <p className="[overflow-wrap:anywhere] text-sm font-semibold text-slate-900">{file.name}</p>
            <p className="text-xs text-slate-600">PDF · {file.size < 1048576 ? Math.ceil(file.size / 1024) + " KB" : (file.size / 1048576).toFixed(2) + " MB"}</p>
          </> : <p className="font-semibold text-slate-900">
            <span className="hidden sm:inline">{t("pdf.drop")}</span>
            <span className="sm:hidden">{t("pdf.select")}</span>
          </p>}
          {large && !file && <p className="text-xs font-normal text-slate-500">{t("pdf.previewLocal")}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" ref={choose} disabled={disabled} variant={file ? "outline" : "default"}
            onClick={() => input.current?.click()}>{t(file ? "pdf.change" : "pdf.upload")}</Button>
          {file && <Button type="button" variant="ghost" size="icon" disabled={disabled} aria-label={t("pdf.remove")}
            onClick={() => { setError(""); onChange(null); choose.current?.focus(); }}><X size={18} /></Button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
