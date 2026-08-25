"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  PenLine,
  TextCursorInput,
  UserRound,
  X,
} from "lucide-react";
import PDFCoreViewer from "@/components/pdf/PDFCoreViewer";
import { usePDFUrl } from "@/hooks/usePDFUrl";
import { clampNormalizedBox, pctToPx, pxToPct } from "@/lib/coordinate.helper";
import { getResolvedFieldLabel } from "@/lib/sign-field.helper";

interface Field {
  id: string;
  type: "signature" | "text" | "date" | "checkbox";
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  pageIndex: number;
  assigned_signer_id?: number | null;
  signer_name?: string;
  label?: string;
  placeholder?: string;
}

interface Signer {
  id: number;
  name: string;
  email: string;
  signing_order: number;
}

interface PDFCanvasViewerProps {
  fileUrl: string;
  token: string;
  fields: Field[];
  signers: Signer[];
  selectedSignerId?: number;
  selectedFieldType?: "signature" | "text" | "date" | "checkbox";
  onFieldAdd?: (field: Omit<Field, "id">) => void;
  onFieldMove?: (id: string, xPct: number, yPct: number) => void;
  onFieldResize?: (id: string, widthPct: number, heightPct: number) => void;
  onFieldDelete?: (id: string) => void;
  requestedPage?: number | null;
}

const DEFAULT_FIELD_SIZE_PX: Record<
  Field["type"],
  { width: number; height: number }
> = {
  signature: { width: 150, height: 64 },
  text: { width: 150, height: 46 },
  date: { width: 128, height: 46 },
  checkbox: { width: 34, height: 34 },
};

const MIN_FIELD_SIZE_PX: Record<
  Field["type"],
  { width: number; height: number }
> = {
  signature: { width: 112, height: 48 },
  text: { width: 104, height: 36 },
  date: { width: 96, height: 36 },
  checkbox: { width: 28, height: 28 },
};

