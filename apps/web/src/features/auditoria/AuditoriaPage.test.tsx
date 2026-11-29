import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { AuditoriaPage } from "./AuditoriaPage";

const registro = {
  id: "l1",
  usuarioId: "u2",
  usuarioNome: "Usuario 02",
  acao: "RELATORIO_EXPORTADO",
  entidade: "relatorios",
  entidadeId: null,
  metadata: { formato: "csv" },
  criadoEm: "2026-11-29T12:00:00.000Z"
};
const doSistema = { ...registro, id: "l2", usuarioId: null, usuarioNome: null, acao: "ACAO_NOVA", metadata: { ator: "sistema" } };

function api() {
  return vi.fn((url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url.includes("/usuarios")
            ? { data: [] }
            : { data: [registro, doSistema], total: 120, pagina: Number(new URL(url, "http://x").searchParams.get("pagina")), limite: 50 }
        ),
        { status: 200 }
      )
    )
  );
}

const consultas = (fetchMock: ReturnType<typeof api>) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes("/auditoria"));

describe("AuditoriaPage", () => {
  beforeEach(() => {
    localStorage.setItem("polar_user", JSON.stringify({ id: "u1", nome: "Admin", email: "adm@polar.local", papel: "ADM" }));
  });

  it("mostra quem fez o que, em portugues, e passa as paginas", async () => {
    const fetchMock = api();
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<AuditoriaPage />, ["/auditoria"]);

    expect(await screen.findByRole("cell", { name: "Usuario 02" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Exportou relatório" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "formato: csv" })).toBeInTheDocument();
    // Acao sem nome cadastrado aparece com o codigo; registro do sistema diz "Sistema".
    expect(screen.getByRole("cell", { name: "ACAO_NOVA" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Sistema" })).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 3 (120 registros)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
    expect(consultas(fetchMock)[0]).toBe("/api/auditoria?pagina=1&limite=50");

    await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() => expect(consultas(fetchMock).at(-1)).toBe("/api/auditoria?pagina=2&limite=50"));
  });

  it("mostra o erro da API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: { message: "Falhou aqui." } }), { status: 500 })))
    );
    renderWithProviders(<AuditoriaPage />, ["/auditoria"]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Falhou aqui.");
  });
});
