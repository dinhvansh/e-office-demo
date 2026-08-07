"use client";

import { ChangeEvent, DragEvent, useRef, useState } from "react";
import { FileText, Paperclip, Plus, UploadCloud, X } from "lucide-react";

import { Button } from "@/components/ui/button";

interface AttachmentsSectionProps {
  files: File[];
  onChange: (files: File[]) => void;
}

const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "gif"];

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentsSection({ files, onChange }: AttachmentsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");

  const appendFiles = (selectedFiles: File[]) => {
    setError("");
    if (files.length + selectedFiles.length > MAX_FILES) {
      setError(`Tối đa ${MAX_FILES} tệp đính kèm.`);
      return;
    }
    const invalidType = selectedFiles.find((file) => !ACCEPTED_EXTENSIONS.includes(file.name.split(".").pop()?.toLowerCase() || ""));
    if (invalidType) {
      setError(`Định dạng của “${invalidType.name}” chưa được hỗ trợ.`);
      return;
    }
    const oversized = selectedFiles.find((file) => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setError(`“${oversized.name}” vượt quá 10 MB.`);
      return;
    }
    onChange([...files, ...selectedFiles]);
  };

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    appendFiles(Array.from(event.target.files || []));
    event.target.value = "";
  };
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    appendFiles(Array.from(event.dataTransfer.files || []));
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Paperclip className="h-4 w-4 text-violet-600" />Tài liệu tham khảo</h3>
        <p className="mt-1 text-xs text-slate-500">Tối đa 5 tệp, 10 MB mỗi tệp. Hỗ trợ PDF, Office và ảnh thông dụng.</p>
      </div>

      <div onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop} className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${isDragging ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50"}`}>
        <UploadCloud className="mx-auto h-8 w-8 text-slate-400" />
        <p className="mt-2 text-sm font-medium text-slate-700">Kéo và thả tệp vào đây</p>
        <p className="mt-1 text-xs text-slate-500">hoặc</p>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => fileInputRef.current?.click()} disabled={files.length >= MAX_FILES}><Plus className="mr-2 h-4 w-4" />Chọn tệp</Button>
        <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileSelect} accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif" />
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

      {files.length > 0 && <div className="space-y-2">{files.map((file, index) => (
        <div key={`${file.name}-${file.size}-${index}`} className="flex items-center gap-3 rounded-lg border bg-white p-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-900">{file.name}</span><span className="text-xs text-slate-500">{formatFileSize(file.size)} · Sẵn sàng tải lên</span></span>
          <button type="button" onClick={() => onChange(files.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Xóa ${file.name}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50"><X className="h-4 w-4" /></button>
        </div>
      ))}<p className="text-right text-xs text-slate-500">{files.length}/{MAX_FILES} tệp</p></div>}
    </section>
  );
}
