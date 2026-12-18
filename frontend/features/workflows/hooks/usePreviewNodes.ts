import { useRef, useState } from 'react';

export type PreviewNode = {
  id: string;
  workflowId: number;
  blockId: number;
  kind: 'https' | 'email';
  name: string;
  response: string;
  method: string;
  destination: string;
  subject: string;
  body: string;
};

export function usePreviewNodes(workflowId: number) {
  const sequence = useRef(0);
  const nextId = () => 'n' + ++sequence.current;
  const [nodes, setNodes] = useState<PreviewNode[]>([]);
  const [draft, edit] = useState<PreviewNode | null>(null);
  const close = () => edit(null);
  const remove = (id: string) => {
    setNodes(items => items.filter(item => item.id !== id));
    close();
  };
  const apply = (node: PreviewNode) => {
    setNodes(items => items.some(item => item.id === node.id)
      ? items.map(item => item.id === node.id ? node : item) : [...items, node]);
    close();
  };
  return { nodes: nodes.filter(item => item.workflowId === workflowId), draft: draft?.workflowId === workflowId ? draft : null,
    nextId, edit, apply, close, remove };
}
