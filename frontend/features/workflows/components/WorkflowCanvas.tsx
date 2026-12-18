"use client";

import { useState, type KeyboardEvent } from "react";
import { ChevronRight, Maximize2, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getWorkflowAssignmentLabel } from "@/lib/workflow-runtime-ux";
import type { CompletionMode, Step, WorkflowBlock } from "../model/configuration";
import { typeTheme } from "./stepTheme";
import type { useCanvasViewport } from "./useCanvasViewport";

const completionLabels: Record<CompletionMode, string> = {
  ALL: "Tất cả",
  ANY: "Một bất kỳ",
  MINIMUM_N: "Tối thiểu N",
};

import { PreviewNodeCard } from './PreviewNodeLibrary';
import type { PreviewNode } from '../hooks/usePreviewNodes';

type Props = {
  previewNodes: PreviewNode[];
  editPreview: (node: PreviewNode) => void;
  viewport: ReturnType<typeof useCanvasViewport>;
  blocks: WorkflowBlock[];
  steps: Step[];
  actor: (step: Step) => string;
  selectedBlockId: number | null;
  selectedStepId?: number;
  selectBlock: (block: WorkflowBlock) => void;
  selectStep: (blockId: number, step: Step) => void;
  addBranch: (blockId: number) => void;
  moveBlock: (from: number, to: number) => Promise<void>;
  moveStepInBlock: (block: WorkflowBlock, from: number, to: number) => Promise<void>;
};

function reorderByKey(
  event: KeyboardEvent<HTMLButtonElement>, index: number, count: number,
  axis: "horizontal" | "vertical", move: (to: number) => Promise<void>,
) {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const [back, forward] = axis === "horizontal" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  if (event.key !== back && event.key !== forward) return;
  event.preventDefault();
  const next = index + (event.key === back ? -1 : 1);
  if (!event.repeat && next >= 0 && next < count) void move(next);
}

