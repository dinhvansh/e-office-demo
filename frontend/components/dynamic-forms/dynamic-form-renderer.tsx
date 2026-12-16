'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

export type RuntimeField = { key: string; label: string; type: string; required?: boolean; read_only?: boolean; help_text?: string; width?: 'FULL' | 'HALF' | 'THIRD'; reference_source?: string; options?: Array<{ value: string; label: string }>; validation?: { min?: number; max?: number; min_length?: number; max_length?: number; pattern?: string; scale?: number }; min_rows?: number; max_rows?: number; children?: RuntimeField[] };
export type RuntimeDefinition = { sections: Array<{ id: string; title: string; description?: string; columns?: number; fields: RuntimeField[] }> };
export type ValidationIssue = { field_key: string; code: string; message: string; row_index?: number };

function parts(key: string) { return key.replace(/\[\]/g, '').split('.'); }
function read(root: unknown, key: string): unknown { let current = root; for (const part of parts(key)) { if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined; current = (current as Record<string, unknown>)[part]; } return current; }
function write(root: Record<string, unknown>, key: string, value: unknown) { const next = structuredClone(root); const path = parts(key); let current = next; for (let index = 0; index < path.length - 1; index += 1) { if (!current[path[index]] || typeof current[path[index]] !== 'object') current[path[index]] = {}; current = current[path[index]] as Record<string, unknown>; } current[path[path.length - 1]] = value; return next; }
function relativeChildKey(parent: string, child: string) { return child.replace(`${parent}[].`, ''); }
function fieldId(key: string, rowIndex?: number) { return `${key}-${rowIndex ?? 'root'}`.replace(/[^a-zA-Z0-9_-]/g, '-'); }
function sectionContainsField(fields: RuntimeField[], key: string): boolean { return fields.some((field) => field.key === key || sectionContainsField(field.children ?? [], key)); }
function arrayParentForField(fields: RuntimeField[], key: string): string | undefined { for (const field of fields) { if (field.type === 'ARRAY' && (field.children ?? []).some((child) => child.key === key)) return field.key; const nested = arrayParentForField(field.children ?? [], key); if (nested) return nested; } return undefined; }
function tableColumnClass(type: string) { if (['MONEY', 'NUMBER'].includes(type)) return 'md:w-36 md:min-w-36'; if (type === 'DATE') return 'md:w-40 md:min-w-40'; if (type === 'DATETIME') return 'md:w-56 md:min-w-56'; if (['CHOICE', 'REFERENCE', 'USER', 'DEPARTMENT', 'POSITION'].includes(type)) return 'md:w-48 md:min-w-48'; return 'md:w-48 md:min-w-48'; }
function isRowNumberField(field: RuntimeField) { return /(^|\.)(line_no|row_no|stt)$/.test(field.key.replace(/\[\]/g, '')) || /^stt$/i.test(field.label.trim()); }
function isDescriptionField(field: RuntimeField) { return /(^|\.)(description|notes?|content)$/.test(field.key.replace(/\[\]/g, '')) || /diễn giải|description|ghi chú/i.test(field.label); }
function withRowNumbers(field: RuntimeField, rows: Array<Record<string, unknown>>) { const numberField = (field.children ?? []).find(isRowNumberField); if (!numberField) return rows; return rows.map((row, index) => write(row, relativeChildKey(field.key, numberField.key), index + 1)); }

const moneyFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 12 });

