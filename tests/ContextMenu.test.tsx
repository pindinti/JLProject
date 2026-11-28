import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ContextMenu } from "../src/ContextMenu";

describe("ContextMenu", () => {
  it("opens with the first item focused and supports arrow, Home, End, and Escape", () => {
    render(<ContextMenu label="Ações do produto: Projeto" menuId="project-actions">
      <button role="menuitem" type="button">Editar</button>
      <button role="menuitem" type="button">Clonar</button>
      <button role="menuitem" type="button">Arquivar</button>
    </ContextMenu>);

    const trigger = screen.getByRole("button", { name: "Ações do produto: Projeto" });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: "End" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(items[2]!, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(document.activeElement).toBe(within(screen.getByRole("menu")).getAllByRole("menuitem")[2]);
  });

  it("closes after selection, restores focus, and dismisses outside", () => {
    const onSelect = vi.fn();
    render(<><button type="button">Outside</button><ContextMenu label="Ações" menuId="actions">
      <button role="menuitem" type="button" onClick={onSelect}>Executar</button>
    </ContextMenu></>);
    const trigger = screen.getByRole("button", { name: "Ações" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Executar" }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens above a trigger near the viewport edge and restores focus after scrolling", () => {
    render(<ContextMenu label="Ações" menuId="floating-actions" floating>
      <button role="menuitem" type="button">Editar</button>
    </ContextMenu>);
    const trigger = screen.getByRole("button", { name: "Ações" });
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(
      new DOMRect(4, window.innerHeight - 34, 28, 28)
    );
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    expect(menu).toHaveStyle({ position: "fixed", bottom: "38px" });
    expect(within(menu).getByRole("menuitem")).toHaveFocus();
    fireEvent.scroll(menu);
    expect(menu).toBeInTheDocument();
    fireEvent.scroll(window);
    expect(menu).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
