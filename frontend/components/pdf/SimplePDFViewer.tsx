"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { pctToPx } from "@/lib/coordinate.helper";
import {
  getResolvedFieldLabel,
  type SignFieldType,
} from "@/lib/sign-field.helper";

const PDFCoreViewer = dynamic(() => import("@/components/pdf/PDFCoreViewer"), {
  ssr: false,
  loading: () => <p role="status" className="p-4 text-sm">Đang mở PDF…</p>,
});

export interface SimplePDFPreviewField {
  id: number;
  type: SignFieldType;
  pageIndex: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  assigned_signer_id?: number | null;
  label?: string;
}

interface SimplePDFViewerProps {
  pdfUrl: string;
  previewFields?: SimplePDFPreviewField[];
  loadingLabel?: string;
}

export default function SimplePDFViewer({
  pdfUrl,
  previewFields = [],
  loadingLabel = "Đang tải PDF...",
}: SimplePDFViewerProps) {
  const { fetchMedia } = useAuth();
  const [result, setResult] = useState<{ source: string; url?: string; error?: string } | null>(null);
  const localBlob = pdfUrl.startsWith("blob:");

  useEffect(() => {
    if (!pdfUrl || localBlob) return;
    const controller = new AbortController();
    let ownedUrl: string | undefined;

    const loadPdf = async () => {
      try {
        const blob = await fetchMedia(pdfUrl, { signal: controller.signal });
        if (controller.signal.aborted) return;
        ownedUrl = URL.createObjectURL(blob);
        setResult({ source: pdfUrl, url: ownedUrl });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ source: pdfUrl, error: error instanceof Error ? error.message : "Không thể tải PDF" });
        }
      }
    };

    void loadPdf();

    return () => {
      controller.abort();
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [fetchMedia, localBlob, pdfUrl]);

  const current = result?.source === pdfUrl ? result : null;

  return (
    <div className="h-[62dvh] min-h-[420px] max-h-[620px] overflow-hidden sm:h-[calc(100vh-180px)] sm:min-h-[640px] sm:max-h-[900px]">
      <PDFCoreViewer
        pdfUrl={localBlob ? pdfUrl : current?.url}
        fitMode="width"
        loading={!localBlob && !current}
        error={current?.error}
        loadingLabel={loadingLabel}
        errorTitle="Không thể tải PDF"
        enableDragPan
        enableTouchGestures
        compactMobileToolbar
        renderOverlay={
          previewFields.length
            ? ({ pageNumber, pageWidth, pageHeight }) => (
                <div className="pointer-events-none absolute inset-0">
                  {previewFields
                    .filter((field) => field.pageIndex === pageNumber - 1)
                    .map((field) => {
                      const box = pctToPx(field, pageWidth, pageHeight);
                      const isSignature = field.type === "signature";
                      return (
                        <div
                          key={field.id}
                          className={`absolute flex items-center justify-center overflow-hidden rounded border-2 shadow-sm ${
                            isSignature
                              ? "border-blue-600 bg-blue-50/90 text-blue-700"
                              : "border-amber-500 bg-amber-50/90 text-amber-700"
                          }`}
                          style={{
                            left: `${box.left}px`,
                            top: `${box.top}px`,
                            width: `${box.width}px`,
                            height: `${box.height}px`,
                          }}
                          aria-label={getResolvedFieldLabel(field)}
                        >
                          <span className="truncate px-1 text-[10px] font-semibold">
                            {isSignature
                              ? "Vị trí ký"
                              : getResolvedFieldLabel(field)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )
            : undefined
        }
      />
    </div>
  );
}
