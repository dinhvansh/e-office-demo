"use client";

import { useEffect, useState } from "react";
import PDFCoreViewer from "@/components/pdf/PDFCoreViewer";
import { useAuth } from "@/components/providers/auth-provider";
import { pctToPx } from "@/lib/coordinate.helper";
import {
  getResolvedFieldLabel,
  type SignFieldType,
} from "@/lib/sign-field.helper";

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
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfUrl) return;

    let isMounted = true;

    const loadPdf = async () => {
      try {
        setLoading(true);
        setError(null);

        const blob = await fetchMedia(pdfUrl);
        const nextBlobUrl = URL.createObjectURL(blob);

        if (!isMounted) {
          URL.revokeObjectURL(nextBlobUrl);
          return;
        }

        setBlobUrl((current) => {
          if (current) {
            URL.revokeObjectURL(current);
          }
          return nextBlobUrl;
        });
      } catch (loadError: any) {
        if (isMounted) {
          setError(loadError.message || "Failed to load PDF");
          setBlobUrl((current) => {
            if (current) {
              URL.revokeObjectURL(current);
            }
            return null;
          });
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadPdf();

    return () => {
      isMounted = false;
    };
  }, [fetchMedia, pdfUrl]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  return (
    <div className="h-[62dvh] min-h-[420px] max-h-[620px] overflow-hidden sm:h-[calc(100vh-180px)] sm:min-h-[640px] sm:max-h-[900px]">
      <PDFCoreViewer
        pdfUrl={blobUrl}
        fitMode="width"
        loading={loading}
        error={error}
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
