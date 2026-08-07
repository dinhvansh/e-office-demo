'use client';

import { useEffect, useState } from 'react';
import PDFCoreViewer from '@/components/pdf/PDFCoreViewer';
import { useAuth } from '@/components/providers/auth-provider';

interface SimplePDFViewerProps {
  pdfUrl: string;
}

export default function SimplePDFViewer({ pdfUrl }: SimplePDFViewerProps) {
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
          setError(loadError.message || 'Failed to load PDF');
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
    <div className="h-[calc(100vh-180px)] min-h-[640px] max-h-[900px] overflow-hidden">
      <PDFCoreViewer
        pdfUrl={blobUrl}
        fitMode="width"
        loading={loading}
        error={error}
        loadingLabel="Đang tải PDF..."
        errorTitle="Không thể tải PDF"
        enableDragPan
      />
    </div>
  );
}
