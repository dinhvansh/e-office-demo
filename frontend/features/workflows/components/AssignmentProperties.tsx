import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkflowAssignment } from "@/lib/workflow-runtime-ux";
import type { WorkflowDepartment, WorkflowPosition, WorkflowUser } from "../model/configuration";
import { WorkflowUserCombobox } from "./WorkflowUserCombobox";

const assignmentTypes = [
  "USER",
  "MANAGER",
  "DEPARTMENT",
  "POSITION",
  "EXTERNAL_PLACEHOLDER",
] as const;
const assignmentLabels = {
  USER: "Người dùng cụ thể",
  MANAGER: "Quản lý trực tiếp",
  DEPARTMENT: "Trưởng phòng ban",
  POSITION: "Chức danh",
  EXTERNAL_PLACEHOLDER: "Người ký bên ngoài",
} as const;

export type AssignmentSources = {
  users: WorkflowUser[];
  departments: WorkflowDepartment[];
  positions: WorkflowPosition[];
  fetchMedia: (path: string) => Promise<Blob>;
};

type Props = AssignmentSources & {
  assignment?: WorkflowAssignment;
  external: boolean;
  suffix: string;
  setAssignment: (assignment: WorkflowAssignment) => void;
};

export function AssignmentProperties({
  assignment, external, suffix, users, departments, positions, fetchMedia, setAssignment,
}: Props) {
  const allowed = assignmentTypes.filter((type) => (type === "EXTERNAL_PLACEHOLDER") === external);
  return (
    <div className="space-y-2">
      <Label>Người/Phòng ban/Chức vụ xử lý *{suffix}</Label>
      <Select
        value={assignment?.assignment_type ?? ""}
        disabled={external && assignment?.assignment_type === "EXTERNAL_PLACEHOLDER"}
        onValueChange={(value) =>
          setAssignment({
            assignment_type:
              value as WorkflowAssignment["assignment_type"],
            quantity:
              value === "EXTERNAL_PLACEHOLDER" ? 1 : undefined,
          })
        }
      >
        <SelectTrigger aria-label={"Loại người xử lý" + suffix}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allowed.map((type) => (
            <SelectItem key={type} value={type}>
              {assignmentLabels[type]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {assignment?.assignment_type === "USER" && (
        <WorkflowUserCombobox
          users={users}
          label={"Chọn người dùng" + suffix}
          value={assignment.user_id}
          onChange={(userId) =>
            setAssignment({
              assignment_type: "USER",
              user_id: userId,
            })
          }
          fetchMedia={fetchMedia}
        />
      )}
      {assignment?.assignment_type ===
        "DEPARTMENT" && (
        <Select
          value={String(
            assignment.department_id || "",
          )}
          onValueChange={(value) =>
            setAssignment({
              assignment_type: "DEPARTMENT",
              department_id: Number(value),
            })
          }
        >
          <SelectTrigger aria-label={"Chọn phòng ban" + suffix}>
            <SelectValue placeholder="Chọn phòng ban" />
          </SelectTrigger>
          <SelectContent>
            {departments.map((x) => (
              <SelectItem key={x.id} value={String(x.id)}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {assignment?.assignment_type ===
        "POSITION" && (
        <Select
          value={String(
            assignment.position_id || "",
          )}
          onValueChange={(value) =>
            setAssignment({
              assignment_type: "POSITION",
              position_id: Number(value),
            })
          }
        >
          <SelectTrigger aria-label={"Chọn chức danh" + suffix}>
            <SelectValue placeholder="Chọn chức danh" />
          </SelectTrigger>
          <SelectContent>
            {positions.map((x) => (
              <SelectItem key={x.id} value={String(x.id)}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