export function WorkflowCanvas({
  previewNodes, editPreview, viewport, blocks, steps, actor, selectedBlockId, selectedStepId,
  selectBlock, selectStep, addBranch, moveBlock, moveStepInBlock,
}: Props) {
  const {
    canvasElement, isCanvasPanning, canvasOffset, minimapViewport, zoom,
    startCanvasPan, moveCanvasPan, stopCanvasPan, zoomIn, zoomOut, resetViewport,
  } = viewport;
  const [blockDragIndex, setBlockDragIndex] = useState<number | null>(null);
  const [branchDrag, setBranchDrag] = useState<{ blockId: number; index: number } | null>(null);

  return (
    <main
      ref={canvasElement}
      aria-label="Canvas quy trình"
      onPointerDown={startCanvasPan}
      onPointerMove={moveCanvasPan}
      onPointerUp={stopCanvasPan}
      onPointerCancel={stopCanvasPan}
      onLostPointerCapture={stopCanvasPan}
      className={`relative h-[460px] min-w-0 lg:h-full lg:min-h-0 touch-none overflow-hidden bg-slate-50 ${isCanvasPanning ? "cursor-grabbing select-none" : "cursor-grab"}`}
      style={{
        backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    >
      <div
        className="flex min-h-full min-w-full w-max items-center justify-center px-6 pb-20 pt-14"
        style={{
          transform: `translate3d(${canvasOffset.x}px, ${canvasOffset.y}px, 0) scale(${zoom})`,
          transformOrigin: "center center",
        }}
      >
        {!blocks.length && <p className="max-w-60 rounded-xl border border-dashed bg-white p-5 text-center text-sm text-slate-600">
          Chọn loại bước để bắt đầu thiết kế quy trình.
        </p>}
        {blocks.map((block, blockIndex) => (
          <div key={block.id} className="flex items-center">
            <section
              draggable
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-workflow-block", String(blockIndex));
                setBlockDragIndex(blockIndex);
              }}
              onDragOver={(event) => {
                if (blockDragIndex === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                const raw = event.dataTransfer.getData("application/x-workflow-block");
                if (blockDragIndex === null || raw !== String(blockDragIndex)) return;
                event.preventDefault();
                event.stopPropagation();
                setBlockDragIndex(null);
                void moveBlock(Number(raw), blockIndex);
              }}
              onDragEnd={() => setBlockDragIndex(null)}
              className={`w-[242px] rounded-xl border-2 bg-white/90 p-3 shadow-sm transition ${blockDragIndex === blockIndex ? "scale-95 opacity-60" : ""} ${selectedBlockId === block.id ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}
            >
              <button
                type="button"
                aria-label={`Chọn khối ${block.name}`}
                aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                onKeyDown={(event) => reorderByKey(event, blockIndex, blocks.length, "horizontal", (to) => moveBlock(blockIndex, to))}
                onClick={() => selectBlock(block)}
                className="w-full rounded-lg bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"
              >
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Khối {blockIndex + 1}
                </span>
                <span className="mt-1 block text-sm font-semibold text-slate-800">
                  {block.name}
                </span>
                <span className="mt-1 block text-[11px] text-blue-700">
                  {completionLabels[block.completion_mode]}
                  {block.completion_mode === "MINIMUM_N"
                    ? ` (${block.minimum_required})`
                    : ""}
                </span>
              </button>
              <div className="mt-3 space-y-2">
                {block.steps.map((step, stepIndex) => {
                  const theme = typeTheme(step.step_type);
                  const Icon = theme.icon;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      data-block-id={block.id}
                      data-branch-index={stepIndex}
                      draggable
                      onDragStart={(event) => {
                        event.stopPropagation();
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("application/x-workflow-branch", String(stepIndex));
                        setBranchDrag({ blockId: block.id, index: stepIndex });
                      }}
                      onDragOver={(event) => {
                        if (branchDrag?.blockId !== block.id) return;
                        event.preventDefault();
                        event.stopPropagation();
                        event.dataTransfer.dropEffect = "move";
                      }}
                      onDrop={(event) => {
                        const raw = event.dataTransfer.getData("application/x-workflow-branch");
                        if (branchDrag?.blockId !== block.id || raw !== String(branchDrag.index)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        setBranchDrag(null);
                        void moveStepInBlock(block, Number(raw), stepIndex);
                      }}
                      onDragEnd={(event) => {
                        event.stopPropagation();
                        setBranchDrag(null);
                      }}
                      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                      onKeyDown={(event) => reorderByKey(event, stepIndex, block.steps.length, "vertical", (to) => moveStepInBlock(block, stepIndex, to))}
                      onClick={() => selectStep(block.id, step)}
                      className={`w-full rounded-lg border bg-white p-3 text-left transition hover:shadow-md ${branchDrag?.blockId === block.id && branchDrag.index === stepIndex ? "scale-95 opacity-60" : ""} ${selectedStepId === step.id ? "ring-2 ring-blue-500" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`rounded-md border p-1.5 ${theme.box}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <b className="block truncate text-xs">
                            {step.step_name}
                          </b>
                          <small className="block truncate text-[10px] text-slate-500">
                            {actor(step) || getWorkflowAssignmentLabel(step)}{step.assignments.length > 1 ? ` +${step.assignments.length - 1}` : ''}
                          </small>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() =>
                  addBranch(block.id)
                }
                className="mt-3 flex w-full items-center justify-center rounded-lg border border-dashed p-2 text-xs text-slate-600 hover:border-blue-500 hover:text-blue-700"
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Thêm nhánh song song
              </button>
            </section>
            {previewNodes.filter(node => node.blockId === block.id).map(node =>
              <PreviewNodeCard key={node.id} node={node} edit={editPreview} />)}
            {blockIndex < blocks.length - 1 && (
              <div className="flex items-center">
                <span className="h-px w-8 bg-slate-400" />
                <ChevronRight className="-ml-1 h-4 w-4 text-slate-500" />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="absolute bottom-5 left-5 z-10 flex items-center rounded-lg border bg-white p-1 shadow-sm">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Thu nhỏ"
          onClick={zoomOut}
        >
          <ZoomOut className="h-4 w-4" />
        </Button>
        <span className="w-14 text-center text-xs">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Phóng to"
          onClick={zoomIn}
        >
          <ZoomIn className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Đặt lại khung nhìn"
          onClick={resetViewport}
        >
          <Maximize2 className="h-4 w-4" />
        </Button>
      </div>
      <button
        type="button"
        aria-label="Đưa canvas về trung tâm"
        title="Bấm để đưa canvas về trung tâm"
        onClick={resetViewport}
        className="absolute bottom-4 right-4 z-10 hidden h-20 w-40 overflow-hidden rounded-lg border bg-white/95 p-3 text-left shadow-sm xl:block"
      >
        <span className="absolute left-3 top-2 text-[10px] font-medium uppercase tracking-wide text-slate-500">
          Vị trí trên canvas
        </span>
        <span
          className="absolute inset-x-3 bottom-3 top-8 rounded border bg-slate-50"
          style={{
            backgroundImage:
              "radial-gradient(#cbd5e1 1px, transparent 1px)",
            backgroundSize: "10px 10px",
          }}
        >
          <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 gap-1">
            {steps.map((step) => (
              <span
                key={step.id}
                className={`h-3 w-4 rounded-sm border ${typeTheme(step.step_type).box}`}
              />
            ))}
          </span>
          <span
            className="absolute rounded border-2 border-blue-500 bg-blue-200/25 shadow-[0_0_0_1px_rgba(255,255,255,.8)_inset]"
            style={{
              left: `${minimapViewport.left}%`,
              top: `${minimapViewport.top}%`,
              width: `${minimapViewport.width}%`,
              height: `${minimapViewport.height}%`,
            }}
          >
            <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-medium text-white">
              Bạn đang ở đây
            </span>
          </span>
        </span>
      </button>
      <div className="pointer-events-none absolute inset-x-2 top-3 text-center text-xs text-slate-500">
        Kéo khối để đổi thứ tự · Kéo nền để di chuyển
      </div>
    </main>
  );
}
