export type FieldType =
  | "TEXT"
  | "LONG_TEXT"
  | "NUMBER"
  | "MONEY"
  | "DATE"
  | "DATETIME"
  | "BOOLEAN"
  | "CHOICE"
  | "MULTI_CHOICE"
  | "USER"
  | "DEPARTMENT"
  | "POSITION"
  | "REFERENCE"
  | "FILE"
  | "ARRAY"
  | "COMPUTED"
  | "SYSTEM";
export type FormulaOperation =
  | "ADD"
  | "SUBTRACT"
  | "MULTIPLY"
  | "DIVIDE"
  | "SUM"
  | "MIN"
  | "MAX"
  | "COUNT"
  | "ROUND"
  | "IF"
  | "AND"
  | "OR"
  | "DATE_DIFF";
export type Formula = { op: FormulaOperation; args: FormulaArg[] };
export type FormulaArg = { field: string } | { value: string | number | boolean | null } | Formula;
export type FormField = {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  read_only: boolean;
  sensitive: boolean;
  width: "FULL" | "HALF" | "THIRD";
  review_status?: "NEEDS_REVIEW" | "REVIEWED";
  help_text?: string;
  reference_source?: string;
  options?: Array<{ value: string; label: string }>;
  children?: FormField[];
  formula?: FormulaArg;
  validation?: {
    min?: number;
    max?: number;
    min_length?: number;
    max_length?: number;
    pattern?: string;
    scale?: number;
    rounding?: "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP";
  };
};
export type FormSection = {
  id: string;
  title: string;
  description?: string;
  columns: 1 | 2 | 3;
  fields: FormField[];
};
export type FormDefinitionJson = { version: 1; sections: FormSection[] };

export const fieldTypes: Array<{ value: FieldType; label: string }> = [
  ["TEXT", "Văn bản"],
  ["LONG_TEXT", "Văn bản dài"],
  ["NUMBER", "Số"],
  ["MONEY", "Tiền tệ"],
  ["DATE", "Ngày"],
  ["DATETIME", "Ngày giờ"],
  ["BOOLEAN", "Có / Không"],
  ["CHOICE", "Lựa chọn"],
  ["MULTI_CHOICE", "Nhiều lựa chọn"],
  ["USER", "Người dùng"],
  ["DEPARTMENT", "Phòng ban"],
  ["POSITION", "Chức danh"],
  ["REFERENCE", "Dữ liệu tham chiếu"],
  ["FILE", "Tệp đính kèm"],
  ["ARRAY", "Bảng lặp"],
  ["COMPUTED", "Giá trị tính toán"],
  ["SYSTEM", "Dữ liệu hệ thống"],
].map(([value, label]) => ({ value: value as FieldType, label }));

export const emptyDefinition = (title = "Thông tin chung"): FormDefinitionJson => ({
  version: 1,
  sections: [
    { id: "general", title, columns: 2, fields: [] },
  ],
});
export const emptyField = (): FormField => ({
  key: "",
  label: "",
  type: "TEXT",
  required: false,
  read_only: false,
  sensitive: false,
  width: "FULL",
});
export const machineSegment = (label: string) =>
  label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);

export const parseChoiceOptions = (source: string) =>
  source
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [value, ...label] = line.split("|");
      return {
        value: value.trim(),
        label: (label.join("|") || value).trim(),
      };
    });

export const validationPatterns = {
  NONE: "",
  EMAIL: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
  PHONE: "^0[0-9]{9}$",
  TAX_CODE: "^[0-9]{10}(-[0-9]{3})?$",
  DIGITS: "^[0-9]+$",
} as const;

// Width positions a field on the canvas. Array columns have no layout width
// in the compiler contract, including columns saved by older designers.
export function toFormPayload(definition: FormDefinitionJson) {
  return {
    ...definition,
    sections: definition.sections.map(section => ({
      ...section,
      fields: section.fields.map(field => {
        if (field.type !== "ARRAY" || !field.children) return field;
        const children = field.children.map(child => {
          const column: Partial<FormField> = { ...child };
          delete column.width;
          return column;
        });
        return { ...field, children };
      }),
    })),
  };
}
