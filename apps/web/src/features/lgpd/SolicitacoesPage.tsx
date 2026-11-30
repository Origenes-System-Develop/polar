import { Download, Plus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "../../components/layout/PageHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { CampoData, paraIso } from "../../components/ui/CampoData";
import { Card } from "../../components/ui/Card";
import { Carregando } from "../../components/ui/Carregando";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Select } from "../../components/ui/Select";
import { Table } from "../../components/ui/Table";
import type { Aluno } from "../../services/domain";
import { listAlunos } from "../../services/school.service";
import {
  SITUACOES,
  TIPOS_SOLICITACAO,
  diaBr,
  baixarDadosDoAluno,
  listarSolicitacoes,
  registrarSolicitacao,
  responderSolicitacao,
  type NovaSolicitacao,
  type Situacao,
  type Solicitacao
} from "./lgpd.service";

const mensagem = (erro: unknown, padrao: string) => (erro instanceof Error ? erro.message : padrao);

const novoPedido = (): NovaSolicitacao => ({
  tipo: "ACESSO",
  alunoId: null,
  solicitante: "",
  vinculo: "",
  recebidaEm: paraIso(new Date())
});

export function SolicitacoesPage() {
  const [filtro, setFiltro] = useState<"todas" | "abertas" | "vencendo">("abertas");
  const [itens, setItens] = useState<Solicitacao[]>([]);
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pedido, setPedido] = useState<NovaSolicitacao>(novoPedido);
  const [salvando, setSalvando] = useState(false);
  const [respondendo, setRespondendo] = useState<{ item: Solicitacao; situacao: Situacao; resposta: string; alunoId: string | null } | null>(null);
  const [erroResposta, setErroResposta] = useState("");

  const carregar = useCallback(async () => {
    try {
      setItens(await listarSolicitacoes(filtro));
      setError("");
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível carregar os pedidos. Recarregue a página."));
    } finally {
      setLoading(false);
    }
  }, [filtro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    // Sem a lista, o pedido pode ser registrado sem aluno.
    listAlunos().then(setAlunos, () => undefined);
  }, []);

  async function registrar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    try {
      await registrarSolicitacao(pedido);
      setPedido(novoPedido());
      await carregar();
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível registrar o pedido."));
    } finally {
      setSalvando(false);
    }
  }

  async function responder(evento: FormEvent) {
    evento.preventDefault();
    if (!respondendo) return;
    try {
      const { item, situacao, resposta, alunoId } = respondendo;
      await responderSolicitacao(item.id, situacao, resposta, alunoId === item.alunoId ? undefined : alunoId);
      setRespondendo(null);
      await carregar();
    } catch (erro) {
      setErroResposta(mensagem(erro, "Não foi possível salvar a resposta."));
    }
  }

  async function exportar(alunoId: string) {
    try {
      await baixarDadosDoAluno(alunoId);
      setError("");
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível exportar os dados."));
    }
  }

  const nomeDoAluno = (id: string | null) => (id ? alunos.find((a) => a.id === id)?.nome ?? "Aluno" : "Sem aluno");
  const hoje = paraIso(new Date());

  return (
    <>
      <PageHeader
        title="Pedidos sobre dados pessoais"
        breadcrumb={[{ label: "Início", to: "/" }, { label: "Pedidos sobre dados" }]}
        description="Alunos, responsáveis e funcionários podem pedir para ver, corrigir ou apagar dados. A resposta completa sai em até 15 dias."
      />
      <div className="page-grid">
        <Card title="Registrar um pedido">
          <form className="form-grid" onSubmit={registrar}>
            <Select
              label="O que pediu"
              value={pedido.tipo}
              onChange={(e) => setPedido({ ...pedido, tipo: e.target.value as NovaSolicitacao["tipo"] })}
              options={Object.entries(TIPOS_SOLICITACAO).map(([value, label]) => ({ value, label }))}
            />
            <Select
              label="Aluno"
              value={pedido.alunoId ?? ""}
              onChange={(e) => setPedido({ ...pedido, alunoId: e.target.value || null })}
              options={[{ value: "", label: "Nenhum" }, ...alunos.map((a) => ({ value: a.id, label: `${a.nome} (${a.matricula})` }))]}
            />
            <Input label="Quem pediu" required maxLength={120} value={pedido.solicitante} onChange={(e) => setPedido({ ...pedido, solicitante: e.target.value })} />
            <Input label="Relação com o aluno" maxLength={60} value={pedido.vinculo} onChange={(e) => setPedido({ ...pedido, vinculo: e.target.value })} />
            <CampoData label="Recebido em" value={pedido.recebidaEm} max={hoje} onChange={(v) => setPedido({ ...pedido, recebidaEm: v })} />
            <div className="actions-row span-2">
              <Button type="submit" icon={<Plus size={18} />} disabled={salvando || pedido.solicitante.trim().length < 3 || !pedido.recebidaEm}>
                {salvando ? "Registrando..." : "Registrar pedido"}
              </Button>
            </div>
          </form>
        </Card>
        {error ? (
          <Card className="state-message state-message--danger">
            <p role="alert">{error}</p>
          </Card>
        ) : null}
        <Card title="Pedidos">
          <Select
            label="Mostrar"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as typeof filtro)}
            options={[
              { value: "abertas", label: "Abertos" },
              { value: "vencendo", label: "Vencem em até 3 dias" },
              { value: "todas", label: "Todos" }
            ]}
          />
          {loading ? (
            <Carregando texto="Carregando os pedidos..." />
          ) : (
            <Table
              data={itens}
              empty="Nenhum pedido com esse filtro."
              columns={[
                { key: "tipo", header: "Pedido", render: (i) => TIPOS_SOLICITACAO[i.tipo] },
                {
                  key: "quem",
                  header: "Quem pediu",
                  render: (i) => (
                    <>
                      {i.vinculo ? `${i.solicitante} (${i.vinculo})` : i.solicitante}
                      {i.criadoPorId === null ? <small className="muted"> pela página de privacidade</small> : null}
                    </>
                  )
                },
                { key: "aluno", header: "Aluno", render: (i) => nomeDoAluno(i.alunoId) },
                {
                  key: "prazo",
                  header: "Prazo",
                  render: (i) => (
                    <>
                      {diaBr(i.prazoEm)} {i.situacao === "ABERTA" && i.prazoEm < hoje ? <Badge tone="danger">Atrasado</Badge> : null}
                    </>
                  )
                },
                { key: "situacao", header: "Situação", render: (i) => SITUACOES[i.situacao] },
                {
                  key: "acoes",
                  header: "Ações",
                  render: (i) => (
                    <div className="actions-row">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setErroResposta("");
                          setRespondendo({ item: i, situacao: i.situacao === "ABERTA" ? "ATENDIDA" : i.situacao, resposta: i.resposta, alunoId: i.alunoId });
                        }}
                      >
                        Responder
                      </Button>
                      {i.alunoId ? (
                        <Button variant="ghost" icon={<Download size={16} />} onClick={() => void exportar(i.alunoId!)}>
                          Exportar dados do aluno
                        </Button>
                      ) : null}
                    </div>
                  )
                }
              ]}
            />
          )}
          <p className="muted">
            O arquivo exportado troca nomes de outras pessoas cadastradas por [terceiro], mas não encontra apelidos nem
            abreviações: revise antes de entregar.
          </p>
        </Card>
      </div>
      <Modal title="Responder o pedido" open={respondendo !== null} onClose={() => setRespondendo(null)}>
        {respondendo ? (
          <form onSubmit={responder}>
            <div className="ui-modal__body">
              {respondendo.item.contato || respondendo.item.detalhes || respondendo.item.alunoInformado ? (
                <div className="pedido-dados">
                  <p>
                    <strong>Responder para:</strong> {respondendo.item.contato || "não informado"}
                  </p>
                  <p>
                    <strong>Aluno citado:</strong> {respondendo.item.alunoInformado || "não informado"}
                  </p>
                  <p>
                    <strong>Pedido:</strong> {respondendo.item.detalhes || "sem detalhes"}
                  </p>
                  <p className="muted">Confirme a identidade de quem pediu antes de entregar qualquer dado.</p>
                </div>
              ) : null}
              <Select
                label="Aluno ligado ao pedido"
                value={respondendo.alunoId ?? ""}
                onChange={(e) => setRespondendo({ ...respondendo, alunoId: e.target.value || null })}
                options={[{ value: "", label: "Nenhum" }, ...alunos.map((a) => ({ value: a.id, label: `${a.nome} (${a.matricula})` }))]}
              />
              <Select
                label="Situação"
                value={respondendo.situacao}
                onChange={(e) => setRespondendo({ ...respondendo, situacao: e.target.value as Situacao })}
                options={Object.entries(SITUACOES).map(([value, label]) => ({ value, label }))}
              />
              <label className="ui-field">
                <span>Resposta ou justificativa</span>
                <textarea
                  maxLength={2000}
                  value={respondendo.resposta}
                  onChange={(e) => setRespondendo({ ...respondendo, resposta: e.target.value })}
                />
              </label>
              {erroResposta ? <p role="alert">{erroResposta}</p> : null}
            </div>
            <footer className="ui-modal__footer">
              <Button type="button" variant="ghost" onClick={() => setRespondendo(null)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar resposta</Button>
            </footer>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
