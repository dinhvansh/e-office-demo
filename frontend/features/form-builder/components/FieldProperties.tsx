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
  return (
    <Card
      className={`${visible ? "block" : "hidden"} xl:sticky xl:top-0 xl:block`}
    >
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Cấu hình</CardTitle>
        <CardDescription>
          {fieldDialog
            ? `Đang chỉnh “${fieldDialog.value.label}”. Thay đổi được áp dụng ngay.`
            : "Chọn một trường trên form hoặc thêm thành phần để bắt đầu."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!fieldDialog ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Chưa chọn trường. Chọn nội dung trên phiếu để sửa tên, bố cục và kiểm tra dữ liệu.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
              {[
                ["GENERAL", "Chung"],
                ["VALIDATION", "Kiểm tra"],
                ["ADVANCED", "Nâng cao"],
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
                Tên hiển thị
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
              <Label>Loại dữ liệu</Label>
              <Select
                value={fieldDialog.value.type}
                disabled={readOnly}
                onValueChange={(type: FieldType) => changeType(type)}
              >
                <SelectTrigger aria-label="Loại dữ liệu">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fieldTypes.map((type) => (
                    <SelectItem
                      key={type.value}
                      value={type.value}
                    >
                      {type.label}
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
                    <Label htmlFor={key}>{key === "read_only" ? "Chỉ đọc" : "Dữ liệu nhạy cảm"}</Label>
                    <Switch id={key} checked={fieldDialog.value[key]} disabled={readOnly ||
                      (key === "read_only" && ["SYSTEM", "COMPUTED"].includes(fieldDialog.value.type))}
                      onCheckedChange={(value) => updateFieldDraft({ [key]: value })} />
                  </div>
                ))}
              </div>
            )}
            {propertyTab === "VALIDATION" && ["NUMBER", "MONEY", "COMPUTED"].includes(fieldDialog.value.type) && (
              <div className="space-y-2">
                <Label htmlFor="field-scale">Số chữ số thập phân</Label>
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
                      Số ký tự tối đa
                    </Label>
                    <Input
                      id="studio-max-length"
                      type="number"
                      min={1}
                      placeholder="Không giới hạn"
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
                      <Label htmlFor="field-min">Nhỏ nhất</Label>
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
                      <Label htmlFor="field-max">Lớn nhất</Label>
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
                      Các lựa chọn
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
                        "Trong nước|Trong nước\nNước ngoài|Nước ngoài"
                      }
                    />
                    <p className="text-xs text-slate-500">
                      Mỗi lựa chọn một dòng.
                    </p>
                  </div>
                )}
                <div
                  className={`${propertyTab === "GENERAL" ? "flex" : "hidden"} items-center justify-between rounded-lg border border-slate-200 px-3 py-3`}
                >
                  <Label htmlFor="studio-required">
                    Bắt buộc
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
                  ? "Thiết lập kỹ thuật"
                  : "Định dạng dữ liệu"}
              </summary>
              <div className="mt-4 space-y-4">
                <div
                  className={
                    propertyTab === "ADVANCED"
                      ? "space-y-2"
                      : "hidden"
                  }
                >
                  <Label htmlFor="field-key">Mã kỹ thuật</Label>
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
                    <Label>Định dạng dữ liệu</Label>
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
                      <SelectTrigger aria-label="Định dạng dữ liệu">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">
                          Không giới hạn
                        </SelectItem>
                        <SelectItem value="EMAIL">
                          Email
                        </SelectItem>
                        <SelectItem value="PHONE">
                          Số điện thoại
                        </SelectItem>
                        <SelectItem value="TAX_CODE">
                          Mã số thuế
                        </SelectItem>
                        <SelectItem value="DIGITS">
                          Chỉ gồm chữ số
                        </SelectItem>
                        <SelectItem value="CUSTOM">
                          Tùy chỉnh kỹ thuật
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {customPatternMode && (
                      <div className="space-y-2 pt-2">
                        <Label htmlFor="studio-custom-pattern">
                          Biểu thức tùy chỉnh
                        </Label>
                        <Input
                          id="studio-custom-pattern"
                          value={
                            fieldDialog.value.validation
                              ?.pattern ?? ""
                          }
                          disabled={readOnly}
                          placeholder="Chỉ dành cho người quản trị kỹ thuật"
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
              Thay đổi được áp dụng ngay và tự động lưu.
            </p>
            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={close}
              >
                Đóng cấu hình
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
