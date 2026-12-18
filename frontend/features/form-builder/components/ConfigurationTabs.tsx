import { useI18n } from "@/components/providers/i18n-provider";
import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
import type { FormDefinition, Release } from "../hooks/useFormDraft";
import { DocumentTemplateTab } from "@/components/dynamic-forms/document-template-tab";
import { FormWorkflowPlanEditor } from "@/components/dynamic-forms/form-workflow-plan-editor";
import { ErpIntegrationTab } from "@/components/dynamic-forms/erp-integration-tab";
import { ReleaseManagement } from "@/components/dynamic-forms/release-management";

export function ConfigurationTabs({ children, documentTypeId, capabilities, releases, currentRelease, form, blocked }: {
  children: ReactNode;
  documentTypeId: number;
  capabilities: DynamicFormCapabilities;
  releases: Release[];
  currentRelease?: Release | null;
  form?: FormDefinition | null;
  blocked: boolean;
}) {
  const { t } = useI18n();
  const statusLabel = (value: string) => value === "DRAFT" || value === "PUBLISHED" || value === "RETIRED"
    ? t(`dynamicForm.status.${value}`) : value;
  const modeLabel = (mode: Release["creation_mode"]) => ({
    UPLOAD_ONLY: t("dynamicForm.upload"), FORM_ONLY: t("dynamicForm.formOnly"), UPLOAD_OR_FORM: t("dynamicForm.both"),
  })[mode] ?? mode;
  return (
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="h-auto w-full justify-start gap-0 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            ["overview", t("dynamicForm.overview")],
            ["form", "Dynamic Form"],
            ...(capabilities.docx_template
              ? [["template", t("dynamicForm.templateTab")]]
              : []),
            ...(capabilities.form_workflow_conditions
              ? [["workflow", t("dynamicForm.workflowTab")]]
              : []),
            ...(capabilities.erp_integration
              ? [["erp", t("dynamicForm.erpTab")]]
              : []),
            ["publish", t("dynamicForm.publishTab")],
            ["versions", t("dynamicForm.versions")],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
              className="whitespace-nowrap"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {currentRelease && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                {t("dynamicForm.activeRelease", { version: currentRelease.version_no })}
              </div>
              <p className="mt-2 text-sm text-emerald-700">
                {t("dynamicForm.mode")}: {modeLabel(currentRelease.creation_mode)}
              </p>
            </div>
          )}
          <ReleaseManagement blocked={blocked} docxEnabled={capabilities.docx_template}
            documentTypeId={documentTypeId}
            releases={releases}
          />
        </TabsContent>

        {children}
        {capabilities.docx_template && (
          <TabsContent value="template">
            <DocumentTemplateTab documentTypeId={documentTypeId} />
          </TabsContent>
        )}
        {capabilities.form_workflow_conditions && (
          <TabsContent value="workflow">
            <FormWorkflowPlanEditor
              documentTypeId={documentTypeId}
              releases={releases}
            />
          </TabsContent>
        )}
        {capabilities.erp_integration && (
          <TabsContent value="erp">
            <ErpIntegrationTab
              documentTypeId={documentTypeId}
              releases={releases}
            />
          </TabsContent>
        )}
        <TabsContent value="publish">
          <ReleaseManagement blocked={blocked} docxEnabled={capabilities.docx_template}
            documentTypeId={documentTypeId}
            releases={releases}
            mode="publish"
          />
        </TabsContent>
        <TabsContent value="versions">
          <Card>
            <CardHeader>
              <CardTitle>{t("dynamicForm.history")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(form?.versions ?? []).map((version) => (
                <div
                  key={version.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <p className="font-medium">{t("dynamicForm.formVersionName", { version: version.version_no })}</p>
                    <p className="text-xs text-slate-500">
                      {version.definition_hash.slice(0, 12)}…
                    </p>
                  </div>
                  <Badge variant="outline">{statusLabel(version.status)}</Badge>
                </div>
              ))}
              {releases.map((release) => (
                <div
                  key={`release-${release.id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <p className="font-medium">{t("dynamicForm.releaseVersionName", { version: release.version_no })}</p>
                    <p className="text-xs text-slate-500">
                      {modeLabel(release.creation_mode)}
                    </p>
                  </div>
                  <Badge variant="outline">{statusLabel(release.status)}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
  );
}
