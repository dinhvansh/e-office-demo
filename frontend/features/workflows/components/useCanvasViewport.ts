import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

// Keep the viewport while switching wizard stages, outside the workflow payload.
export function useCanvasViewport(active: boolean) {
  const [isCanvasPanning, setIsCanvasPanning] = useState(false);
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 });
  const canvasElement = useRef<HTMLElement | null>(null);
  const canvasPanStart = useRef<{
    pointerId: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const minimapViewport = useMemo(() => {
    const width = Math.min(82, Math.max(30, 56 / zoom));
    const height = Math.min(76, Math.max(30, 48 / zoom));
    return {
      width,
      height,
      left: Math.min(
        100 - width,
        Math.max(0, (100 - width) / 2 - canvasOffset.x / 18),
      ),
      top: Math.min(
        100 - height,
        Math.max(0, (100 - height) / 2 - canvasOffset.y / 12),
      ),
    };
  }, [canvasOffset.x, canvasOffset.y, zoom]);
  function startCanvasPan(event: PointerEvent<HTMLElement>) {
    if (canvasPanStart.current || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, textarea, [draggable=true], [role="combobox"]')) return;
    canvasPanStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX: canvasOffset.x,
      offsetY: canvasOffset.y,
    };
    setIsCanvasPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveCanvasPan(event: PointerEvent<HTMLElement>) {
    const start = canvasPanStart.current;
    if (start?.pointerId !== event.pointerId) return;
    setCanvasOffset({
      x: start.offsetX + event.clientX - start.x,
      y: start.offsetY + event.clientY - start.y,
    });
  }
  function stopCanvasPan(event: PointerEvent<HTMLElement>) {
    if (canvasPanStart.current?.pointerId !== event.pointerId) return;
    canvasPanStart.current = null;
    setIsCanvasPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  useEffect(() => {
    if (!active) {
      canvasPanStart.current = null;
      return;
    }
    if (!canvasElement.current) return;
    const canvas = canvasElement.current;
    const handleWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey) {
        setZoom((current) =>
          Math.min(1.5, Math.max(0.5, current - event.deltaY * 0.0015)),
        );
        return;
      }
      setCanvasOffset((current) => ({
        x: current.x - event.deltaX,
        y: current.y - event.deltaY,
      }));
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [active]);

  function resetViewport() {
    setZoom(1);
    setCanvasOffset({ x: 0, y: 0 });
  }

  return {
    canvasElement, isCanvasPanning, canvasOffset, minimapViewport, zoom, resetViewport,
    zoomIn: () => setZoom((value) => Math.min(1.5, value + 0.1)),
    zoomOut: () => setZoom((value) => Math.max(0.5, value - 0.1)),
    startCanvasPan, moveCanvasPan, stopCanvasPan,
  };
}
