import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "../src/Tabs";

function TabsHarness() {
  const [selected, setSelected] = useState("personal");
  return <Tabs ariaLabel="Configurações" selectedId={selected} onSelect={setSelected} tabs={[
    { id: "personal", label: "Preferências", content: <p>Preferências pessoais</p> },
    { id: "calendar", label: "Calendário", content: <p>Calendário de trabalho</p> },
    { id: "users", label: "Usuários", content: <p>Administração de usuários</p> },
  ]} />;
}

describe("Tabs", () => {
  it("exposes one selected panel and navigates tabs with arrow keys", () => {
    render(<TabsHarness />);
    const personal = screen.getByRole("tab", { name: "Preferências" });
    fireEvent.keyDown(personal, { key: "ArrowRight" });
    const calendar = screen.getByRole("tab", { name: "Calendário" });
    expect(document.activeElement).toBe(calendar);
    expect(calendar).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Calendário de trabalho");
    fireEvent.keyDown(calendar, { key: "End" });
    expect(screen.getByRole("tab", { name: "Usuários" })).toHaveAttribute("aria-selected", "true");
  });
});
