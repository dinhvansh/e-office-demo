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

export const personWidth = 196;
export const personHeight = 78;
const teamHeader = 44;
export function layoutTeam(people: Person[], collapsed: Set<number>) {
  const boxes: Array<{ node: Branch; left: number; top: number; open: boolean }> = [];
  const lines: string[] = [];
  let cursor = 0;
  let height = 110;
  function place(node: Branch, depth: number): number {
    const top = teamHeader + 14 + depth * (personHeight + 42);
    const open = !collapsed.has(node.id);
    const children = open ? node.children.map(child => place(child, depth + 1)) : [];
    const x = children.length ? (children[0] + children[children.length - 1]) / 2 : cursor + personWidth / 2 + 14;
    if (!children.length) cursor += personWidth + 16;
    height = Math.max(height, top + personHeight + 28);
    boxes.push({ node, left: x - personWidth / 2, top, open });
    if (children.length) {
      const mid = top + personHeight + 24;
      lines.push('M' + x + ' ' + (top + personHeight) + 'V' + mid + ' M' + children[0] + ' ' + mid +
        'H' + children[children.length - 1] + children.map(cx => ' M' + cx + ' ' + mid + 'v18').join(''));
    }
    return x;
  }
  const roots = reportingTree(people);
  roots.forEach(root => place(root, 0));
  const width = Math.max(cardWidth, cursor + 12);
  return { boxes: boxes.sort((a,b) => a.top - b.top || a.left - b.left), width, height, lines, count: people.length };
}

export function layoutChart(roots: Branch[], query: string, folded: Set<number>, expanded: boolean,
  teams = new Map<number, ReturnType<typeof layoutTeam>>()) {
  const term = normalize(query);
  let matches = 0;
  let cursor = 0;
  let height = 0;
  const boxes: Array<{ node: Branch; left: number; top: number; open: boolean; hit: boolean }> = [];
  const lines: string[] = [];
  const links = new Map<number, number[]>();
  function place(node: Branch, depth: number, top: number): number | null {
    const hit = !!term && normalize(node.search).includes(term);
    const open = !!term || ((expanded || depth < 2) !== folded.has(node.id));
    const team = teams.get(node.id);
    const start = cursor;
    const firstBox = boxes.length;
    const bottom = top + cardHeight + (team ? team.height + 20 : 0);
    const children = open ? node.children.map(child => place(child, depth + 1, bottom + levelGap)).filter((x): x is number => x !== null) : [];
    if (term && !hit && !children.length) return null;
    if (hit) matches++;
    if (!children.length) cursor += cardWidth + 22;
    // Reserve the entire team width, including when its subdepartments are narrower.
    const span = cursor - start;
    const needed = (team?.width ?? cardWidth) + 22;
    if (span < needed) {
      const shift = (needed - span) / 2;
      for (let i = firstBox; i < boxes.length; i++) boxes[i].left += shift;
      cursor += needed - span;
    }
    const center = start + (cursor - start) / 2 + 13;
    height = Math.max(height, bottom + 38);
    boxes.push({ node, left: center - cardWidth / 2, top, open, hit });
    if (children.length) links.set(node.id, children);
    return node.id;
  }
  function connect(x: number, y: number, children: number[], end: number) {
    const mid = end - 21;
    lines.push('M' + x + ' ' + y + 'V' + mid + ' M' + Math.min(x, children[0]) + ' ' + mid + 'H' + Math.max(x, children[children.length - 1])
      + children.map(child => ' M' + child + ' ' + mid + 'V' + end).join(''));
  }
  const rootIds = roots.map(root => place(root, 0, 106)).filter((x): x is number => x !== null);
  const centerById = new Map(boxes.map(box => [box.node.id, box.left + cardWidth / 2]));
  const centers = rootIds.map(id => centerById.get(id)!);
  for (const box of boxes) {
    const ids = links.get(box.node.id);
    if (!ids) continue;
    const team = teams.get(box.node.id);
    const y = box.top + cardHeight + (team ? team.height + 20 : 0);
    connect(centerById.get(box.node.id)!, y, ids.map(id => centerById.get(id)!), y + levelGap);
  }
  const width = cursor + 26;
  const center = centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : width / 2;
  if (centers.length) connect(center, 66, centers, 106);
  return { boxes: boxes.sort((a,b) => a.top - b.top || a.left - b.left), width, height, center, lines, matches };
}
