import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrioridadeBadge } from "./status";

describe("PrioridadeBadge", () => {
  it.each([
    ["BAIXA", "Prioridade baixa", "ui-badge--success"],
    ["MEDIA", "Prioridade média", "ui-badge--warning"],
    ["ALTA", "Prioridade alta", "ui-badge--danger"],
    ["URGENTE", "Prioridade urgente", "ui-badge--critical"]
  ] as const)("exibe %s com a prioridade em texto, sem depender apenas de cor", (prioridade, texto, classe) => {
    render(<PrioridadeBadge prioridade={prioridade} />);

    const badge = screen.getByText(texto);
    expect(badge).toHaveClass(classe);
  });
});
