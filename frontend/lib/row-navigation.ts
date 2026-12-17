import type { KeyboardEvent, MouseEvent } from "react";

export function rowNavigation(open: () => void) {
  return {
    tabIndex: -1,
    onClick(event: MouseEvent<HTMLTableRowElement>) {
      const target = event.target;
      // Portal menu events bubble through React even outside the row DOM.
      if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
      if (event.defaultPrevented || target.closest("button, a, input, select, textarea, [role=menuitem]")) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true)) return;
      open();
    },
    onKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
      if (event.target !== event.currentTarget || event.repeat || event.defaultPrevented) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    },
  };
}
