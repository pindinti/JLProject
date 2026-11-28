import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChangeHistoryDialog } from "../src/ChangeHistoryDialog";

function FormDialogHarness({ busy = false }: { busy?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>Abrir</button>{open &&
    <ChangeHistoryDialog title="Editar item" closeLabel="Fechar" onClose={() => setOpen(false)}
      hasUnsavedChanges dismissOnBackdrop={false} busy={busy}
      footer={(requestClose) => <button type="button" onClick={requestClose}>Cancelar</button>}>
      <label>Nome<input defaultValue="Nome inicial" /></label>
    </ChangeHistoryDialog>}</>;
}

afterEach(() => vi.restoreAllMocks());

describe("ChangeHistoryDialog form safeguards", () => {
  it("does not dismiss from the backdrop and confirms before discarding changes", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<FormDialogHarness />);
    const opener = screen.getByRole("button", { name: "Abrir" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Editar item" });
    fireEvent.mouseDown(dialog.parentElement!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Nome")).toHaveValue("Nome inicial");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("blocks dismissal while an operation is pending", () => {
    const onClose = vi.fn();
    render(<ChangeHistoryDialog title="Aguarde" closeLabel="Fechar" onClose={onClose} busy
      footer={(requestClose) => <button type="button" onClick={requestClose}>Cancelar</button>}>
      <input aria-label="Campo" />
    </ChangeHistoryDialog>);
    const dialog = screen.getByRole("dialog", { name: "Aguarde" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
