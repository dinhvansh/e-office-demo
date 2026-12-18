import { useI18n } from "@/components/providers/i18n-provider";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DesignerFieldPreview } from "./DesignerFieldPreview";
import type { FormDefinitionJson, FormField, FormSection } from "../model/fields";

export type FieldSelection = { sectionId: string; index: number | null; value: FormField };

type FormCanvasProps = {
  visible: boolean;
  readOnly: boolean;
  documentType: { name: string; code: string };
  definition: FormDefinitionJson;
  selectedSectionId?: string;
  fieldDialog: FieldSelection | null;
  setSelectedSectionId: (id: string) => void;
  setStudioPane: (pane: "COMPONENTS" | "PROPERTIES") => void;
  updateSection: (id: string, patch: Partial<FormSection>) => void;
  removeSection: (id: string) => void;
  openField: (id: string, index: number, field: FormField) => void;
  moveField: (id: string, index: number, direction: -1 | 1) => void;
  duplicateField: (id: string, index: number) => void;
  deleteField: (id: string, index: number) => void;
};

export function FormCanvas({
  visible, readOnly, documentType, definition, selectedSectionId, fieldDialog,
  setSelectedSectionId, setStudioPane, updateSection, removeSection,
  openField, moveField, duplicateField, deleteField,
}: FormCanvasProps) {
  const { t } = useI18n();
  return (
    <Card
      className={`${visible ? "block" : "hidden"} min-w-0 xl:block`}
    >
      <CardHeader className="border-b border-slate-200 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              {t("dynamicForm.canvas")}
            </CardTitle>
            <CardDescription>
              {t("dynamicForm.canvasHint")}
            </CardDescription>
          </div>
          <Badge variant="outline">
            {t("dynamicForm.sectionCount", { count: definition.sections.length })}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="bg-slate-100 p-3 sm:p-5">
        <div className="mx-auto min-h-[760px] max-w-3xl overflow-hidden border border-slate-200 bg-white px-4 py-7 shadow-sm sm:px-7 sm:py-9">
          <div className="mb-8 text-center">
            <h1 className="text-xl font-bold uppercase tracking-tight text-slate-950 sm:text-2xl">
              {documentType.name}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {t("dynamicForm.electronic", { code: documentType.code })}
            </p>
          </div>

          <div className="space-y-8">
            {definition.sections.map((section) => {
              const sectionSelected =
                section.id === selectedSectionId;
              return (
                <section
                  key={section.id}
                  className="min-w-0 space-y-4"
                >
                  <div
                    className={`group flex items-start gap-2 border-b pb-2 ${sectionSelected ? "border-blue-300" : "border-slate-200"}`}
                  >
                    <div className="min-w-0 flex-1">
                      <Input
                        value={section.title}
                        disabled={readOnly}
                        onFocus={() =>
                          setSelectedSectionId(section.id)
                        }
                        onChange={(event) =>
                          updateSection(section.id, {
                            title: event.target.value,
                          })
                        }
                        aria-label={t("dynamicForm.sectionName", { name: section.title })}
                        className="h-auto border-0 px-0 py-0 text-base font-bold uppercase text-blue-700 shadow-none focus-visible:ring-0"
                      />
                      {(section.description ||
                        sectionSelected) && (
                        <Input
                          value={section.description ?? ""}
                          disabled={readOnly}
                          onFocus={() =>
                            setSelectedSectionId(section.id)
                          }
                          onChange={(event) =>
                            updateSection(section.id, {
                              description: event.target.value,
                            })
                          }
                          placeholder={t("dynamicForm.sectionHint")}
                          aria-label={t("dynamicForm.sectionDescription", { name: section.title })}
                          className="mt-1 h-7 border-0 px-0 text-xs text-slate-500 shadow-none focus-visible:ring-0"
                        />
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={readOnly}
                      aria-label={t("dynamicForm.deleteSection", { name: section.title })}
                      onClick={() => removeSection(section.id)}
                      className="h-8 w-8 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {section.fields.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSectionId(section.id);
                        setStudioPane("COMPONENTS");
                      }}
                      className="w-full rounded-lg border border-dashed border-slate-300 px-4 py-8 text-sm text-slate-500 hover:border-blue-300 hover:bg-blue-50"
                    >
                      {t("dynamicForm.addEmpty")}
                    </button>
                  ) : (
                    <div className="grid min-w-0 gap-x-4 gap-y-3 sm:grid-cols-2">
                      {section.fields.map((field, index) => {
                        const selected =
                          fieldDialog?.sectionId ===
                            section.id &&
                          fieldDialog.index === index;
                        const displayField = selected
                          ? fieldDialog.value
                          : field;
                        const fullWidth =
                          displayField.width === "FULL" ||
                          ["ARRAY", "LONG_TEXT"].includes(
                            displayField.type,
                          );
                        return (
                          <div
                            key={field.key}
                            role="button"
                            tabIndex={0}
                            aria-label={t("dynamicForm.configure", { name: field.label })}
                            onClick={() => {
                              setSelectedSectionId(section.id);
                              openField(
                                section.id,
                                index,
                                field,
                              );
                              setStudioPane("PROPERTIES");
                            }}
                            onKeyDown={(event) => {
                              if (event.target !== event.currentTarget) return;
                              if (
                                event.key !== "Enter" &&
                                event.key !== " "
                              )
                                return;
                              event.preventDefault();
                              setSelectedSectionId(section.id);
                              openField(
                                section.id,
                                index,
                                field,
                              );
                              setStudioPane("PROPERTIES");
                            }}
                            className={`${fullWidth ? "sm:col-span-2" : ""} group relative min-w-0 rounded-lg border p-3 outline-none transition ${selected ? "border-blue-500 bg-blue-50/30 ring-2 ring-blue-500" : "border-transparent hover:border-slate-300"}`}
                          >
                            <div className="mb-2 flex min-w-0 items-center gap-2 pr-20">
                              <Label className="truncate text-sm font-semibold text-slate-900">
                                {displayField.label ||
                                  t("dynamicForm.unnamed")}
                                {displayField.required
                                  ? " *"
                                  : ""}
                              </Label>
                            </div>
                            <div
                              className={`absolute right-1 top-1 z-10 flex rounded-lg border border-slate-200 bg-white shadow-sm ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}
                            >
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                aria-label={t("dynamicForm.up", { name: field.label })}
                                disabled={
                                  readOnly || index === 0
                                }
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveField(
                                    section.id,
                                    index,
                                    -1,
                                  );
                                }}
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                aria-label={t("dynamicForm.duplicate", { name: field.label })}
                                disabled={readOnly}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  duplicateField(
                                    section.id,
                                    index,
                                  );
                                }}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                aria-label={t("dynamicForm.down", { name: field.label })}
                                disabled={
                                  readOnly ||
                                  index ===
                                    section.fields.length - 1
                                }
                                onClick={(event) => {
                                  event.stopPropagation();
                                  moveField(
                                    section.id,
                                    index,
                                    1,
                                  );
                                }}
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-red-600"
                                aria-label={t("dynamicForm.remove", { name: field.label })}
                                disabled={readOnly}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  deleteField(
                                    section.id,
                                    index,
                                  );
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <div className="pointer-events-none">
                              <DesignerFieldPreview
                                field={displayField}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {fieldDialog?.sectionId === section.id &&
                    fieldDialog.index === null &&
                    fieldDialog.value.type !== "ARRAY" && (
                      <div className="rounded-lg border border-blue-500 bg-blue-50/30 p-3 ring-2 ring-blue-500">
                        <Label className="mb-2 block font-semibold text-slate-900">
                          {fieldDialog.value.label ||
                            t("dynamicForm.newField")}
                          {fieldDialog.value.required
                            ? " *"
                            : ""}
                        </Label>
                        <div className="pointer-events-none">
                          <DesignerFieldPreview
                            field={fieldDialog.value}
                          />
                        </div>
                      </div>
                    )}
                  {section.fields.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full border-dashed"
                      disabled={readOnly}
                      onClick={() => {
                        setSelectedSectionId(section.id);
                        setStudioPane("COMPONENTS");
                      }}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      {t("dynamicForm.addHere")}
                    </Button>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
