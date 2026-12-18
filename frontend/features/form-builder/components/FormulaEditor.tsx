import { useI18n } from "@/components/providers/i18n-provider";
import type { Translator } from "@/i18n";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FormField, FormulaArg, FormulaOperation } from "../model/fields";

const getOperations = (t: Translator): Record<FormulaOperation, [string, number, number]> => ({
  ADD: [t("dynamicForm.op.ADD"), 2, 50], SUBTRACT: [t("dynamicForm.op.SUBTRACT"), 2, 50], MULTIPLY: [t("dynamicForm.op.MULTIPLY"), 2, 50],
  DIVIDE: [t("dynamicForm.op.DIVIDE"), 2, 50], SUM: [t("dynamicForm.op.SUM"), 1, 50], MIN: [t("dynamicForm.min"), 1, 50],
  MAX: [t("dynamicForm.max"), 1, 50], COUNT: [t("dynamicForm.op.COUNT"), 1, 50], ROUND: [t("dynamicForm.op.ROUND"), 1, 2],
  IF: [t("dynamicForm.op.IF"), 3, 3], AND: [t("dynamicForm.op.AND"), 2, 50], OR: [t("dynamicForm.op.OR"), 2, 50],
  DATE_DIFF: [t("dynamicForm.op.DATE_DIFF"), 2, 2],
});
const getKinds = (t: Translator) => ({ FIELD: t("dynamicForm.operand.field"), NUMBER: t("dynamicForm.type.NUMBER"), TEXT: t("dynamicForm.type.TEXT"), BOOLEAN: t("dynamicForm.operand.boolean"), NULL: t("dynamicForm.operand.null") });
type Row = { kind: keyof ReturnType<typeof getKinds>; value: string } | { kind: "NESTED"; node: FormulaArg };

function fromArg(arg: FormulaArg): Row {
  if ("op" in arg) return { kind: "NESTED", node: arg };
  if ("field" in arg) return { kind: "FIELD", value: arg.field };
  const value = arg.value;
  return {
    kind: value === null ? "NULL" : typeof value === "boolean" ? "BOOLEAN" : typeof value === "number" ? "NUMBER" : "TEXT",
    value: String(value ?? ""),
  };
}

function toArg(row: Row): FormulaArg {
  if (row.kind === "NESTED") return row.node;
  if (row.kind === "FIELD") return { field: row.value.trim() };
  if (row.kind === "NUMBER") return { value: Number(row.value) };
  if (row.kind === "BOOLEAN") return { value: row.value === "true" };
  if (row.kind === "NULL") return { value: null };
  return { value: row.value };
}

type Props = { field: FormField; readOnly: boolean; apply: (patch: Partial<FormField>) => void };

export function FormulaEditor({ field, readOnly, apply }: Props) {
  const { t } = useI18n();
  const operations = getOperations(t);
  const kinds = getKinds(t);
  const [menu, setMenu] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [op, setOp] = useState<FormulaOperation>("ADD");
  const [rows, setRows] = useState<Row[]>([]);
  const formula = field.formula;
  const [, min, max] = operations[op];
  const invalid = rows.some((row) =>
    (row.kind === "NUMBER" && (!row.value.trim() || !Number.isFinite(Number(row.value)))) ||
    (row.kind === "FIELD" && (!row.value.trim() || row.value.trim() === field.key)),
  );
  const error = rows.length < min || rows.length > max
    ? t("dynamicForm.operandsNeeded", { count: min === max ? min : min + "–" + max })
    : invalid ? t("dynamicForm.invalidOperand") : "";
  const dropdown = (id: string) => ({
    open: menu === id,
    onOpenChange: (show: boolean) => setMenu(show ? id : null),
  });
  const replace = (index: number, row: Row) =>
    setRows((current) => current.map((item, i) => i === index ? row : item));

  if (formula && !("op" in formula)) {
    return <p className="break-all text-sm">{t("dynamicForm.literalValue", { value: JSON.stringify(formula) })}</p>;
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) {
        setOp(formula?.op ?? "ADD");
        setRows(formula?.args.map(fromArg) ?? []);
      }
      setMenu(null);
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="w-full">
          {readOnly ? t("dynamicForm.viewFormula") : t("dynamicForm.editFormula")}
        </Button>
      </DialogTrigger>
      <DialogContent onEscapeKeyDown={(event) => {
        if (menu !== null) {
          event.preventDefault();
          setMenu(null);
        }
      }} className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("dynamicForm.formula")}</DialogTitle>
          <DialogDescription>{t("dynamicForm.formulaHint")}</DialogDescription>
        </DialogHeader>
        <Label htmlFor="formula-operation">{t("dynamicForm.operation")}</Label>
        <Select {...dropdown("operation")} value={op} disabled={readOnly} onValueChange={(value: FormulaOperation) => setOp(value)}>
          <SelectTrigger id="formula-operation"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(operations).map(([key, [label]]) =>
            <SelectItem key={key} value={key}>{label} ({key})</SelectItem>)}</SelectContent>
        </Select>
        {rows.map((row, index) => (
          <div key={index} className="flex min-w-0 items-center gap-2">
            {row.kind === "NESTED" ? (
              <code className="min-w-0 flex-1 break-all text-xs">{JSON.stringify(row.node)}</code>
            ) : (
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[140px_minmax(0,1fr)]">
                <Select {...dropdown("kind-" + index)} value={row.kind} disabled={readOnly} onValueChange={(kind: keyof typeof kinds) =>
                  replace(index, { kind, value: kind === "BOOLEAN" ? "false" : "" })}>
                  <SelectTrigger aria-label={t("dynamicForm.operandKind", { index: index + 1 })}><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(kinds).map(([key, label]) =>
                    <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
                </Select>
                {row.kind === "BOOLEAN" ? (
                  <Select {...dropdown("value-" + index)} disabled={readOnly} value={row.value} onValueChange={(value) => replace(index, { ...row, value })}>
                    <SelectTrigger aria-label={t("dynamicForm.operand", { index: index + 1 })}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="true">{t("dynamicForm.yes")}</SelectItem><SelectItem value="false">{t("dynamicForm.no")}</SelectItem></SelectContent>
                  </Select>
                ) : row.kind !== "NULL" && (
                  <Input aria-label={t("dynamicForm.operand", { index: index + 1 })} disabled={readOnly} value={row.value}
                    placeholder={row.kind === "FIELD" ? "form.so_tien" : undefined}
                    onChange={(event) => replace(index, { ...row, value: event.target.value })} />
                )}
              </div>
            )}
            <Button type="button" variant="ghost" size="icon" aria-label={t("dynamicForm.deleteOperand", { index: index + 1 })}
              disabled={readOnly} onClick={() => setRows(rows.filter((_, i) => i !== index))}><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" disabled={readOnly || rows.length >= max}
          onClick={() => setRows([...rows, { kind: "FIELD", value: "" }])}><Plus />{t("dynamicForm.addOperand")}</Button>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("dynamicForm.close")}</Button>
          <Button type="button" disabled={readOnly || !!error} onClick={() => {
            apply({ read_only: true, formula: { op, args: rows.map(toArg) } });
            setOpen(false);
          }}>{t("dynamicForm.applyFormula")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
