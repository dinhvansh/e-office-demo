export type DepartmentNode = {
  id: number; is_active?: boolean; name: string; code?: string | null; parent_id?: number | null; description?: string | null;
  manager_id?: number | null; manager?: Pick<Person, 'id' | 'email' | 'full_name'> | null;
  children?: DepartmentNode[]; _count?: { users: number; children?: number };
};
export type Position = { id: number; code: string; name: string; level?: number | null; _count?: { users: number } };
export type Role = { id: number; name: string; description?: string | null };
export type Person = {
  id: number; email: string; full_name?: string | null; avatar_url?: string | null;
  status?: string | null;
  department_id?: number | null; manager_id?: number | null; position_id?: number | null;
  department?: { id: number; name: string } | null; position?: Position | null;
  manager?: Pick<Person, 'id' | 'email' | 'full_name'> | null;
};

export type Branch = {
  id: number; title: string; subtitle: string; search: string;
  department?: DepartmentNode; person?: Person; children: Branch[]; broken?: boolean;
};

const nameOf = (p: Pick<Person, 'full_name' | 'email'>) => p.full_name || p.email;
export function departmentTree(nodes: DepartmentNode[]): Branch[] {
  return nodes.map(department => ({
    id: department.id, title: department.name, subtitle: department.manager ? nameOf(department.manager) : '',
    search: [department.name, department.code, department.manager?.full_name, department.manager?.email].join(' '),
    department, children: departmentTree(department.children ?? []),
  }));
}

// Only actual direct manager IDs create edges. Preserve isolated employees and flag malformed reporting chains.
export function reportingTree(people: Person[]) {
  const entries = new Map<number, Branch>();
  for (const person of people) entries.set(person.id, {
    id: person.id, title: nameOf(person), subtitle: person.position?.name ?? '',
    search: [person.full_name, person.email, person.position?.name, person.department?.name].join(' '),
    person, children: [],
  });
  const checked = new Set<number>();
  for (const node of entries.values()) {
    const path = new Set<number>();
    let current: Branch | undefined = node;
    while (current && !checked.has(current.id)) {
      if (path.has(current.id)) {
        let cycle: Branch | undefined = current;
        do {
          cycle.broken = true;
          cycle = entries.get(cycle.person?.manager_id ?? -1);
        } while (cycle && cycle !== current);
        break;
      }
      path.add(current.id);
      current = entries.get(current.person?.manager_id ?? -1);
    }
    path.forEach(id => checked.add(id));
  }
  const roots: Branch[] = [];
  for (const node of entries.values()) {
    const parent = entries.get(node.person?.manager_id ?? -1);
    if (!node.broken && parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd').trim();
export const cardWidth = 226;
export const cardHeight = 118;
export const levelGap = 54;

export function layoutChart(roots: Branch[], query: string, folded: Set<number>, expanded: boolean) {
  const term = normalize(query);
  let matches = 0;
  let cursor = 0;
  let height = 0;
  const boxes: Array<{ node: Branch; left: number; top: number; open: boolean; hit: boolean }> = [];
  const lines: string[] = [];
  function place(node: Branch, depth: number): number | null {
    const hit = !!term && normalize(node.search).includes(term);
    const open = !!term || ((expanded || depth < 2) !== folded.has(node.id));
    const children = open ? node.children.map(child => place(child, depth + 1)).filter((x): x is number => x !== null) : [];
    if (term && !hit && !children.length) return null;
    if (hit) matches++;
    const center = children.length ? (children[0] + children[children.length - 1]) / 2 : cursor + cardWidth / 2 + 24;
    if (!children.length) cursor += cardWidth + 22;
    const top = 106 + depth * (cardHeight + levelGap);
    height = Math.max(height, top + cardHeight + 38);
    boxes.push({ node, left: center - cardWidth / 2, top, open, hit });
    if (children.length) connect(center, top + cardHeight, children, top + cardHeight + levelGap);
    return center;
  }
  function connect(x: number, y: number, children: number[], end: number) {
    const mid = end - 21;
    lines.push('M' + x + ' ' + y + 'V' + mid + ' M' + children[0] + ' ' + mid + 'H' + children[children.length - 1]
      + children.map(child => ' M' + child + ' ' + mid + 'V' + end).join(''));
  }
  const centers = roots.map(root => place(root, 0)).filter((x): x is number => x !== null);
  const width = cursor + 26;
  const center = centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : width / 2;
  if (centers.length) connect(center, 66, centers, 106);
  return { boxes: boxes.sort((a,b) => a.top - b.top || a.left - b.left), width, height, center, lines, matches };
}
