import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { PageHeader } from "../../components/layout/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Escolha } from "../../components/ui/Escolha";
import { Input } from "../../components/ui/Input";
import { listAlunosDetalhados, listCategoriasAtivas } from "../../services/school.service";
import {
  PAPEL_ALUNO_LABEL,
  PRIORIDADES_OCORRENCIA,
  type AlunoDetalhado,
  type Categoria,
  type Ocorrencia,
  type PapelAluno,
  type PrioridadeOcorrencia,
  type UpdateOcorrenciaPayload
} from "../../services/domain";
import { ApiError } from "../../services/api";
import { BuscaAluno } from "./BuscaAluno";
import { createOcorrencia, getOcorrencia, updateOcorrencia } from "./ocorrencias.service";

export const DICA_DESCRICAO =
  "Descreva só o que foi dito ou feito. Não inclua diagnóstico, laudo, religião, origem ou orientação sexual, nem dados de outras pessoas, salvo se indispensáveis.";

const camposEditaveis = ["categoria", "prioridade", "descricao", "local", "testemunhas", "papelAluno"] as const;

// Prioridade e bimestre nao tem valor inicial: quem registra escolhe. Um padrao
// ("Media", "1º bimestre") seria aceito sem ninguem conferir e entraria errado no dado.
const schema = z.object({
  alunoId: z.string().min(1, "Selecione um aluno."),
  categoria: z.string().min(1, "Informe a categoria."),
  prioridade: z.enum(["BAIXA", "MEDIA", "ALTA", "URGENTE"], { message: "Informe a prioridade." }),
  bimestre: z.coerce.number().int().min(1, "Informe o bimestre.").max(4, "Informe o bimestre."),
  descricao: z.string().min(10, "Descreva a ocorrência com pelo menos 10 caracteres."),
  local: z.string().min(1, "Informe o local."),
  testemunhas: z.string().optional(),
  // Vazio: ninguem escolheu, e a API grava "nao informado".
  papelAluno: z.enum(["", "NAO_INFORMADO", "AUTOR", "VITIMA", "ENVOLVIDO"])
});

interface FormState {
  alunoId: string;
  categoria: string;
  prioridade: string;
  bimestre: string;
  descricao: string;
  local: string;
  testemunhas: string;
  papelAluno: PapelAluno | "";
}

const initialState: FormState = {
  alunoId: "",
  categoria: "",
  prioridade: "",
  bimestre: "",
  descricao: "",
  local: "",
  testemunhas: "",
  papelAluno: ""
};

const BIMESTRES = [1, 2, 3, 4].map((numero) => ({ value: String(numero), label: `${numero}º bimestre` }));

// Cor de cada prioridade, a mesma dos selos da lista.
const TOM_PRIORIDADE = { BAIXA: "success", MEDIA: "warning", ALTA: "danger", URGENTE: "critical" } as const;

