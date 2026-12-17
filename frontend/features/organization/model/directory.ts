export interface Position {
  id: number;
  code: string;
  name: string;
  description?: string;
  is_active: boolean;
  can_manage_department?: boolean;
  _count?: {
    users: number;
  };
}

export interface User {
  id: number;
  email: string;
  full_name?: string;
  phone?: string;
  status: string;
  tenant?: { id: number; name: string; domain?: string };
  department?: { id: number; name: string };
  user_roles: Array<{ role: { id: number; name: string } }>;
  created_at: string;
  position_id?: number | null;
  manager_id?: number | null;
  position?: { id: number; name: string } | null;
  manager?: { id: number; full_name?: string | null; email: string } | null;
}

export interface Department {
  id: number;
  name: string;
  is_active: boolean;
}

export interface Role {
  id: number;
  name: string;
}

export type PositionWrite = Pick<Position, 'code' | 'name' | 'description' | 'can_manage_department'>;
export type UserWrite = {
  email: string; password?: string; full_name?: string; phone?: string;
  department_id?: number; position_id?: number; manager_id?: number | null; role_ids?: number[];
};

export function changedUserFields(data: UserWrite, user: User): UserWrite {
  const patch = { ...data };
  if (patch.full_name === (user.full_name ?? '')) delete patch.full_name;
  if (patch.phone === (user.phone ?? '')) delete patch.phone;
  if (patch.department_id === user.department?.id) delete patch.department_id;
  if (patch.position_id === (user.position_id ?? user.position?.id)) delete patch.position_id;
  if (patch.manager_id === (user.manager_id ?? user.manager?.id ?? null)) delete patch.manager_id;
  if (patch.role_ids?.length === user.user_roles.length &&
      user.user_roles.every(({ role }) => patch.role_ids?.includes(role.id))) delete patch.role_ids;
  return patch;
}
