import { Plus, X } from "lucide-react";
import { useState } from "react";
import { iniciaisDe } from "../../components/layout/iniciais";
import { Button } from "../../components/ui/Button";
import { Escolha } from "../../components/ui/Escolha";
import { PAPEL_ALUNO_LABEL, type AlunoDetalhado, type PapelAluno } from "../../services/domain";
import { BuscaAluno } from "./BuscaAluno";

// Papel vazio: ninguem escolheu ainda.
export interface Envolvido {
  alunoId: string;
  papel: PapelAluno | "";
}

const PAPEIS = ["NAO_INFORMADO", "AUTOR", "VITIMA", "ENVOLVIDO"] as const;

// Com mais de um aluno o papel de todos e obrigatorio; com um so, apenas nas categorias marcadas.
export function semPapelObrigatorio(envolvidos: Envolvido[], exigePapel: boolean): Envolvido[] {
  if (envolvidos.length < 2 && !exigePapel) return [];
  return envolvidos.filter((e) => e.papel === "" || e.papel === "NAO_INFORMADO");
}

interface AlunosEnvolvidosProps {
  alunos: AlunoDetalhado[];
  envolvidos: Envolvido[];
  onChange: (envolvidos: Envolvido[]) => void;
  exigePapel: boolean;
  // Depois de uma tentativa de envio, cada cartao sem papel mostra o erro.
  cobrarPapel: boolean;
  loading?: boolean;
  error?: string;
}

// Quem esta na ocorrencia: sem limite de alunos, cada um com o seu papel.
export function AlunosEnvolvidos({ alunos, envolvidos, onChange, exigePapel, cobrarPapel, loading, error }: AlunosEnvolvidosProps) {
  const [adicionando, setAdicionando] = useState(false);
  const porId = new Map(alunos.map((aluno) => [aluno.id, aluno]));
  const disponiveis = alunos.filter((aluno) => aluno.ativo !== false && !envolvidos.some((e) => e.alunoId === aluno.id));
  const varios = envolvidos.length > 1;
  const obrigatorio = varios || exigePapel;
  const faltam = semPapelObrigatorio(envolvidos, exigePapel);
  const incluir = (alunoId: string) => onChange([...envolvidos, { alunoId, papel: "" }]);

  if (envolvidos.length === 0) {
    return <BuscaAluno alunos={disponiveis} onEscolher={incluir} loading={loading} error={error} />;
  }

  return (
    <div className="envolvidos">
      <ul className="envolvidos__lista" aria-label="Alunos envolvidos">
        {envolvidos.map((envolvido) => {
          const aluno = porId.get(envolvido.alunoId);
          const nome = aluno?.nome ?? "Aluno";
          const pendente = faltam.includes(envolvido);
          return (
            <li key={envolvido.alunoId} className="envolvidos__item">
              <div className="busca-aluno__escolhido">
                <span className="busca-aluno__avatar" aria-hidden="true">
                  {iniciaisDe(nome)}
                </span>
                <div className="busca-aluno__dados">
                  <strong>{nome}</strong>
                  <span>Turma: {aluno?.turma ?? "não encontrada"}</span>
                </div>
                <button
                  type="button"
                  className="busca-aluno__trocar"
                  aria-label={varios ? `Retirar ${nome}` : undefined}
                  onClick={() => onChange(envolvidos.filter((e) => e.alunoId !== envolvido.alunoId))}
                >
                  <X size={16} aria-hidden="true" />
                  {varios ? "Retirar" : "Trocar aluno"}
                </button>
              </div>
              <Escolha
                legend={varios ? `Papel de ${nome}` : obrigatorio ? "Papel do aluno no fato" : "Papel do aluno no fato (opcional)"}
                name={`papel-${envolvido.alunoId}`}
                required={obrigatorio}
                value={envolvido.papel}
                onChange={(papel) =>
                  onChange(envolvidos.map((e) => (e.alunoId === envolvido.alunoId ? { ...e, papel: papel as PapelAluno } : e)))
                }
                error={
                  cobrarPapel && pendente
                    ? varios
                      ? `Informe o papel de ${nome}.`
                      : "Informe se o aluno foi autor, vítima ou envolvido."
                    : undefined
                }
                options={PAPEIS.filter((papel) => !obrigatorio || papel !== "NAO_INFORMADO").map((papel) => ({
                  label: PAPEL_ALUNO_LABEL[papel],
                  value: papel
                }))}
              />
            </li>
          );
        })}
      </ul>
      {varios ? (
        <p className="muted" aria-live="polite">
          {envolvidos.length} alunos na ocorrência.
          {faltam.length === 0 ? " Todos com o papel informado." : faltam.length === 1 ? " Falta o papel de 1." : ` Falta o papel de ${faltam.length}.`}
        </p>
      ) : null}
      {adicionando ? (
        <>
          <BuscaAluno alunos={disponiveis} onEscolher={incluir} rotulo="Adicionar aluno" obrigatorio={false} focar loading={loading} />
          <div className="actions-row">
            <Button variant="ghost" onClick={() => setAdicionando(false)}>
              Fechar busca
            </Button>
          </div>
        </>
      ) : (
        <div className="actions-row">
          <Button variant="secondary" icon={<Plus size={18} />} onClick={() => setAdicionando(true)}>
            Adicionar outro aluno
          </Button>
        </div>
      )}
      {error ? <small className="ui-field__error">{error}</small> : null}
    </div>
  );
}
