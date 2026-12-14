import { expect, test } from "@playwright/test";
import {
  emptyDefinition, emptyField, fieldTypes, machineSegment, parseChoiceOptions, validationPatterns, toFormPayload,
} from "../features/form-builder/model/fields";

test("Vietnamese field keys preserve normalization and the existing length limit", () => {
  expect(machineSegment("  Đề nghị – THANH TOÁN 01! ")).toBe("de_nghi_thanh_toan_01");
  expect(machineSegment("Đơn vị".normalize("NFD"))).toBe("don_vi");
  expect(machineSegment("___!?")).toBe("");
  expect(machineSegment("ồ".repeat(81))).toBe("o".repeat(80));
});

test("choice parsing preserves repeats, empty values and additional separators", () => {
  expect(parseChoiceOptions("   \n ")).toEqual([]);
  expect(parseChoiceOptions(" A | Một | Hai \r\nA\nB|\n|Thiếu mã")).toEqual([
    { value: "A", label: "Một | Hai" }, { value: "A", label: "A" },
    { value: "B", label: "B" }, { value: "", label: "Thiếu mã" },
  ]);
});

test("new definitions never share mutable fields or sections", () => {
  const first = emptyDefinition();
  first.sections[0].fields.push(emptyField());
  expect(emptyDefinition()).toEqual({
    version: 1, sections: [{ id: "general", title: "Thông tin chung", columns: 2, fields: [] }],
  });
  expect(emptyField()).toEqual({
    key: "", label: "", type: "TEXT", required: false, read_only: false, sensitive: false, width: "FULL",
  });
  expect(new Set(fieldTypes.map(({ value }) => value)).size).toBe(17);
});

test("validation presets retain their serialized expressions", () => {
  expect(validationPatterns).toEqual({
    NONE: "", EMAIL: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", PHONE: "^0[0-9]{9}$",
    TAX_CODE: "^[0-9]{10}(-[0-9]{3})?$", DIGITS: "^[0-9]+$",
  });
});

test("serialization removes only child layout width without changing the editor", () => {
  const source = emptyDefinition();
  const child = { ...emptyField(), key: "form.lines[].name", label: "Tên", validation: { max_length: 60 } };
  source.sections[0].fields.push({ ...emptyField(), type: "ARRAY", key: "form.lines", children: [child] });
  const saved = toFormPayload(source).sections[0].fields[0];
  expect(saved.width).toBe("FULL");
  expect(saved.children?.[0]).not.toHaveProperty("width");
  expect(saved.children?.[0]).toMatchObject({ key: child.key, validation: child.validation });
  expect(child.width).toBe("FULL");
});