// Mesma tela para registrar e para o autor editar (rota /ocorrencias/:id/editar).
export function NovaOcorrenciaPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [original, setOriginal] = useState<Ocorrencia | null>(null);
  const [form, setForm] = useState<FormState>(initialState);
  const [alunos, setAlunos] = useState<AlunoDetalhado[]>([]);
  const [ativas, setAtivas] = useState<Categoria[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [moderacao, setModeracao] = useState<{ mensagem: string; sugestao: string | null; dadosPessoais: string[] } | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [nextAlunos, atual, nextCategorias] = await Promise.all([
          listAlunosDetalhados(),
          id ? getOcorrencia(id) : Promise.resolve(null),
          listCategoriasAtivas()
        ]);
        if (!active) return;
        setAlunos(nextAlunos);
        setAtivas(nextCategorias);
        if (atual) {
          setOriginal(atual);
          setForm({
            alunoId: atual.alunoId,
            categoria: atual.categoria,
            prioridade: atual.prioridade,
            bimestre: String(atual.bimestre),
            descricao: atual.descricao,
            local: atual.local ?? "",
            testemunhas: atual.testemunhas ?? "",
            papelAluno: atual.papelAluno ?? ""
          });
        }
        setApiError("");
      } catch (err) {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : "Não foi possível carregar os alunos. Recarregue a página.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [id]);

  function setField(field: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
    if (field === "descricao" || field === "testemunhas") setModeracao(null);
  }

  const editando = Boolean(id);

  // Ocorrencia antiga pode ter categoria fora da lista: mantem como opcao para nao sumir.
  const lista = ativas.map((categoria) => categoria.nome);
  const categorias = original && !lista.includes(original.categoria) ? [...lista, original.categoria] : lista;
  // Categorias que a escola marcou (discriminacao, de inicio) pedem o papel do aluno.
  const exigePapel = ativas.some((categoria) => categoria.nome === form.categoria && categoria.exigePapelAluno);

  async function registrar(confirmarModeracao = false) {
    const result = schema.safeParse(form);
    const faltaPapel = exigePapel && (form.papelAluno === "" || form.papelAluno === "NAO_INFORMADO");
    if (!result.success || faltaPapel) {
      setErrors({
        ...(result.success ? {} : Object.fromEntries(Object.entries(result.error.flatten().fieldErrors).map(([key, value]) => [key, value?.[0]]))),
        ...(faltaPapel && { papelAluno: "Informe se o aluno foi autor, vítima ou envolvido." })
      });
      return;
    }

    setSubmitting(true);
    setErrors({});
    setApiError("");
    setModeracao(null);
    try {
      if (editando) {
        // Sem a ocorrencia carregada nao ha o que editar -- e nunca cai no registro.
        if (!original) return;
        const alteracoes: UpdateOcorrenciaPayload = Object.fromEntries(
          camposEditaveis.filter((campo) => result.data[campo] !== (original[campo] ?? "")).map((campo) => [campo, result.data[campo]])
        );
        // A API recusa corpo vazio; sem mudanca, so volta para o detalhe.
        if (Object.keys(alteracoes).length > 0) {
          await updateOcorrencia(original.id, { ...alteracoes, ...(confirmarModeracao && { confirmarModeracao }) });
        }
        navigate(`/ocorrencias/${original.id}`, { state: { aviso: { texto: "Alterações salvas." } } });
        return;
      }
      const ocorrencia = await createOcorrencia({
        alunoId: result.data.alunoId,
        categoria: result.data.categoria,
        prioridade: result.data.prioridade as PrioridadeOcorrencia,
        bimestre: result.data.bimestre,
        descricao: result.data.descricao,
        local: result.data.local,
        testemunhas: result.data.testemunhas,
        ...(result.data.papelAluno && { papelAluno: result.data.papelAluno }),
        ...(confirmarModeracao && { confirmarModeracao })
      });
      navigate(`/ocorrencias/${ocorrencia.id}`, {
        state: { aviso: { texto: "Ocorrência registrada.", acao: { rotulo: "Registrar outra", to: "/ocorrencias/nova" } } }
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONTEUDO_INADEQUADO") {
        const detalhes = err.details as { sugestao?: string | null; dadosPessoais?: string[] } | null;
        setModeracao({ mensagem: err.message, sugestao: detalhes?.sugestao ?? null, dadosPessoais: detalhes?.dadosPessoais ?? [] });
      } else {
        setApiError(err instanceof Error ? err.message : editando ? "Não foi possível salvar a ocorrência. Tente de novo." : "Não foi possível registrar a ocorrência. Tente de novo.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void registrar();
  }

  return (
    <>
      <PageHeader
        title={editando ? "Editar ocorrência" : "Registrar ocorrência"}
        description={editando ? undefined : "Os campos com * são obrigatórios."}
        breadcrumb={[{ label: "Início", to: "/" }, { label: "Ocorrências", to: "/ocorrencias" }, { label: editando ? "Editar" : "Nova" }]}
      />
      {apiError ? (
        <Card className="state-message state-message--danger" role="alert">
          {apiError}
        </Card>
      ) : null}
      <form onSubmit={handleSubmit} noValidate>
        <Card className="form-unico">
        <section className="form-bloco">
          <h2 className="form-bloco__titulo">Aluno</h2>
          <BuscaAluno alunos={alunos} value={form.alunoId} onChange={(alunoId) => setField("alunoId", alunoId)} loading={loading} travado={editando} error={errors.alunoId} />
        </section>

        <section className="form-bloco">
          <h2 className="form-bloco__titulo">O que aconteceu</h2>
          <Escolha
            legend="Categoria"
            name="categoria"
            required
            value={form.categoria}
            onChange={(valor) => setField("categoria", valor)}
            error={errors.categoria}
            options={categorias.map((categoria) => ({ label: categoria, value: categoria }))}
          />
          <Escolha
            legend={exigePapel ? "Papel do aluno no fato" : "Papel do aluno no fato (opcional)"}
            name="papelAluno"
            required={exigePapel}
            value={form.papelAluno}
            onChange={(valor) => setField("papelAluno", valor)}
            error={errors.papelAluno}
            options={(["NAO_INFORMADO", "AUTOR", "VITIMA", "ENVOLVIDO"] as const)
              .filter((papel) => !exigePapel || papel !== "NAO_INFORMADO")
              .map((papel) => ({ label: PAPEL_ALUNO_LABEL[papel], value: papel }))}
          />
          <label className="ui-field" htmlFor="descricao">
            <span>
              Descrição
              <i className="ui-field__obrigatorio" aria-hidden="true"> *</i>
            </span>
            <textarea
              id="descricao"
              required
              value={form.descricao}
              onChange={(event) => setField("descricao", event.target.value)}
              aria-invalid={Boolean(errors.descricao) || Boolean(moderacao)}
              aria-describedby={errors.descricao ? "descricao-dica descricao-erro" : "descricao-dica"}
              placeholder="Conte o que foi dito ou feito, sem opinião."
            />
            {/* Orientacao fixa (LGPD, dados sensiveis): o placeholder some ao digitar. */}
            <small className="ui-field__dica" id="descricao-dica">
              {DICA_DESCRICAO}
            </small>
            {errors.descricao ? <small className="ui-field__error" id="descricao-erro">{errors.descricao}</small> : null}
          </label>
          {moderacao ? (
            <div className="moderation-notice" role="alert">
              <strong>{moderacao.mensagem}</strong>
              {moderacao.sugestao ? (
                <>
                  <p>Sugestão de texto. Só entra se você clicar em &quot;Usar sugestão&quot;:</p>
                  <blockquote>{moderacao.sugestao}</blockquote>
                </>
              ) : (
                <p>
                  {moderacao.dadosPessoais.length
                    ? `Encontrado: ${moderacao.dadosPessoais.join(", ")}.`
                    : "Descreva o fato (o que foi dito ou feito) sem repetir o termo ofensivo."}
                </p>
              )}
              <div className="actions-row">
                {moderacao.sugestao ? (
                  <Button variant="secondary" onClick={() => setField("descricao", moderacao.sugestao ?? "")}>
                    Usar sugestão
                  </Button>
                ) : null}
                <Button variant="ghost" disabled={submitting} onClick={() => void registrar(true)}>
                  {editando ? "Manter meu texto e salvar" : "Manter meu texto e registrar"}
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="form-bloco">
          <h2 className="form-bloco__titulo">Prioridade e período</h2>
          <div className="form-grid">
            <Escolha
              legend="Prioridade"
              name="prioridade"
              required
              value={form.prioridade}
              onChange={(valor) => setField("prioridade", valor)}
              error={errors.prioridade}
              options={PRIORIDADES_OCORRENCIA.map(({ label, value }) => ({ label, value, tone: TOM_PRIORIDADE[value] }))}
            />
            <Escolha legend="Bimestre" name="bimestre" required value={form.bimestre} onChange={(valor) => setField("bimestre", valor)} error={errors.bimestre} disabled={editando} options={BIMESTRES} />
          </div>
        </section>

        <section className="form-bloco">
          <h2 className="form-bloco__titulo">Onde</h2>
          <div className="form-grid">
            <Input label="Local" required value={form.local} onChange={(event) => setField("local", event.target.value)} error={errors.local} placeholder="Exemplo: pátio, sala 12" />
            <Input
            label="Testemunhas (opcional)"
            value={form.testemunhas}
            onChange={(event) => setField("testemunhas", event.target.value)}
            dica="Use as iniciais ou a turma, não o nome completo."
          />
          </div>
        </section>

        <div className="actions-row">
          <Button type="submit" disabled={submitting} icon={<Save size={18} />}>
            {submitting ? "Salvando..." : editando ? "Salvar alterações" : "Registrar"}
          </Button>
        </div>
        </Card>
      </form>
    </>
  );
}
