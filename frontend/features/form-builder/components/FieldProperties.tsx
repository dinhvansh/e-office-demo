import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FieldSelection } from "./FormCanvas";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormulaEditor } from "./FormulaEditor";
import {
  fieldTypes, machineSegment, parseChoiceOptions, validationPatterns,
  type FieldType, type FormField, type FormSection,
} from "../model/fields";

type PropertyTab = "GENERAL" | "VALIDATION" | "ADVANCED";
type Props = {
  fieldDialog: FieldSelection | null;
  visible: boolean;
  readOnly: boolean;
  selectedSection?: FormSection;
  propertyTab: PropertyTab;
  setPropertyTab: (tab: PropertyTab) => void;
  autoFieldKey: boolean;
  setAutoFieldKey: (auto: boolean) => void;
  availableFieldKey: (key: string, section: string, index: number | null) => string;
  optionsText: string;
  setOptionsText: (source: string) => void;
  customPatternMode: boolean;
  setCustomPatternMode: (custom: boolean) => void;
  updateFieldDraft: (patch: Partial<FormField>) => void;
  changeType: (type: FieldType) => void;
  close: () => void;
};

export function FieldProperties({
  fieldDialog, visible, readOnly, selectedSection, propertyTab, setPropertyTab,
  autoFieldKey, setAutoFieldKey, availableFieldKey, optionsText, setOptionsText,
  customPatternMode, setCustomPatternMode, updateFieldDraft, changeType, close,
}: Props) {
  const { t } = useI18n();
  return (
    <Card
      className={`${visible ? "block" : "hidden"} xl:sticky xl:top-0 xl:block`}
    >
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t("dynamicForm.settings")}</CardTitle>
        <CardDescription>
          {fieldDialog
            ? t("dynamicForm.editing", { name: fieldDialog.value.label })
            : t("dynamicForm.selectField")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!fieldDialog ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            {t("dynamicForm.noSelection")}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
              {[
                ["GENERAL", t("dynamicForm.general")],
                ["VALIDATION", t("dynamicForm.checks")],
                ["ADVANCED", t("dynamicForm.advanced")],
              ].map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={
                    propertyTab === value ? "default" : "ghost"
                  }
                  onClick={() =>
                    setPropertyTab(value as typeof propertyTab)
                  }
                >
                  {label}
                </Button>
              ))}
            </div>
            <div
              className={
                propertyTab === "GENERAL"
                  ? "space-y-2"
                  : "hidden"
              }
            >
              <Label htmlFor="studio-field-label">
                {t("dynamicForm.label")}
              </Label>
              <Input
                id="studio-field-label"
                maxLength={120}
                value={fieldDialog.value.label}
                disabled={readOnly}
                onChange={(event) => {
                  const label = event.target.value;
                  const prefix =
                    selectedSection?.fields[0]?.key.split(
                      ".",
                    )[0] || "form";
                  updateFieldDraft({
                    label,
                    key: autoFieldKey
                      ? availableFieldKey(`${prefix}.${machineSegment(label) || `field_${(selectedSection?.fields.length ?? 0) + 1}`}`, fieldDialog.sectionId, fieldDialog.index)
                      : fieldDialog.value.key,
                  });
                }}
              />
            </div>
            <div
              className={
                propertyTab === "GENERAL"
                  ? "space-y-2"
                  : "hidden"
              }
            >
              <Label>{t("dynamicForm.dataType")}</Label>
              <Select
                value={fieldDialog.value.type}
                disabled={readOnly}
                onValueChange={(type: FieldType) => changeType(type)}
              >
                <SelectTrigger aria-label={t("dynamicForm.dataType")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fieldTypes.map((type) => (
                    <SelectItem
                      key={type.value}
                      value={type.value}
                    >
                      {t(`dynamicForm.type.${type.value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {fieldDialog.value.type === "COMPUTED" && propertyTab === "GENERAL" && (
              <FormulaEditor field={fieldDialog.value} readOnly={readOnly} apply={updateFieldDraft} />
            )}
            {propertyTab === "ADVANCED" && (
              <div className="space-y-3">
                {(["read_only", "sensitive"] as const).map((key) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <Label htmlFor={key}>{key === "read_only" ? t("dynamicForm.readOnly") : t("dynamicForm.sensitive")}</Label>
                    <Switch id={key} checked={fieldDialog.value[key]} disabled={readOnly ||
                      (key === "read_only" && ["SYSTEM", "COMPUTED"].includes(fieldDialog.value.type))}
                      onCheckedChange={(value) => updateFieldDraft({ [key]: value })} />
                  </div>
                ))}
              </div>
            )}
            {propertyTab === "VALIDATION" && ["NUMBER", "MONEY", "COMPUTED"].includes(fieldDialog.value.type) && (
              <div className="space-y-2">
                <Label htmlFor="field-scale">{t("dynamicForm.decimals")}</Label>
                <Input id="field-scale" type="number" min={0} max={12} step={1} disabled={readOnly}
                  value={fieldDialog.value.validation?.scale ?? ""}
                  onChange={(event) => {
                    const scale = event.target.value === "" ? undefined : Number(event.target.value);
                    if (scale !== undefined && (!Number.isInteger(scale) || scale < 0 || scale > 12)) return;
                    updateFieldDraft({ validation: { ...fieldDialog.value.validation, scale } });
                  }} />
              </div>
            )}
            <>
                {["TEXT", "LONG_TEXT"].includes(
                  fieldDialog.value.type,
                ) && (
                  <div
                    className={
                      propertyTab === "VALIDATION"
                        ? "space-y-2"
                        : "hidden"
                    }
                  >
                    <Label htmlFor="studio-max-length">
                      {t("dynamicForm.maxLength")}
                    </Label>
                    <Input
                      id="studio-max-length"
                      type="number"
                      min={1}
                      placeholder={t("dynamicForm.unlimited")}
                      value={
                        fieldDialog.value.validation
                          ?.max_length ?? ""
                      }
                      disabled={readOnly}
                      onChange={(event) =>
                        updateFieldDraft({
                          validation: {
                            ...fieldDialog.value.validation,
                            max_length:
                              event.target.value === ""
                                ? undefined
                                : Number(event.target.value),
                          },
                        })
                      }
                    />
                  </div>
                )}
                {["NUMBER", "MONEY"].includes(
                  fieldDialog.value.type,
                ) && (
                  <div
                    className={
                      propertyTab === "VALIDATION"
                        ? "grid grid-cols-2 gap-3"
                        : "hidden"
                    }
                  >
                    <div className="space-y-2">
                      <Label htmlFor="field-min">{t("dynamicForm.min")}</Label>
                      <Input id="field-min"
                        type="number"
                        value={
                          fieldDialog.value.validation?.min ??
                          ""
                        }
                        disabled={readOnly}
                        onChange={(event) =>
                          updateFieldDraft({
                            validation: {
                              ...fieldDialog.value.validation,
                              min:
                                event.target.value === ""
                                  ? undefined
                                  : Number(event.target.value),
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="field-max">{t("dynamicForm.max")}</Label>
                      <Input id="field-max"
                        type="number"
                        value={
                          fieldDialog.value.validation?.max ??
                          ""
                        }
                        disabled={readOnly}
                        onChange={(event) =>
                          updateFieldDraft({
                            validation: {
                              ...fieldDialog.value.validation,
                              max:
                                event.target.value === ""
                                  ? undefined
                                  : Number(event.target.value),
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
                {["CHOICE", "MULTI_CHOICE"].includes(fieldDialog.value.type) && (
                  <div
                    className={
                      propertyTab === "GENERAL"
                        ? "space-y-2"
                        : "hidden"
                    }
                  >
                    <Label htmlFor="studio-options">
                      {t("dynamicForm.choices")}
                    </Label>
                    <Textarea
                      id="studio-options"
                      value={optionsText}
                      disabled={readOnly}
                      onChange={(event) => {
                        const source = event.target.value;
                        setOptionsText(source);
                        updateFieldDraft({
                          options: parseChoiceOptions(source),
                        });
                      }}
                      placeholder={
                        t("dynamicForm.optionsSample")
                      }
                    />
                    <p className="text-xs text-slate-500">
                      {t("dynamicForm.onePerLine")}
                    </p>
                  </div>
                )}
                <div
                  className={`${propertyTab === "GENERAL" ? "flex" : "hidden"} items-center justify-between rounded-lg border border-slate-200 px-3 py-3`}
                >
                  <Label htmlFor="studio-required">
                    {t("dynamicForm.required")}
                  </Label>
                  <Switch
                    id="studio-required"
                    checked={fieldDialog.value.required}
                    disabled={readOnly}
                    onCheckedChange={(required) =>
                      updateFieldDraft({ required })
                    }
                  />
                </div>
              </>
            <details
              open
              className={
                propertyTab === "ADVANCED" ||
                propertyTab === "VALIDATION"
                  ? "rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  : "hidden"
              }
            >
              <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                {propertyTab === "ADVANCED"
                  ? t("dynamicForm.technicalSettings")
                  : t("dynamicForm.format")}
              </summary>
              <div className="mt-4 space-y-4">
                <div
                  className={
                    propertyTab === "ADVANCED"
                      ? "space-y-2"
                      : "hidden"
                  }
                >
                  <Label htmlFor="field-key">{t("dynamicForm.key")}</Label>
                  <Input id="field-key"
                    value={fieldDialog.value.key}
                    disabled={readOnly}
                    onChange={(event) => {
                      setAutoFieldKey(false);
                      updateFieldDraft({
                        key: event.target.value.toLowerCase(),
                      });
                    }}
                  />
                </div>
                {["TEXT", "LONG_TEXT"].includes(
                  fieldDialog.value.type,
                ) && (
                  <div
                    className={
                      propertyTab === "VALIDATION"
                        ? "space-y-2"
                        : "hidden"
                    }
                  >
                    <Label>{t("dynamicForm.format")}</Label>
                    <Select
                      value={
                        customPatternMode
                          ? "CUSTOM"
                          : (Object.entries(
                              validationPatterns,
                            ).find(
                              ([, pattern]) =>
                                pattern ===
                                (fieldDialog.value.validation
                                  ?.pattern ?? ""),
                            )?.[0] ?? "NONE")
                      }
                      disabled={readOnly}
                      onValueChange={(preset) => {
                        setCustomPatternMode(
                          preset === "CUSTOM",
                        );
                        updateFieldDraft({
                          validation: {
                            ...fieldDialog.value.validation,
                            pattern:
                              preset === "CUSTOM"
                                ? fieldDialog.value.validation
                                    ?.pattern
                                : validationPatterns[
                                    preset as keyof typeof validationPatterns
                                  ] || undefined,
                          },
                        });
                      }}
                    >
                      <SelectTrigger aria-label={t("dynamicForm.format")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">
                          {t("dynamicForm.unlimited")}
                        </SelectItem>
                        <SelectItem value="EMAIL">
                          Email
                        </SelectItem>
                        <SelectItem value="PHONE">
                          {t("dynamicForm.phone")}
                        </SelectItem>
                        <SelectItem value="TAX_CODE">
                          {t("dynamicForm.tax")}
                        </SelectItem>
                        <SelectItem value="DIGITS">
                          {t("dynamicForm.digits")}
                        </SelectItem>
                        <SelectItem value="CUSTOM">
                          {t("dynamicForm.custom")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {customPatternMode && (
                      <div className="space-y-2 pt-2">
                        <Label htmlFor="studio-custom-pattern">
                          {t("dynamicForm.pattern")}
                        </Label>
                        <Input
                          id="studio-custom-pattern"
                          value={
                            fieldDialog.value.validation
                              ?.pattern ?? ""
                          }
                          disabled={readOnly}
                          placeholder={t("dynamicForm.patternHint")}
                          onChange={(event) =>
                            updateFieldDraft({
                              validation: {
                                ...fieldDialog.value.validation,
                                pattern:
                                  event.target.value ||
                                  undefined,
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </details>
            <p className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
              {t("dynamicForm.savedAutomatically")}
            </p>
            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={close}
              >
                {t("dynamicForm.closeSettings")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
