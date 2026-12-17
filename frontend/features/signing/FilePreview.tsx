"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

const Viewer = dynamic(() => import("@/components/pdf/PDFCoreViewer"), {
  ssr: false, loading: () => <p role="status" className="p-4 text-sm">Đang mở PDF…</p>,
});

export function FilePreview({ file }: { file: File }) {
  const [source, setSource] = useState<{ file: File; url: string } | null>(null);
  const mountPreview = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const url = URL.createObjectURL(file);
    setSource({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <section ref={mountPreview} aria-label="Xem trước PDF" className="h-[48dvh] min-h-72 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 lg:max-h-[560px]">
      {source?.file === file && <Viewer key={source.url} pdfUrl={source.url} compactMobileToolbar enableTouchGestures enableDragPan
        minScale={0.1} backgroundClassName="bg-slate-100" toolbarClassName="border-b bg-white" />}
    </section>
  );
}
