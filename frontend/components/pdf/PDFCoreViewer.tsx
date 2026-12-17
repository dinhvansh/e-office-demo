'use client';

import { ReactNode, MouseEvent as ReactMouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import * as pdfjsLib from 'pdfjs-dist';

if (typeof window !== 'undefined') {
  // Keep the PDF.js worker in the production bundle. PDF.js 5 publishes an
  // ESM worker (`.mjs`); using the obsolete CDN `.js` path left the viewer
  // permanently blank whenever that request returned 404 or the CDN was
  // unavailable.
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
}

interface OverlayContext {
  pageNumber: number;
  totalPages: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
}

interface CanvasClickContext extends OverlayContext {
  event: ReactMouseEvent<HTMLCanvasElement>;
}

interface PDFCoreViewerProps {
  pdfUrl?: string | null;
  withCredentials?: boolean;
  fitMode?: 'width' | 'page';
  loading?: boolean;
  error?: string | null;
  loadingLabel?: string;
  errorTitle?: string;
  minScale?: number;
  maxScale?: number;
  fitPadding?: number;
  backgroundClassName?: string;
  toolbarClassName?: string;
  compactMobileToolbar?: boolean;
  enableDragPan?: boolean;
  enableTouchGestures?: boolean;
  canvasCursor?: string;
  onCanvasClick?: (context: CanvasClickContext) => void;
  renderOverlay?: (context: OverlayContext) => ReactNode;
  requestedPage?: number | null;
}

export default function PDFCoreViewer({
  pdfUrl,
  withCredentials = false,
  fitMode = 'page',
  loading = false,
  error = null,
  loadingLabel = 'Đang tải PDF...',
  errorTitle = 'Không thể tải PDF',
  minScale = 0.35,
  maxScale = 2.5,
  fitPadding = 16,
  backgroundClassName = 'bg-gray-100',
  toolbarClassName = 'border-b bg-gray-50',
  compactMobileToolbar = false,
  enableDragPan = false,
  enableTouchGestures = false,
  canvasCursor = 'default',
  onCanvasClick,
  renderOverlay,
  requestedPage,
}: PDFCoreViewerProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<any>(null);
  const renderVersionRef = useRef(0);
  const fitFrameRef = useRef<number | null>(null);
  const fitRequestVersionRef = useRef(0);
  const isAutoFitEnabledRef = useRef(true);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchStateRef = useRef<{
    distance: number;
    startScale: number;
    contentX: number;
    contentY: number;
  } | null>(null);
  const suppressCanvasClickRef = useRef(false);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const [isAutoFitEnabled, setIsAutoFitEnabled] = useState(true);
  const [autoFitTick, setAutoFitTick] = useState(0);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });
  const [viewerError, setViewerError] = useState<string | null>(null);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  const goToPage = useCallback((page: number) => {
    const nextPage = Math.min(Math.max(totalPages, 1), Math.max(1, page));
    setCurrentPage(nextPage);
    setPageInput(String(nextPage));
  }, [totalPages]);

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    goToPage(Number.isFinite(parsed) ? parsed : currentPage);
  };

  useEffect(() => {
    if (!requestedPage || totalPages <= 0) return;
    queueMicrotask(() => goToPage(requestedPage));
  }, [goToPage, requestedPage, totalPages]);

  const getAvailableWidth = useCallback(() => {
    const container = containerRef.current;
    if (!container) return 280;

    const styles = window.getComputedStyle(container);
    const paddingLeft = Number.parseFloat(styles.paddingLeft || '0') || 0;
    const paddingRight = Number.parseFloat(styles.paddingRight || '0') || 0;
    return Math.max(280, container.clientWidth - paddingLeft - paddingRight - fitPadding);
  }, [fitPadding]);

  const getAvailableHeight = useCallback(() => {
    const container = containerRef.current;
    if (!container) return 640;

    const styles = window.getComputedStyle(container);
    const paddingTop = Number.parseFloat(styles.paddingTop || '0') || 0;
    const paddingBottom = Number.parseFloat(styles.paddingBottom || '0') || 0;
    return Math.max(320, container.clientHeight - paddingTop - paddingBottom - fitPadding);
  }, [fitPadding]);

  useEffect(() => {
    isAutoFitEnabledRef.current = isAutoFitEnabled;
  }, [isAutoFitEnabled]);

  useEffect(() => {
    if (!pdfUrl) {
      void Promise.resolve().then(() => {
        setPdfDoc(null);
        setTotalPages(0);
        setCurrentPage(1);
        setPageInput('1');
        setViewerError(null);
      });
      return;
    }

    let cancelled = false;
    const loadingTask = pdfjsLib.getDocument(
      withCredentials ? { url: pdfUrl, withCredentials: true } : pdfUrl,
    );

    const loadPdf = async () => {
      try {
        setViewerError(null);
        const doc = await loadingTask.promise;
        if (cancelled) return;
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setCurrentPage(1);
        setPageInput('1');
      } catch (loadError) {
        console.error('Error loading PDF document:', loadError);
        if (!cancelled) {
          setPdfDoc(null);
          setTotalPages(0);
          setViewerError('Không thể tải hoặc hiển thị PDF. Vui lòng thử lại.');
        }
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      void loadingTask.destroy();
    };
  }, [pdfUrl, withCredentials]);

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const triggerAutoFit = () => {
      if (!isAutoFitEnabled) return;
      setAutoFitTick((tick) => tick + 1);
    };

    triggerAutoFit();

    const resizeObserver = new ResizeObserver(() => {
      triggerAutoFit();
    });

    resizeObserver.observe(container);
    window.addEventListener('resize', triggerAutoFit);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', triggerAutoFit);
    };
  }, [isAutoFitEnabled, loading, pdfUrl, error, viewerError]);

  useEffect(() => {
    if (!pdfDoc || !containerRef.current || !isAutoFitEnabled) return;

    const requestVersion = ++fitRequestVersionRef.current;

    const fitDocument = async () => {
      const page = await pdfDoc.getPage(currentPage);
      if (!isAutoFitEnabledRef.current || requestVersion !== fitRequestVersionRef.current) return;
      const viewport = page.getViewport({ scale: 1 });
      const availableWidth = getAvailableWidth();
      const fitWidthScale = availableWidth / viewport.width;
      const fitScale = fitMode === 'page'
        ? Math.min(fitWidthScale, getAvailableHeight() / viewport.height)
        : fitWidthScale;
      if (!isAutoFitEnabledRef.current || requestVersion !== fitRequestVersionRef.current) return;
      setScale(Math.max(minScale, Math.min(maxScale, fitScale)));
    };

    fitFrameRef.current = requestAnimationFrame(() => {
      fitDocument();
    });

    return () => {
      if (fitFrameRef.current !== null) {
        cancelAnimationFrame(fitFrameRef.current);
        fitFrameRef.current = null;
      }
    };
  }, [autoFitTick, currentPage, fitMode, getAvailableHeight, getAvailableWidth, isAutoFitEnabled, maxScale, minScale, pdfDoc]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    const renderPage = async () => {
      try {
        const renderVersion = ++renderVersionRef.current;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {}
          renderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(currentPage);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        context.clearRect(0, 0, canvas.width, canvas.height);
        setPageSize({ width: viewport.width, height: viewport.height });
        requestAnimationFrame(() => {
          const rect = canvas.getBoundingClientRect();
          setDisplaySize({ width: rect.width, height: rect.height });
        });

        const renderTask = page.render({ canvasContext: context, viewport });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (renderTaskRef.current === renderTask) {
          renderTaskRef.current = null;
        }
        if (renderVersion !== renderVersionRef.current) return;
      } catch (renderError) {
        if ((renderError as { name?: string })?.name !== 'RenderingCancelledException') {
          console.error('Error rendering PDF page:', renderError);
        }
      }
    };

    renderPage();

    return () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {}
        renderTaskRef.current = null;
      }
    };
  }, [currentPage, pdfDoc, scale]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const updateDisplaySize = () => {
      const rect = canvas.getBoundingClientRect();
      setDisplaySize({ width: rect.width, height: rect.height });
    };

    updateDisplaySize();

    const resizeObserver = new ResizeObserver(() => {
      updateDisplaySize();
    });

    resizeObserver.observe(canvas);
    window.addEventListener('resize', updateDisplaySize);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateDisplaySize);
    };
  }, [currentPage]);

  const overlaySize =
    displaySize.width > 0 && displaySize.height > 0 ? displaySize : pageSize;

  const overlayContext: OverlayContext = {
    pageNumber: currentPage,
    totalPages,
    pageWidth: overlaySize.width,
    pageHeight: overlaySize.height,
    scale,
  };

  const handleZoomIn = () => {
    fitRequestVersionRef.current += 1;
    if (fitFrameRef.current !== null) {
      cancelAnimationFrame(fitFrameRef.current);
      fitFrameRef.current = null;
    }
    setIsAutoFitEnabled(false);
    setScale((current) => Math.min(current + 0.2, maxScale));
  };

  const handleZoomOut = () => {
    fitRequestVersionRef.current += 1;
    if (fitFrameRef.current !== null) {
      cancelAnimationFrame(fitFrameRef.current);
      fitFrameRef.current = null;
    }
    setIsAutoFitEnabled(false);
    setScale((current) => Math.max(current - 0.2, minScale));
  };

  const handleFit = async () => {
    if (!pdfDoc || !containerRef.current) return;
    const page = await pdfDoc.getPage(currentPage);
    const viewport = page.getViewport({ scale: 1 });
    const availableWidth = getAvailableWidth();
    const fitWidthScale = availableWidth / viewport.width;
    const fitScale = fitMode === 'page'
      ? Math.min(fitWidthScale, getAvailableHeight() / viewport.height)
      : fitWidthScale;
    setIsAutoFitEnabled(true);
    setScale(Math.max(minScale, Math.min(maxScale, fitScale)));
  };

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      fitRequestVersionRef.current += 1;
      if (fitFrameRef.current !== null) {
        cancelAnimationFrame(fitFrameRef.current);
        fitFrameRef.current = null;
      }
      setIsAutoFitEnabled(false);
      const step = event.deltaY < 0 ? 0.1 : -0.1;
      setScale((current) => Math.max(minScale, Math.min(maxScale, current + step)));
    };

    viewer.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => viewer.removeEventListener('wheel', handleWheel, true);
  }, [loading, maxScale, minScale, pdfUrl]);

  useEffect(() => {
    if (!enableTouchGestures || !containerRef.current) return;

    const container = containerRef.current;
    const pointers = touchPointersRef.current;
    const distanceBetweenPointers = () => {
      const [first, second] = Array.from(pointers.values());
      if (!first || !second) return 0;
      return Math.hypot(second.x - first.x, second.y - first.y);
    };
    const midpoint = () => {
      const [first, second] = Array.from(pointers.values());
      if (!first || !second) return { x: 0, y: 0 };
      const rect = container.getBoundingClientRect();
      return {
        x: (first.x + second.x) / 2 - rect.left,
        y: (first.y + second.y) / 2 - rect.top,
      };
    };
    const disableAutoFit = () => {
      fitRequestVersionRef.current += 1;
      if (fitFrameRef.current !== null) {
        cancelAnimationFrame(fitFrameRef.current);
        fitFrameRef.current = null;
      }
      setIsAutoFitEnabled(false);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size !== 2) return;

      event.preventDefault();
      disableAutoFit();
      suppressCanvasClickRef.current = true;
      container.dataset.pinching = 'true';
      const center = midpoint();
      const startScale = scaleRef.current;
      pinchStateRef.current = {
        distance: Math.max(distanceBetweenPointers(), 1),
        startScale,
        contentX: (container.scrollLeft + center.x) / Math.max(startScale, 0.01),
        contentY: (container.scrollTop + center.y) / Math.max(startScale, 0.01),
      };
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const pinch = pinchStateRef.current;
      if (pointers.size < 2 || !pinch) return;

      event.preventDefault();
      const center = midpoint();
      const nextScale = Math.max(
        minScale,
        Math.min(
          maxScale,
          pinch.startScale * (distanceBetweenPointers() / pinch.distance),
        ),
      );
      scaleRef.current = nextScale;
      setScale(nextScale);
      requestAnimationFrame(() => {
        container.scrollLeft = pinch.contentX * nextScale - center.x;
        container.scrollTop = pinch.contentY * nextScale - center.y;
      });
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      pointers.delete(event.pointerId);
      if (pointers.size >= 2) return;
      pinchStateRef.current = null;
      delete container.dataset.pinching;
      window.setTimeout(() => {
        suppressCanvasClickRef.current = false;
      }, 250);
    };

    container.addEventListener('pointerdown', handlePointerDown, {
      passive: false,
      capture: true,
    });
    container.addEventListener('pointermove', handlePointerMove, {
      passive: false,
      capture: true,
    });
    container.addEventListener('pointerup', handlePointerEnd, true);
    container.addEventListener('pointercancel', handlePointerEnd, true);

    return () => {
      container.removeEventListener('pointerdown', handlePointerDown, true);
      container.removeEventListener('pointermove', handlePointerMove, true);
      container.removeEventListener('pointerup', handlePointerEnd, true);
      container.removeEventListener('pointercancel', handlePointerEnd, true);
      pointers.clear();
      pinchStateRef.current = null;
      delete container.dataset.pinching;
    };
  }, [enableTouchGestures, loading, maxScale, minScale, pdfUrl]);

  useEffect(() => {
    if (!enableDragPan || !containerRef.current) return;

    const container = containerRef.current;

    const handleMouseMove = (event: MouseEvent) => {
      if (!panStateRef.current) return;
      const deltaX = event.clientX - panStateRef.current.startX;
      const deltaY = event.clientY - panStateRef.current.startY;
      container.scrollLeft = panStateRef.current.scrollLeft - deltaX;
      container.scrollTop = panStateRef.current.scrollTop - deltaY;
    };

    const handleMouseUp = () => {
      panStateRef.current = null;
      container.style.cursor = enableDragPan ? 'grab' : 'default';
      container.style.userSelect = '';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [enableDragPan, loading, pdfUrl]);

  if (loading) {
    return (
      <div className={`flex h-full items-center justify-center ${backgroundClassName}`}>
        <div className="text-center text-gray-600">{loadingLabel}</div>
      </div>
    );
  }

  const resolvedError = error ?? viewerError;

  if (resolvedError) {
    return (
      <div className={`flex h-full items-center justify-center ${backgroundClassName}`}>
        <div className="text-center text-red-500">
          <p className="font-semibold">{errorTitle}</p>
          <p className="text-sm">{resolvedError}</p>
        </div>
      </div>
    );
  }

  if (!pdfUrl) {
    return (
      <div className={`flex h-full items-center justify-center ${backgroundClassName}`}>
        <div className="text-center text-gray-500">Không có PDF để hiển thị</div>
      </div>
    );
  }

  return (
    <div ref={viewerRef} className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-white shadow-sm">
      <div className={`shrink-0 flex items-center justify-between ${compactMobileToolbar ? 'flex-nowrap gap-1 overflow-x-auto p-2 sm:gap-3 sm:p-4' : 'flex-wrap gap-3 p-3 sm:p-4'} ${toolbarClassName}`}>
        <div className={`flex min-w-0 items-center ${compactMobileToolbar ? 'gap-1 sm:gap-2' : 'gap-2'}`}>
          <Button type="button" variant="outline" size="sm" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Trang trước" className={compactMobileToolbar ? 'hidden sm:inline-flex' : undefined}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <label className="flex items-center gap-1 text-sm text-slate-600">
            <span>Trang</span>
            <input
              type="number"
              min={1}
              max={Math.max(totalPages, 1)}
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onBlur={commitPageInput}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                commitPageInput();
                event.currentTarget.blur();
              }}
              aria-label="Đi tới trang"
              className={`h-8 rounded-md border border-slate-300 bg-white px-2 text-center text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${compactMobileToolbar ? 'w-10 sm:w-14' : 'w-14'}`}
            />
            <span>/ {totalPages || 1}</span>
          </label>
          <Button type="button" variant="outline" size="sm" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= totalPages} aria-label="Trang sau" className={compactMobileToolbar ? 'hidden sm:inline-flex' : undefined}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className={`flex shrink-0 items-center ${compactMobileToolbar ? 'gap-1 sm:gap-2' : 'gap-2'}`}>
          <Button type="button" variant="outline" size="sm" onClick={handleZoomOut} aria-label="Thu nhỏ PDF" className={compactMobileToolbar ? 'h-9 w-9 shrink-0 p-0' : undefined}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className={`${compactMobileToolbar ? 'min-w-10 sm:min-w-[56px]' : 'min-w-[56px]'} text-center text-sm`}>{Math.round(scale * 100)}%</span>
          <Button type="button" variant="outline" size="sm" onClick={handleZoomIn} aria-label="Phóng to PDF" className={compactMobileToolbar ? 'h-9 w-9 shrink-0 p-0' : undefined}>
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleFit} aria-label={fitMode === 'page' ? 'Vừa một trang' : 'Vừa chiều ngang'} title={fitMode === 'page' ? 'Vừa một trang' : 'Vừa chiều ngang'} className={compactMobileToolbar ? 'h-9 w-9 shrink-0 p-0' : undefined}>
            <Maximize2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {compactMobileToolbar && enableTouchGestures ? (
        <p className="shrink-0 border-b bg-blue-50 px-3 py-1.5 text-center text-[11px] text-blue-700 sm:hidden">
          Chụm hai ngón để thu phóng · kéo trang để di chuyển
        </p>
      ) : null}

      <div
        ref={containerRef}
        data-pdf-scroll-container="true"
        className={`min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain p-2 sm:p-4 ${backgroundClassName}`}
        style={{ touchAction: enableTouchGestures ? 'pan-x pan-y' : undefined }}
      >
        <div className="mx-auto w-fit bg-white shadow-lg">
          <div className="relative" style={{ width: overlaySize.width ? `${overlaySize.width}px` : 'fit-content' }}>
            <canvas
              ref={canvasRef}
              className="block"
              style={{ cursor: enableDragPan ? 'grab' : canvasCursor }}
              onMouseDown={(event) => {
                if (!enableDragPan || !containerRef.current) return;
                if ((event.target as HTMLElement).closest('button')) return;
                event.preventDefault();

                panStateRef.current = {
                  startX: event.clientX,
                  startY: event.clientY,
                  scrollLeft: containerRef.current.scrollLeft,
                  scrollTop: containerRef.current.scrollTop,
                };
                containerRef.current.style.cursor = 'grabbing';
                containerRef.current.style.userSelect = 'none';
              }}
              onClick={(event) => {
                if (suppressCanvasClickRef.current) {
                  event.preventDefault();
                  return;
                }
                onCanvasClick?.({
                  event,
                  ...overlayContext,
                });
              }}
            />

            {renderOverlay ? (
              <div
                className="absolute left-0 top-0"
                style={{ width: `${overlaySize.width}px`, height: `${overlaySize.height}px` }}
                onClick={(event) => {
                  if (suppressCanvasClickRef.current) {
                    event.preventDefault();
                    return;
                  }
                  if (event.target !== event.currentTarget || !onCanvasClick || !canvasRef.current) {
                    return;
                  }

                  onCanvasClick({
                    event: {
                      clientX: event.clientX,
                      clientY: event.clientY,
                      currentTarget: canvasRef.current,
                    } as unknown as ReactMouseEvent<HTMLCanvasElement>,
                    ...overlayContext,
                  });
                }}
              >
                {renderOverlay(overlayContext)}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
