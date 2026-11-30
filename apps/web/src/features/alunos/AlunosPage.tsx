import { Eye } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { canAccess } from "../../app/permissions";
import { useAuth } from "../../app/providers";
import { PageHeader } from "../../components/layout/PageHeader";
import { Button } from "../../components/ui/Button";
import { Carregando } from "../../components/ui/Carregando";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { Select } from "../../components/ui/Select";
import { Table } from "../../components/ui/Table";
import type { AlunoDetalhadoComResumoOcorrencias, Turma } from "../../services/domain";
import { ALUNO_ANONIMIZADO, anonimizarAluno, createAluno, listAlunosDetalhados, listTurmas, updateAluno, definirConsentimentoDoAluno, getEscola } from "../../services/school.service";
import { calcularIndicadorAluno } from "../../services/domain";

const initialAlunoForm = {
  nome: "",
  matricula: "",
  turmaId: "",
  responsavelNome: "",
  responsavelContato: "",
  responsavelEmail: ""
};

export function AlunosPage() {
  const { user } = useAuth();
  const [busca, setBusca] = useState("");
  const [turma, setTurma] = useState("");
  const [alunos, setAlunos] = useState<AlunoDetalhadoComResumoOcorrencias[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(initialAlunoForm);
  // null = modal de cadastro; id = edicao do aluno.
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const canManage = canAccess(user?.papel, "alunos:manage");

  // Estado do modal de confirmação de inativação
  const [confirmTarget, setConfirmTarget] = useState<{ id: string; nome: string } | null>(null);
  const [inativando, setInativando] = useState(false);
  const [apagarTarget, setApagarTarget] = useState<{ id: string; nome: string } | null>(null);
  const [apagando, setApagando] = useState(false);

  async function refreshData() {
    const [nextAlunos, nextTurmas] = await Promise.all([listAlunosDetalhados(), listTurmas()]);
    setAlunos(nextAlunos);
    setTurmas(nextTurmas);
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [nextAlunos, nextTurmas] = await Promise.all([listAlunosDetalhados(), listTurmas()]);
        if (!active) return;
        setAlunos(nextAlunos);
        setTurmas(nextTurmas);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Não foi possível carregar os alunos. Recarregue a página.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, []);

  const data = useMemo(
    () =>
      alunos.filter(
        (aluno) =>
          aluno.nome.toLowerCase().includes(busca.toLowerCase()) &&
          (!turma || aluno.turmaId === turma)
      ),
    [alunos, busca, turma]
  );

  function setAlunoField(field: keyof typeof initialAlunoForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function abrirModal(aluno?: AlunoDetalhadoComResumoOcorrencias) {
    setEditandoId(aluno?.id ?? null);
    setForm(
      aluno
        ? {
            nome: aluno.nome,
            matricula: aluno.matricula,
            turmaId: aluno.turmaId,
            responsavelNome: aluno.responsavelNome ?? "",
            responsavelContato: aluno.responsavelContato ?? "",
            responsavelEmail: aluno.responsavelEmail ?? ""
          }
        : initialAlunoForm
    );
    setFormError("");
    setModalOpen(true);
  }

  async function handleCreateAluno(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.nome.trim() || !form.matricula.trim() || !form.turmaId) {
      setFormError("Preencha nome, matrícula e turma.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      if (editandoId) {
        await updateAluno(editandoId, form);
      } else {
        await createAluno(form);
      }
      setModalOpen(false);
      setForm(initialAlunoForm);
      await refreshData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : editandoId ? "Não foi possível salvar o aluno. Tente de novo." : "Não foi possível cadastrar o aluno. Tente de novo.");
    } finally {
      setSaving(false);
    }
  }

  // Abre o modal de confirmação; não inativa nada ainda
  function handleInativarClick(id: string, nome: string) {
    setConfirmTarget({ id, nome });
  }

  // Só executa a inativação de fato após clique em "Confirmar" no modal
  async function handleConfirmInativar() {
    if (!confirmTarget) return;
    setInativando(true);
    setError("");
    try {
      await updateAluno(confirmTarget.id, { ativo: false });
      await refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível inativar o aluno. Tente de novo.");
    } finally {
      setInativando(false);
      setConfirmTarget(null);
    }
  }

  // LGPD: so para aluno desativado; apaga nome, responsavel e o texto das ocorrencias.
  // So aparece quando a escola liga o registro em Configuracoes.
  const [consentimentoExigido, setConsentimentoExigido] = useState(false);
  useEffect(() => {
    if (!canManage) return;
    getEscola().then(
      (escola) => setConsentimentoExigido(escola.consentimento?.exigido ?? false),
      () => undefined
    );
  }, [canManage]);

  async function alternarConsentimento(id: string, dado: boolean) {
    setError("");
    try {
      await definirConsentimentoDoAluno(id, dado);
      await refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o consentimento. Tente de novo.");
    }
  }

  async function handleConfirmApagar() {
    if (!apagarTarget) return;
    setApagando(true);
    setError("");
    try {
      await anonimizarAluno(apagarTarget.id);
      await refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível apagar os dados. Tente de novo.");
    } finally {
      setApagando(false);
      setApagarTarget(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Alunos"
        description="Procure pelo nome ou pela turma. O histórico de cada aluno mostra todas as ocorrências dele."
        breadcrumb={[{ label: "Início", to: "/" }, { label: "Alunos" }]}
      />
      <div className="page-grid">
        <Card title="Filtros">
          <div className="form-grid">
            <Input label="Busca" value={busca} onChange={(event) => setBusca(event.target.value)} />
            <Select
              label="Turma"
              value={turma}
              onChange={(event) => setTurma(event.target.value)}
              options={[{ label: "Todas", value: "" }, ...turmas.map((item) => ({ label: item.nome, value: item.id }))]}
            />
          </div>
        </Card>
        {error ? <Card className="state-message state-message--danger">{error}</Card> : null}
        <Card title="Lista de alunos" action={canManage ? <Button variant="secondary" onClick={() => abrirModal()}>Novo aluno</Button> : null}>
          {loading ? (
            <Carregando texto="Carregando alunos..." linhas={3} />
          ) : (
            <Table
              data={data}
              columns={[
                { key: "nome", header: "Nome", render: (item) => item.nome },
                { key: "matricula", header: "Matrícula", render: (item) => item.matricula },
                { key: "turma", header: "Turma", render: (item) => item.turma },
                {
                  key: "indicador",
                  header: "Ocorrências",
                  render: (item) => {
                    const indicador = calcularIndicadorAluno(item.totalOcorrencias, item.temOcorrenciaGrave);
                    return (
                      <span className={`status-dot status-dot--${indicador.cor}`}>
                        {indicador.texto}
                      </span>
                    );
                  }
                },
                ...(consentimentoExigido
                  ? [
                      {
                        key: "consentimento",
                        header: "Consentimento",
                        render: (item: (typeof data)[number]) => (
                          <div className="actions-row">
                            {/* A situacao fica escrita ao lado do botao: quem falta aparece na propria lista. */}
                            <span className={`status-dot status-dot--${item.consentimentoEm ? "verde" : "amarelo"}`}>
                              {item.consentimentoEm ? "Registrado" : "Falta"}
                            </span>
                            <Button
                              variant="ghost"
                              onClick={() => void alternarConsentimento(item.id, !item.consentimentoEm)}
                              aria-label={`${item.consentimentoEm ? "Revogar" : "Registrar"} consentimento de ${item.nome}`}
                            >
                              {item.consentimentoEm ? "Revogar" : "Registrar"}
                            </Button>
                          </div>
                        )
                      }
                    ]
                  : []),
                {
                  key: "acao",
                  header: "Ação",
                  render: (item) => (
                    <div className="actions-row">
                      <Link to={`/alunos/${item.id}`}>
                        <Button variant="ghost" icon={<Eye size={18} />}>
                          Ver histórico
                        </Button>
                      </Link>
                      {canManage ? (
                        <Button variant="secondary" onClick={() => abrirModal(item)}>
                          Editar
                        </Button>
                      ) : null}
                      {canManage && item.ativo ? (
                        <Button variant="danger" onClick={() => handleInativarClick(item.id, item.nome)}>
                          Inativar
                        </Button>
                      ) : null}
                      {canManage && !item.ativo && item.nome !== ALUNO_ANONIMIZADO ? (
                        <Button variant="danger" onClick={() => setApagarTarget({ id: item.id, nome: item.nome })}>
                          Apagar dados pessoais
                        </Button>
                      ) : null}
                    </div>
                  )
                }
              ]}
            />
          )}
        </Card>
      </div>
      <Modal title={editandoId ? "Editar aluno" : "Novo aluno"} open={modalOpen} onClose={() => setModalOpen(false)}>
        {formError ? <p className="text-danger">{formError}</p> : null}
        <form className="form-grid" onSubmit={handleCreateAluno}>
          <Input label="Nome" value={form.nome} onChange={(event) => setAlunoField("nome", event.target.value)} />
          <Input label="Matrícula" value={form.matricula} onChange={(event) => setAlunoField("matricula", event.target.value)} />
          <Select
            label="Turma"
            value={form.turmaId}
            onChange={(event) => setAlunoField("turmaId", event.target.value)}
            options={[{ label: "Selecione", value: "" }, ...turmas.map((item) => ({ label: item.nome, value: item.id }))]}
          />
          <Input label="Responsável" value={form.responsavelNome} onChange={(event) => setAlunoField("responsavelNome", event.target.value)} />
          <Input label="Telefone do responsável" value={form.responsavelContato} onChange={(event) => setAlunoField("responsavelContato", event.target.value)} />
          <Input
            label="E-mail do responsável"
            type="email"
            value={form.responsavelEmail}
            onChange={(event) => setAlunoField("responsavelEmail", event.target.value)}
          />
          <div className="actions-row span-2">
            <Button type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar aluno"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!confirmTarget}
        title="Inativar aluno"
        message={`Inativar "${confirmTarget?.nome}"? O histórico continua guardado e dá para reativar depois.`}
        onConfirm={handleConfirmInativar}
        onCancel={() => setConfirmTarget(null)}
        loading={inativando}
      />
      <ConfirmDialog
        open={!!apagarTarget}
        title="Apagar dados pessoais"
        message={`Apagar os dados de "${apagarTarget?.nome}"? Somem o nome, a matrícula, os dados do responsável, o texto das ocorrências e as observações do histórico. O nome e a matrícula também saem de outras ocorrências, por busca de texto: abreviação e apelido não são encontrados. Nas ocorrências com outros alunos, saem só as menções a este. As ocorrências continuam contando nos relatórios, sem identificação. Não dá para desfazer.`}
        confirmLabel="Apagar dados"
        onConfirm={handleConfirmApagar}
        onCancel={() => setApagarTarget(null)}
        loading={apagando}
      />
    </>
  );
}