function NumericInput({ id, value, money, disabled, invalid, onChange }: { id: string; value: unknown; money?: boolean; disabled?: boolean; invalid?: boolean; onChange: (value: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const display = value === undefined || value === null || value === '' ? '' : money ? moneyFormatter.format(Number(value)) : String(value);
  const parse = (raw: string) => { const normalized = raw.trim().replace(/\s/g, '').replace(',', '.'); if (!normalized) return null; const parsed = Number(normalized); return Number.isFinite(parsed) ? parsed : null; };
  return <Input id={id} type="text" inputMode="decimal" className="text-right tabular-nums" value={editing ? draft : display} disabled={disabled} aria-invalid={invalid} onFocus={() => { setEditing(true); setDraft(value === undefined || value === null ? '' : String(value)); }} onChange={(event) => { const next = event.target.value.replace(/[^0-9,.-]/g, ''); setDraft(next); onChange(parse(next)); }} onBlur={() => setEditing(false)} />;
}

type ReferencePage = { items: Array<{ id: number; value: string; label: string; attributes: unknown }>; next_cursor: number | null; stale: boolean; source_key: string };

function ReferenceDataSelect({ instanceId, field, value, disabled, issue, rowIndex, onChange }: { instanceId?: number; field: RuntimeField; value: unknown; disabled?: boolean; issue?: ValidationIssue; rowIndex?: number; onChange: (value: unknown) => void }) {
  const { t } = useI18n();
  const { fetchJson } = useAuth();
  const [query, setQuery] = useState('');
  const source = field.reference_source;
  const data = useQuery({ queryKey: ['form-reference-data', instanceId, source, query], queryFn: () => fetchJson<ReferencePage>(`/form-instances/${instanceId}/reference-data/${source}?limit=100${query ? `&q=${encodeURIComponent(query)}` : ''}`), enabled: Boolean(instanceId && source) });
  const id = fieldId(field.key, rowIndex);
  return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><Input value={query} disabled={disabled} placeholder={`${t('workspace.search')} ${field.label.toLowerCase()}`} aria-label={`${t('workspace.search')} ${field.label}`} onChange={(event) => setQuery(event.target.value)} /><Select value={value === undefined || value === null ? '' : String(value)} disabled={disabled || data.isLoading || data.isError} onValueChange={onChange}><SelectTrigger id={id} aria-invalid={Boolean(issue)}><SelectValue placeholder={data.isLoading ? t('workspace.referenceLoading') : `${t('workspace.choose')} ${field.label.toLowerCase()}`} /></SelectTrigger><SelectContent>{data.data?.items.map((option) => <SelectItem key={option.id} value={option.value}>{option.label} · {option.value}</SelectItem>)}</SelectContent></Select>{data.data?.stale && <p role="status" className="text-xs text-amber-700">{t('workspace.referenceStale')}</p>}{data.isError && <p role="alert" className="text-xs text-red-600">{t('workspace.referenceError')}</p>}{field.help_text && <p className="text-xs text-slate-500">{field.help_text}</p>}{issue && <p role="alert" className="text-xs text-red-600">{issue.message}</p>}</div>;
}

export function DynamicFormRenderer({ definition, userInput, computed, issues, disabled, instanceId, onChange }: { definition: RuntimeDefinition; userInput: Record<string, unknown>; computed: Record<string, unknown>; issues: ValidationIssue[]; disabled?: boolean; instanceId?: number; onChange: (value: Record<string, unknown>) => void }) {
  const { t } = useI18n();
  const [activeSection, setActiveSection] = useState(0);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const sections = definition.sections;
  const shortcutArrayKey = sections.flatMap((section) => section.fields).find((field) => field.type === 'ARRAY')?.key;
  const issueFor = (key: string, rowIndex?: number) => issues.find((issue) => issue.field_key === key && issue.row_index === rowIndex);
  const update = (key: string, value: unknown) => onChange(write(userInput, key, value));
  const requiredProgress = useMemo(() => {
    const fields = sections.flatMap((section) => section.fields).filter((field) => field.required && !['COMPUTED', 'SYSTEM'].includes(field.type));
    const completed = fields.filter((field) => { const value = read(userInput, field.key); return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== ''; }).length;
    return { completed, total: fields.length };
  }, [sections, userInput]);

  useEffect(() => {
    const first = issues[0];
    if (!first) return;
    const sectionIndex = sections.findIndex((section) => sectionContainsField(section.fields, first.field_key));
    const arrayParent = sections.map((section) => arrayParentForField(section.fields, first.field_key)).find(Boolean);
    const timeout = window.setTimeout(() => {
      if (sectionIndex >= 0) setActiveSection(sectionIndex);
      if (arrayParent && first.row_index !== undefined) setExpandedRows((current) => new Set(current).add(`${arrayParent}:${first.row_index}`));
      window.requestAnimationFrame(() => { const target = document.getElementById(fieldId(first.field_key, first.row_index)); target?.scrollIntoView({ behavior: 'smooth', block: 'center' }); target?.focus({ preventScroll: true }); });
    }, 100);
    return () => window.clearTimeout(timeout);
  }, [issues, sections]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.key !== 'F2' || disabled) return;
      const target = sections.flatMap((section) => section.fields).find((field) => field.key === shortcutArrayKey);
      if (!target) return;
      const rows = (read(userInput, target.key) as Array<Record<string, unknown>> | undefined) ?? [];
      if (target.max_rows !== undefined && rows.length >= target.max_rows) return;
      event.preventDefault();
      setExpandedRows((current) => new Set(current).add(`${target.key}:${rows.length}`));
      onChange(write(userInput, target.key, withRowNumbers(target, [...rows, {}])));
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [disabled, onChange, sections, shortcutArrayKey, userInput]);

  const goToSection = (index: number) => { setActiveSection(Math.max(0, Math.min(index, sections.length - 1))); rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const toggleRow = (rowKey: string) => setExpandedRows((current) => { const next = new Set(current); next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey); return next; });

  const scalar = (field: RuntimeField, value: unknown, change: (value: unknown) => void, rowIndex?: number) => {
    const issue = issueFor(field.key, rowIndex);
    const id = fieldId(field.key, rowIndex);
    const characterCount = typeof value === 'string' && field.validation?.max_length ? <p className="text-right text-[11px] text-slate-500">{value.length}/{field.validation.max_length}</p> : null;
    const common = <>{characterCount}{field.help_text && <p className="text-xs text-slate-500">{field.help_text}</p>}{issue && <p role="alert" className="text-xs text-red-600">{issue.message}</p>}</>;
    if (field.type === 'REFERENCE' && field.reference_source && instanceId) return <ReferenceDataSelect instanceId={instanceId} field={field} value={value} disabled={disabled || field.read_only} issue={issue} rowIndex={rowIndex} onChange={change} />;
    if (field.type === 'BOOLEAN') return <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><Switch id={id} checked={Boolean(value)} disabled={disabled || field.read_only} onCheckedChange={change} />{common}</div>;
    if (['CHOICE', 'REFERENCE', 'USER', 'DEPARTMENT', 'POSITION'].includes(field.type) && field.options?.length) return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><Select value={value === undefined || value === null ? '' : String(value)} disabled={disabled || field.read_only} onValueChange={change}><SelectTrigger id={id} aria-invalid={Boolean(issue)}><SelectValue placeholder={`${t('workspace.choose')} ${field.label.toLowerCase()}`} /></SelectTrigger><SelectContent>{field.options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select>{common}</div>;
    if (field.type === 'LONG_TEXT' || (field.type === 'TEXT' && isDescriptionField(field))) return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><Textarea id={id} rows={2} className="min-h-10 resize-y" maxLength={field.validation?.max_length} value={String(value ?? '')} disabled={disabled || field.read_only} aria-invalid={Boolean(issue)} onChange={(event) => change(event.target.value)} />{common}</div>;
    if (field.type === 'DATE') return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><DatePicker id={id} value={String(value ?? '')} disabled={disabled || field.read_only} aria-invalid={Boolean(issue)} onChange={change} placeholder={`${t('workspace.choose')} ${field.label.toLowerCase()}`} />{common}</div>;
    if (field.type === 'DATETIME') return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><DateTimePicker id={id} value={String(value ?? '')} disabled={disabled || field.read_only} aria-invalid={Boolean(issue)} onChange={change} />{common}</div>;
    if (['NUMBER', 'MONEY'].includes(field.type)) return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><NumericInput id={id} value={value} money={field.type === 'MONEY'} disabled={disabled || field.read_only} invalid={Boolean(issue)} onChange={change} />{field.type === 'MONEY' && value !== undefined && value !== null && <p className="text-xs font-medium text-slate-500">{moneyFormatter.format(Number(value))}</p>}{common}</div>;
    return <div className="space-y-2"><Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label><Input id={id} type="text" maxLength={field.validation?.max_length} value={value === undefined || value === null ? '' : String(value)} disabled={disabled || field.read_only} aria-invalid={Boolean(issue)} onChange={(event) => change(event.target.value)} />{common}</div>;
  };

  return <div ref={rootRef} className="scroll-mt-24 space-y-4">
    {sections.length > 1 && <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:hidden"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-blue-600">{t('workspace.step')} {activeSection + 1}/{sections.length}</p><p className="truncate text-sm font-semibold text-slate-900">{sections[activeSection]?.title}</p></div><p className="shrink-0 text-xs text-slate-500">{requiredProgress.completed}/{requiredProgress.total} {t('workspace.required')}</p></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${((activeSection + 1) / sections.length) * 100}%` }} /></div></div>}
    {sections.map((section, sectionIndex) => {
      const arrayFields = section.fields.filter((field) => field.type === 'ARRAY');
      const tableTotalField = arrayFields.length === 1 ? section.fields.find((field) => field.type === 'COMPUTED' && /tổng|total/i.test(field.label)) : undefined;
      const tableTotalValue = tableTotalField ? read(computed, tableTotalField.key) : undefined;
      const numericTableTotal = tableTotalValue === undefined || tableTotalValue === null || tableTotalValue === '' ? undefined : Number(tableTotalValue);
      const formattedTableTotal = numericTableTotal !== undefined && Number.isFinite(numericTableTotal) ? moneyFormatter.format(numericTableTotal) : String(tableTotalValue ?? '—');
      return <section key={section.id} className={`${sectionIndex === activeSection ? 'block' : 'hidden'} rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 md:block`}><div className="mb-5"><h2 className="text-lg font-semibold text-slate-900">{section.title}</h2>{section.description && <p className="mt-1 text-sm text-slate-500">{section.description}</p>}</div><div className="grid gap-4 md:grid-cols-2">{section.fields.map((field) => {
      const width = field.width === 'FULL' || field.type === 'ARRAY' ? 'md:col-span-2' : '';
      if (field.type === 'COMPUTED' || field.type === 'SYSTEM') return <div key={field.key} className={`${width} ${tableTotalField?.key === field.key ? 'md:hidden' : ''} space-y-2`}><Label>{field.label}</Label><div className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">{String(read(field.type === 'COMPUTED' ? computed : userInput, field.key) ?? '—')}</div>{issueFor(field.key) && <p role="alert" className="text-xs text-red-600">{issueFor(field.key)?.message}</p>}</div>;
      if (field.type === 'ARRAY') {
        const rows = (read(userInput, field.key) as Array<Record<string, unknown>> | undefined) ?? [];
        const tableChildren = (field.children ?? []).filter((child) => !isRowNumberField(child));
        const addRow = () => { const rowKey = `${field.key}:${rows.length}`; setExpandedRows((current) => new Set(current).add(rowKey)); update(field.key, withRowNumbers(field, [...rows, {}])); };
        return <div key={field.key} className={`${width} overflow-hidden rounded-xl border border-slate-200`}><div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-3 py-3 sm:px-4"><div><h3 className="font-semibold text-slate-900">{field.label}{field.required ? ' *' : ''}</h3>{field.help_text && <p className="text-xs text-slate-500">{field.help_text}</p>}</div><Button type="button" variant="outline" size="sm" disabled={disabled || (field.max_rows !== undefined && rows.length >= field.max_rows)} onClick={addRow}><Plus className="mr-2 h-4 w-4" />{t('workspace.addRow')}{field.key === shortcutArrayKey && <span className="ml-1 hidden text-xs text-slate-500 md:inline">(F2)</span>}</Button></div>{issueFor(field.key) && <p role="alert" className="px-3 pt-3 text-xs text-red-600 sm:px-4">{issueFor(field.key)?.message}</p>}<div className="overflow-x-auto p-3 sm:p-4"><table className="block w-full table-fixed border-separate border-spacing-0 md:table md:min-w-[900px]"><thead className="hidden md:table-header-group"><tr><th className="w-14 min-w-14 border-b border-slate-200 bg-slate-50 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500 first:rounded-tl-lg">{t('workspace.rowNo')}</th>{tableChildren.map((child) => <th key={child.key} className={`${tableColumnClass(child.type)} whitespace-normal break-words border-b border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold uppercase leading-4 tracking-wide text-slate-500`}>{child.label}</th>)}<th className="w-12 min-w-12 rounded-tr-lg border-b border-slate-200 bg-slate-50 px-2 py-2"><span className="sr-only">{t('workspace.actions')}</span></th></tr></thead><tbody className="block space-y-3 md:table-row-group md:space-y-0">{rows.length === 0 && <tr className="block md:table-row"><td colSpan={tableChildren.length + 2} className="block rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500 md:table-cell">{t('workspace.emptyRows')}</td></tr>}{rows.map((row, rowIndex) => {
          const rowKey = `${field.key}:${rowIndex}`;
          const expanded = expandedRows.has(rowKey);
          const summaryField = tableChildren.find((child) => { const item = read(row, relativeChildKey(field.key, child.key)); return item !== undefined && item !== null && item !== ''; });
          const summaryValue = summaryField ? read(row, relativeChildKey(field.key, summaryField.key)) : undefined;
          const removeRow = () => update(field.key, withRowNumbers(field, rows.filter((_, index) => index !== rowIndex)));
          return <tr key={rowIndex} className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-50 md:table-row md:rounded-none md:border-0 md:bg-white"><td colSpan={tableChildren.length + 2} className="block p-0 md:hidden"><div className="flex min-h-12 items-center gap-2 px-3 py-2"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggleRow(rowKey)} aria-expanded={expanded}><span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{t('workspace.row')} {String(rowIndex + 1).padStart(2, '0')}</span><span className="block truncate text-sm font-medium text-slate-800">{summaryField ? `${summaryField.label}: ${summaryField.type === 'MONEY' ? moneyFormatter.format(Number(summaryValue)) : String(summaryValue)}` : t('workspace.noInput')}</span></button><Button type="button" variant="ghost" size="icon" aria-label={expanded ? `${t('workspace.collapseRow')} ${rowIndex + 1}` : `${t('workspace.openRow')} ${rowIndex + 1}`} onClick={() => toggleRow(rowKey)}>{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</Button><Button type="button" variant="ghost" size="icon" aria-label={`${t('workspace.deleteRow')} ${rowIndex + 1}`} disabled={disabled || (field.min_rows !== undefined && rows.length <= field.min_rows)} onClick={removeRow}><Trash2 className="h-4 w-4" /></Button></div></td><td className="hidden w-14 min-w-14 border-b border-slate-200 px-2 py-3 text-center align-middle text-sm font-semibold text-slate-500 md:table-cell">{String(rowIndex + 1).padStart(2, '0')}</td>{tableChildren.map((child) => <td key={child.key} className={`${expanded ? 'block' : 'hidden'} ${tableColumnClass(child.type)} border-t border-slate-200 p-3 align-top first:border-t-0 md:table-cell md:border-t-0 md:border-b md:px-3 md:py-3 md:[&>div>label]:sr-only`}>{scalar(child, read(row, relativeChildKey(field.key, child.key)), (value) => { const nextRows = structuredClone(rows); nextRows[rowIndex] = write(nextRows[rowIndex], relativeChildKey(field.key, child.key), value); update(field.key, withRowNumbers(field, nextRows)); }, rowIndex)}</td>)}<td className="hidden w-12 min-w-12 border-b border-slate-200 px-2 py-3 align-middle md:table-cell"><Button type="button" variant="ghost" size="icon" aria-label={`${t('workspace.deleteRow')} ${rowIndex + 1}`} disabled={disabled || (field.min_rows !== undefined && rows.length <= field.min_rows)} onClick={removeRow}><Trash2 className="h-4 w-4" /></Button></td></tr>;
        })}</tbody>{tableTotalField && <tfoot className="block md:table-footer-group"><tr className="block md:table-row"><td colSpan={tableChildren.length + 2} className="block rounded-b-lg bg-blue-50 px-4 py-3 text-right text-sm font-bold text-blue-900 md:table-cell">{tableTotalField.label.toUpperCase()}: {formattedTableTotal}</td></tr></tfoot>}</table></div></div>;
      }
      return <div key={field.key} className={width}>{scalar(field, read(userInput, field.key), (value) => update(field.key, value))}</div>;
    })}</div></section>;
    })}
    {sections.length > 1 && <div className="grid grid-cols-2 gap-3 md:hidden"><Button type="button" variant="outline" disabled={activeSection === 0} onClick={() => goToSection(activeSection - 1)}><ChevronLeft className="mr-1 h-4 w-4" />{t('workspace.back')}</Button><Button type="button" disabled={activeSection === sections.length - 1} onClick={() => goToSection(activeSection + 1)}>{t('workspace.next')}<ChevronRight className="ml-1 h-4 w-4" /></Button></div>}
  </div>;
}
