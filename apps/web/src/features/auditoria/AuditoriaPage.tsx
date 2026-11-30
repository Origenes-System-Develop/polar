import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "../../components/layout/PageHeader";
import { Button } from "../../components/ui/Button";
import { CampoData } from "../../components/ui/CampoData";
import { Card } from "../../components/ui/Card";
import { Carregando } from "../../components/ui/Carregando";
import { Select } from "../../components/ui/Select";
import { Table } from "../../components/ui/Table";
import type { Usuario } from "../../services/domain";
import { consultarAuditoria, listUsuarios, type PaginaAuditoria, type RegistroAuditoria } from "../../services/school.service";
import { ACOES_AUDITORIA, ENTIDADES_AUDITORIA } from "./acoes";

const LIMITE = 50;
const SEM_FILTRO = { usuarioId: "", acao: "", entidade: "", de: "", ate: "" };

const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

function opcoes(todos: string, nomes: Record<string, string>) {
  return [{ value: "", label: todos }, ...Object.entries(nomes).map(([value, label]) => ({ value, label }))];
}

function quem(registro: RegistroAuditoria): string {
  if (registro.usuarioNome) return registro.usuarioNome;
  if (registro.metadata.ator === "responsavel") return "Responsável";
  if (registro.metadata.ator === "sistema") return "Sistema";
  return "Sem autor";
}

// Os detalhes sao poucos campos soltos: "canal: whatsapp · anos: 5".
function detalhes(registro: RegistroAuditoria): string {
  return Object.entries(registro.metadata)
    .filter(([chave]) => chave !== "ator")
    .map(([chave, valor]) => `${chave}: ${typeof valor === "object" ? JSON.stringify(valor) : String(valor)}`)
    .join(" · ");
}

export function AuditoriaPage() {
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState<PaginaAuditoria | null>(null);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    // Sem a lista, o filtro por pessoa fica so com "Todas as pessoas".
    listUsuarios().then(setUsuarios, () => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    consultarAuditoria({ ...filtro, pagina, limite: LIMITE }).then(
      (dados) => {
        if (!active) return;
        setResultado(dados);
        setError("");
        setLoading(false);
      },
      (erro: unknown) => {
        if (!active) return;
        setError(erro instanceof Error ? erro.message : "Não foi possível carregar a auditoria. Recarregue a página.");
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [filtro, pagina]);

  function filtrar(campo: keyof typeof SEM_FILTRO, valor: string) {
    setFiltro((atual) => ({ ...atual, [campo]: valor }));
    setPagina(1);
  }

  const total = resultado?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / LIMITE));

  return (
    <>
      <PageHeader
        title="Auditoria"
        breadcrumb={[{ label: "Início", to: "/" }, { label: "Auditoria" }]}
        description="Quem fez o quê e quando. Os registros não podem ser alterados."
      />
      <div className="page-grid">
        <Card title="Filtros">
          <div className="form-grid">
            <Select
              label="Pessoa"
              value={filtro.usuarioId}
              onChange={(e) => filtrar("usuarioId", e.target.value)}
              options={[{ value: "", label: "Todas as pessoas" }, ...usuarios.map((u) => ({ value: u.id, label: u.nome }))]}
            />
            <Select label="Ação" value={filtro.acao} onChange={(e) => filtrar("acao", e.target.value)} options={opcoes("Todas as ações", ACOES_AUDITORIA)} />
            <Select
              label="Sobre"
              value={filtro.entidade}
              onChange={(e) => filtrar("entidade", e.target.value)}
              options={opcoes("Qualquer assunto", ENTIDADES_AUDITORIA)}
            />
            <CampoData label="De" value={filtro.de} max={filtro.ate || undefined} onChange={(v) => filtrar("de", v)} />
            <CampoData label="Até" value={filtro.ate} min={filtro.de || undefined} onChange={(v) => filtrar("ate", v)} />
          </div>
          <div className="actions-row">
            <Button
              variant="ghost"
              onClick={() => {
                setFiltro(SEM_FILTRO);
                setPagina(1);
              }}
            >
              Limpar filtros
            </Button>
          </div>
        </Card>
        {error ? (
          <Card className="state-message state-message--danger">
            <p role="alert">{error}</p>
          </Card>
        ) : null}
        <Card title="Registros">
          {loading ? (
            <Carregando texto="Carregando a auditoria..." />
          ) : (
            <Table
              data={resultado?.data ?? []}
              empty="Nenhum registro com esses filtros."
              columns={[
                { key: "quando", header: "Quando", render: (r) => <time dateTime={r.criadoEm}>{dataHora.format(new Date(r.criadoEm))}</time> },
                { key: "quem", header: "Quem", render: quem },
                { key: "acao", header: "O que fez", render: (r) => ACOES_AUDITORIA[r.acao] ?? r.acao },
                { key: "sobre", header: "Sobre", render: (r) => ENTIDADES_AUDITORIA[r.entidade] ?? r.entidade },
                { key: "detalhes", header: "Detalhes", render: (r) => <span className="muted">{detalhes(r) || "Sem detalhes"}</span> }
              ]}
            />
          )}
          <nav className="actions-row" aria-label="Páginas da auditoria">
            <Button variant="secondary" icon={<ChevronLeft size={18} />} disabled={loading || pagina <= 1} onClick={() => setPagina(pagina - 1)}>
              Anterior
            </Button>
            <span role="status">
              Página {pagina} de {paginas} ({total} {total === 1 ? "registro" : "registros"})
            </span>
            <Button variant="secondary" icon={<ChevronRight size={18} />} disabled={loading || pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
              Próxima
            </Button>
          </nav>
        </Card>
      </div>
    </>
  );
}
