"use client";

import { useEffect, useRef } from "react";

export function LylImportConfirmation({ reason, onCancel, onConfirm }: { reason: string; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className="dashboard-confirm-dialog lyl-import-confirmation" aria-labelledby="lyl-import-title" aria-describedby="lyl-import-description"
    onCancel={(event) => { event.preventDefault(); onCancel(); }} onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key !== "Tab") return;
      const buttons = [...event.currentTarget.querySelectorAll("button")];
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
      <header><strong id="lyl-import-title">Import saved geometry instead?</strong></header>
      <p id="lyl-import-description">{reason}</p>
      <p>Supported objects stay editable. Incompatible objects with saved meshes become labeled mesh objects, including in undo history. Their generator controls and exact CAD data will not be retained. Other unsupported content can still block import. Your current project and original LYL file will not be overwritten.</p>
      <div className="dashboard-confirm-actions">
        <button className="dashboard-confirm-cancel" type="button" autoFocus onClick={onCancel}>Cancel</button>
        <button className="dashboard-confirm-save" type="button" onClick={onConfirm}>Import saved geometry</button>
      </div>
  </dialog>;
}