function FieldPreview({ field, compact }: { field: Field; compact: boolean }) {
  const label = getResolvedFieldLabel(field);
  const isFullName =
    field.type === "text" &&
    label.trim().toLocaleLowerCase("vi") === "họ và tên";

  if (field.type === "checkbox") {
    return (
      <div
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-[3px] bg-white/80"
        title={`${label}${field.signer_name ? ` · ${field.signer_name}` : ""}`}
      >
        <Check className="h-[70%] w-[70%] stroke-[2.5]" aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  const Icon =
    field.type === "signature"
      ? PenLine
      : field.type === "date"
        ? CalendarDays
        : isFullName
          ? UserRound
          : TextCursorInput;
  const preview =
    field.type === "date"
      ? "dd/mm/yyyy"
      : isFullName
        ? "Họ tên người ký"
        : field.placeholder?.trim() || "Nhập nội dung";

  return (
    <div
      className="flex h-full min-w-0 flex-col justify-center overflow-hidden rounded-[3px] bg-white/80 px-2 py-1"
      title={`${label}${field.signer_name ? ` · ${field.signer_name}` : ""}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate text-[11px] font-semibold leading-4">
          {label}
        </span>
      </div>
      {!compact ? (
        <div className="mt-0.5 min-w-0 truncate text-[10px] font-medium leading-3 opacity-75">
          {field.type === "signature"
            ? field.signer_name || "Người ký"
            : preview}
        </div>
      ) : null}
    </div>
  );
}

export function PDFCanvasViewer({
  fileUrl,
  token,
  fields,
  signers,
  selectedSignerId,
  selectedFieldType = "signature",
  onFieldAdd,
  onFieldMove,
  onFieldResize,
  onFieldDelete,
  requestedPage,
}: PDFCanvasViewerProps) {
  const { blobUrl, loading, error } = usePDFUrl(fileUrl, token);
  const dragStateRef = useRef<{
    id: string;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    pageElement: HTMLElement;
    pageWidth: number;
    pageHeight: number;
    fieldWidth: number;
    fieldHeight: number;
  } | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const resizeStateRef = useRef<{
    id: string;
    pointerId: number;
    startPointerX: number;
    startPointerY: number;
    field: Field;
    pageWidth: number;
    pageHeight: number;
  } | null>(null);

  const colors = useMemo(
    () => [
      {
        border: "border-blue-500",
        bg: "bg-blue-100",
        text: "text-blue-700",
        hover: "hover:border-blue-600 hover:bg-blue-200",
      },
      {
        border: "border-green-500",
        bg: "bg-green-100",
        text: "text-green-700",
        hover: "hover:border-green-600 hover:bg-green-200",
      },
      {
        border: "border-purple-500",
        bg: "bg-purple-100",
        text: "text-purple-700",
        hover: "hover:border-purple-600 hover:bg-purple-200",
      },
      {
        border: "border-orange-500",
        bg: "bg-orange-100",
        text: "text-orange-700",
        hover: "hover:border-orange-600 hover:bg-orange-200",
      },
    ],
    [],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        !selectedFieldId ||
        !onFieldDelete ||
        (event.key !== "Delete" && event.key !== "Backspace")
      )
        return;
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]'))
        return;
      event.preventDefault();
      onFieldDelete(selectedFieldId);
      setSelectedFieldId(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onFieldDelete, selectedFieldId]);

  return (
    <PDFCoreViewer
      pdfUrl={blobUrl}
      fitMode="page"
      loading={loading}
      error={error}
      loadingLabel="Đang tải PDF..."
      errorTitle="Không thể tải PDF"
      backgroundClassName="bg-gray-100"
      toolbarClassName="border-b bg-gray-50"
      compactMobileToolbar
      enableTouchGestures
      canvasCursor={selectedSignerId ? "crosshair" : "default"}
      onCanvasClick={({ event, pageNumber, pageWidth, pageHeight }) => {
        if (!selectedSignerId) return;
        if (pageWidth <= 0 || pageHeight <= 0) return;

        const pageRect = event.currentTarget.getBoundingClientRect();
        if (pageRect.width <= 0 || pageRect.height <= 0) return;
        const pointerLeft = event.clientX - pageRect.left;
        const pointerTop = event.clientY - pageRect.top;
        const defaultSize = DEFAULT_FIELD_SIZE_PX[selectedFieldType];

        const normalized = pxToPct(
          {
            left: pointerLeft,
            top: pointerTop,
            width: defaultSize.width,
            height: defaultSize.height,
          },
          pageRect.width,
          pageRect.height,
        );

        const signer = signers.find((item) => item.id === selectedSignerId);
        onFieldAdd?.({
          type: selectedFieldType,
          pageIndex: pageNumber - 1,
          xPct: normalized.xPct,
          yPct: normalized.yPct,
          widthPct: normalized.widthPct,
          heightPct: normalized.heightPct,
          assigned_signer_id: selectedSignerId,
          signer_name: signer?.name,
        });
      }}
      renderOverlay={({ pageNumber, pageWidth, pageHeight }) => {
        const pageFields = fields.filter(
          (field) => field.pageIndex === pageNumber - 1,
        );

        return (
          <div className="pointer-events-none absolute left-0 top-0 h-full w-full">
            {pageFields.map((field) => {
              const signer = signers.find(
                (item) => item.id === field.assigned_signer_id,
              );
              const colorIndex = signer
                ? (signer.signing_order - 1) % colors.length
                : 0;
              const color = colors[colorIndex];
              const boxPx = pctToPx(field, pageWidth, pageHeight);

              return (
                <div
                  key={field.id}
                  data-sign-field-id={field.id}
                  data-field-type={field.type}
                  className={`pointer-events-auto group absolute touch-none select-none rounded-md border-2 ${color.border} ${color.bg} ${color.hover} ${onFieldMove ? "cursor-move" : "cursor-default"} bg-opacity-40 shadow-sm transition-shadow ${selectedFieldId === field.id ? "ring-2 ring-blue-500 ring-offset-1" : ""}`}
                  style={{
                    left: `${boxPx.left}px`,
                    top: `${boxPx.top}px`,
                    width: `${boxPx.width}px`,
                    height: `${boxPx.height}px`,
                  }}
                  onPointerDown={(event) => {
                    if (!onFieldMove) return;
                    if ((event.target as HTMLElement).closest("[data-resize-handle='true']")) return;
                    if (event.pointerType === "mouse" && event.button !== 0) return;

                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setSelectedFieldId(field.id);
                    const fieldElement = event.currentTarget;
                    const pageElement = fieldElement.parentElement;
                    if (!pageElement) return;

                    const fieldRect = fieldElement.getBoundingClientRect();
                    const offsetX = event.clientX - fieldRect.left;
                    const offsetY = event.clientY - fieldRect.top;
                    dragStateRef.current = {
                      id: field.id,
                      pointerId: event.pointerId,
                      offsetX,
                      offsetY,
                      pageElement,
                      pageWidth,
                      pageHeight,
                      fieldWidth: boxPx.width,
                      fieldHeight: boxPx.height,
                    };
                  }}
                  onPointerMove={(event) => {
                    const drag = dragStateRef.current;
                    if (
                      !drag ||
                      drag.id !== field.id ||
                      drag.pointerId !== event.pointerId
                    )
                      return;
                    const scrollContainer = drag.pageElement.closest<HTMLElement>(
                      "[data-pdf-scroll-container='true']",
                    );
                    if (scrollContainer?.dataset.pinching === "true") {
                      dragStateRef.current = null;
                      return;
                    }

                    event.preventDefault();
                    event.stopPropagation();
                    const pageRect = drag.pageElement.getBoundingClientRect();
                    const nextBox = pxToPct(
                      {
                        left: event.clientX - pageRect.left - drag.offsetX,
                        top: event.clientY - pageRect.top - drag.offsetY,
                        width: drag.fieldWidth,
                        height: drag.fieldHeight,
                      },
                      drag.pageWidth,
                      drag.pageHeight,
                    );
                    onFieldMove?.(field.id, nextBox.xPct, nextBox.yPct);
                  }}
                  onPointerUp={(event) => {
                    if (dragStateRef.current?.pointerId !== event.pointerId) return;
                    dragStateRef.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                  }}
                  onPointerCancel={(event) => {
                    if (dragStateRef.current?.pointerId === event.pointerId) {
                      dragStateRef.current = null;
                    }
                  }}
                >
                  <div
                    className={`h-full w-full overflow-hidden ${color.text}`}
                  >
                    <FieldPreview field={field} compact={boxPx.height < 36} />
                  </div>

                  {onFieldDelete ? (
                    <button
                      type="button"
                      aria-label={`Xóa ${getResolvedFieldLabel(field)}`}
                      title="Xóa vị trí ký"
                      className={`absolute -right-3 -top-3 flex h-7 w-7 touch-manipulation items-center justify-center rounded-full border border-white bg-red-600 text-white shadow transition-opacity sm:-right-2 sm:-top-2 sm:h-5 sm:w-5 ${selectedFieldId === field.id ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                      }}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onFieldDelete?.(field.id);
                        setSelectedFieldId(null);
                      }}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : null}

                  {onFieldResize ? (
                    <button
                      type="button"
                      aria-label={`Thay đổi kích thước ${getResolvedFieldLabel(field)}`}
                      data-resize-handle="true"
                      className="absolute -bottom-3 -right-3 h-7 w-7 touch-none cursor-se-resize rounded-full border-2 border-white bg-blue-600 opacity-100 shadow-lg transition-transform hover:scale-110 hover:bg-blue-700 sm:-bottom-1 sm:-right-1 sm:h-4 sm:w-4 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                      onPointerDown={(event) => {
                        if (event.pointerType === "mouse" && event.button !== 0)
                          return;
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        setSelectedFieldId(field.id);
                        resizeStateRef.current = {
                          id: field.id,
                          pointerId: event.pointerId,
                          startPointerX: event.clientX,
                          startPointerY: event.clientY,
                          field,
                          pageWidth,
                          pageHeight,
                        };
                      }}
                      onPointerMove={(event) => {
                        const resize = resizeStateRef.current;
                        if (
                          !resize ||
                          resize.id !== field.id ||
                          resize.pointerId !== event.pointerId
                        )
                          return;
                        const scrollContainer = event.currentTarget.closest<HTMLElement>(
                          "[data-pdf-scroll-container='true']",
                        );
                        if (scrollContainer?.dataset.pinching === "true") {
                          resizeStateRef.current = null;
                          return;
                        }

                        event.preventDefault();
                        event.stopPropagation();
                        const sourceField = resize.field;
                        const minSize = MIN_FIELD_SIZE_PX[sourceField.type];
                        let widthPx = Math.max(
                          minSize.width,
                          sourceField.widthPct * resize.pageWidth +
                            event.clientX -
                            resize.startPointerX,
                        );
                        let heightPx = Math.max(
                          minSize.height,
                          sourceField.heightPct * resize.pageHeight +
                            event.clientY -
                            resize.startPointerY,
                        );

                        if (sourceField.type === "checkbox") {
                          const squareSize = Math.min(
                            Math.max(
                              minSize.width,
                              Math.max(widthPx, heightPx),
                            ),
                            (1 - sourceField.xPct) * resize.pageWidth,
                            (1 - sourceField.yPct) * resize.pageHeight,
                          );
                          widthPx = squareSize;
                          heightPx = squareSize;
                        }

                        const candidate = clampNormalizedBox({
                          xPct: sourceField.xPct,
                          yPct: sourceField.yPct,
                          widthPct: Math.min(
                            widthPx / resize.pageWidth,
                            1 - sourceField.xPct,
                          ),
                          heightPct: Math.min(
                            heightPx / resize.pageHeight,
                            1 - sourceField.yPct,
                          ),
                        });
                        onFieldResize?.(
                          field.id,
                          candidate.widthPct,
                          candidate.heightPct,
                        );
                      }}
                      onPointerUp={(event) => {
                        if (resizeStateRef.current?.pointerId !== event.pointerId)
                          return;
                        resizeStateRef.current = null;
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                          event.currentTarget.releasePointerCapture(event.pointerId);
                        }
                      }}
                      onPointerCancel={(event) => {
                        if (resizeStateRef.current?.pointerId === event.pointerId) {
                          resizeStateRef.current = null;
                        }
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        );
      }}
      requestedPage={requestedPage}
    />
  );
}
