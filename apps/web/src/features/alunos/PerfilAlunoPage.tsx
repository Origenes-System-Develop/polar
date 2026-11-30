import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Download } from "lucide-react";
import { canAccess } from "../../app/permissions";
import { useAuth } from "../../app/providers";
import { PageHeader } from "../../components/layout/PageHeader";
import { Button } from "../../components/ui/Button";
import { baixarDadosDoAluno } from "../lgpd/lgpd.service";
import { Card } from "../../components/ui/Card";
import { Carregando } from "../../components/ui/Carregando";
import { Table } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { PAPEL_ALUNO_LABEL, type AlunoDetalhado, type AlunoTurmaHistorico, type OcorrenciaDetalhada, type Turma } from "../../services/domain";
import { getAlunoDetalhado, listHistoricoTurmas, listOcorrenciasDetalhadas, listTurmas } from "../../services/school.service";
import { PrioridadeBadge, StatusBadge } from "../ocorrencias/status";

export function PerfilAlunoPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [active, setActive] = useState("ocorrencias");
  const [aluno, setAluno] = useState<AlunoDetalhado | null>(null);
  const [ocorrencias, setOcorrencias] = useState<OcorrenciaDetalhada[]>([]);
  const [historicoTurmas, setHistoricoTurmas] = useState<AlunoTurmaHistorico[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let activeRequest = true;

    async function load() {
      if (!id) return;
      try {
        const [nextAluno, nextOcorrencias, nextHistoricoTurmas, nextTurmas] = await Promise.all([
          getAlunoDetalhado(id),
          listOcorrenciasDetalhadas(),
          listHistoricoTurmas(id),
          listTurmas()
        ]);
        if (!activeRequest) return;
        setAluno(nextAluno);
        setOcorrencias(nextOcorrencias.filter((item) => item.envolvidos.some((envolvido) => envolvido.alunoId === id)));
        setHistoricoTurmas(nextHistoricoTurmas);
        setTurmas(nextTurmas);
        setError("");
      } catch (err) {
        if (!activeRequest) return;
        setError(err instanceof Error ? err.message : "Não foi possível carregar o histórico do aluno. Recarregue a página.");
      } finally {
        if (activeRequest) setLoading(false);
      }
    }

    void load();

    return () => {
      activeRequest = false;
    };
  }, [id]);

  if (loading && !aluno) {
    return (
      <>
        <PageHeader title="Histórico do aluno" breadcrumb={[{ label: "Início", to: "/" }, { label: "Alunos", to: "/alunos" }, { label: "Carregando" }]} />
        <Card>
          <Carregando texto="Carregando histórico..." linhas={3} />
        </Card>
      </>
    );
  }

  if (!aluno) {
    return (
      <>
        <PageHeader title="Histórico do aluno" breadcrumb={[{ label: "Início", to: "/" }, { label: "Alunos", to: "/alunos" }, { label: "Não encontrado" }]} />
        <Card className="state-message state-message--danger">{error || "Aluno não encontrado."}</Card>
      </>
    );
  }

  const turmasPorId = new Map(turmas.map((turma) => [turma.id, turma]));
  const historicoTurmasDetalhado = historicoTurmas.map((item) => ({
    ...item,
    turma: turmasPorId.get(item.turmaId)?.nome ?? "Turma não encontrada"
  }));

  return (
    <>
      <PageHeader title={aluno.nome} breadcrumb={[{ label: "Início", to: "/" }, { label: "Alunos", to: "/alunos" }, { label: aluno.nome }]} />
      <div className="page-grid">
        {error ? <Card className="state-message state-message--danger">{error}</Card> : null}
        <Card
          title="Dados do aluno"
          action={
            canAccess(user?.papel, "lgpd:view") ? (
              <Button
                variant="secondary"
                icon={<Download size={16} />}
                onClick={() => void baixarDadosDoAluno(aluno.id).then(() => setError(""), (falha: unknown) => setError(falha instanceof Error ? falha.message : "Não foi possível exportar os dados."))}
              >
                Exportar dados do aluno
              </Button>
            ) : null
          }
        >
          <div className="grid-3">
            <p>
              <strong>Matrícula:</strong> {aluno.matricula}
            </p>
            <p>
              <strong>Turma:</strong> {aluno.turma}
            </p>
            <p>
              <strong>Status:</strong> {aluno.ativo ? "Ativo" : "Inativo"}
            </p>
          </div>
        </Card>
        <Card>
          <Tabs
            active={active}
            onChange={setActive}
            items={[
              {
                id: "ocorrencias",
                label: "Ocorrências",
                content: (
                  <Table
                    data={ocorrencias}
                    columns={[
                      { key: "categoria", header: "Categoria", render: (item) => item.categoria },
                      {
                        key: "papel",
                        header: "Papel",
                        render: (item) => PAPEL_ALUNO_LABEL[item.envolvidos.find((e) => e.alunoId === id)?.papel ?? "NAO_INFORMADO"]
                      },
                      { key: "prioridade", header: "Prioridade", render: (item) => <PrioridadeBadge prioridade={item.prioridade} /> },
                      { key: "status", header: "Status", render: (item) => <StatusBadge status={item.status} /> }
                    ]}
                  />
                )
              },
              {
                id: "turmas",
                label: "Turmas",
                content: (
                  <Table
                    data={historicoTurmasDetalhado}
                    columns={[
                      { key: "ano", header: "Ano letivo", render: (item) => item.anoLetivo },
                      { key: "turma", header: "Turma", render: (item) => item.turma },
                      {
                        key: "registrado", header: "Registrado em", render: (item) => new Intl.DateTimeFormat("pt-BR", {
                          day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
                        }).format(new Date(item.criadoEm))
                      }
                    ]}
                    empty="Nenhum vínculo de turma registrado."
                  />
                )
              }
            ]}
          />
        </Card>
      </div>
    </>
  );
}
