import { LogOut, Save } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { canAccess } from "../../app/permissions";
import { useAuth } from "../../app/providers";
import { PageHeader } from "../../components/layout/PageHeader";
import { Button } from "../../components/ui/Button";
import { CampoData, paraIso } from "../../components/ui/CampoData";
import { Card } from "../../components/ui/Card";
import { Carregando } from "../../components/ui/Carregando";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { Input } from "../../components/ui/Input";
import { Table } from "../../components/ui/Table";
import {
  diaBr,
  encerrarTodasAsSessoes,
  listarIncidentes,
  salvarIncidente,
  type DadosIncidente,
  type Incidente
} from "./lgpd.service";

const mensagem = (erro: unknown, padrao: string) => (erro instanceof Error ? erro.message : padrao);

const vazio = (): DadosIncidente => ({
  conhecidoEm: paraIso(new Date()),
  naturezaDados: "",
  titulares: "",
  medidasSeguranca: "",
  riscos: "",
  motivoDemora: "",
  medidasMitigacao: "",
  comunicadoAnpdEm: null,
  comunicadoTitularesEm: null,
  comunicadoPor: ""
});

// Os seis itens que a comunicacao precisa ter (LGPD, art. 48, par. 1o).
const ITENS: Array<{ campo: keyof DadosIncidente; rotulo: string }> = [
  { campo: "naturezaDados", rotulo: "Natureza dos dados afetados" },
  { campo: "titulares", rotulo: "Titulares envolvidos" },
  { campo: "medidasSeguranca", rotulo: "Medidas técnicas e de segurança em uso" },
  { campo: "riscos", rotulo: "Riscos do incidente" },
  { campo: "motivoDemora", rotulo: "Motivo da demora, se houve" },
  { campo: "medidasMitigacao", rotulo: "Medidas para reverter ou reduzir o efeito" }
];

export function IncidentesPage() {
  const { user, logout } = useAuth();
  const admin = canAccess(user?.papel, "usuarios:manage");
  const [itens, setItens] = useState<Incidente[]>([]);
  const [dados, setDados] = useState<DadosIncidente>(vazio);
  const [editando, setEditando] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setItens(await listarIncidentes());
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível carregar os incidentes. Recarregue a página."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setError("");
    try {
      await salvarIncidente(dados, editando);
      setDados(vazio());
      setEditando(undefined);
      await carregar();
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível salvar o incidente."));
    } finally {
      setSalvando(false);
    }
  }

  async function encerrar() {
    setConfirmando(false);
    try {
      await encerrarTodasAsSessoes();
      // A propria sessao tambem caiu: volta para a entrada.
      await logout();
      window.location.assign("/login");
    } catch (erro) {
      setError(mensagem(erro, "Não foi possível encerrar as sessões."));
    }
  }

  function editar({ id, ...resto }: Incidente) {
    setEditando(id);
    setDados({ ...vazio(), ...resto });
  }

  return (
    <>
      <PageHeader
        title="Incidentes com dados pessoais"
        breadcrumb={[{ label: "Início", to: "/" }, { label: "Incidentes" }]}
        description="Registre o que aconteceu assim que a escola souber. O prazo de comunicação é o da norma da autoridade nacional: confira o texto em vigor."
      />
      <div className="page-grid">
        {admin ? (
          <Card title="Emergência">
            <p className="muted">
              Suspeita de acesso indevido? Encerre todas as sessões: todos, inclusive você, precisam entrar de novo. Depois troque
              as senhas expostas.
            </p>
            <Button variant="danger" icon={<LogOut size={18} />} onClick={() => setConfirmando(true)}>
              Encerrar todas as sessões
            </Button>
          </Card>
        ) : null}
        <Card title={editando ? "Atualizar incidente" : "Registrar incidente"}>
          <form className="form-grid" onSubmit={salvar}>
            <CampoData label="A escola soube em" value={dados.conhecidoEm} onChange={(v) => setDados({ ...dados, conhecidoEm: v })} />
            {ITENS.map(({ campo, rotulo }) => (
              <label className="ui-field span-2" key={campo}>
                <span>{rotulo}</span>
                <textarea
                  maxLength={2000}
                  value={dados[campo] ?? ""}
                  onChange={(e) => setDados({ ...dados, [campo]: e.target.value })}
                />
              </label>
            ))}
            <CampoData
              label="Comunicado à autoridade (ANPD) em"
              value={dados.comunicadoAnpdEm ?? ""}
              onChange={(v) => setDados({ ...dados, comunicadoAnpdEm: v || null })}
            />
            <CampoData
              label="Comunicado aos titulares em"
              value={dados.comunicadoTitularesEm ?? ""}
              onChange={(v) => setDados({ ...dados, comunicadoTitularesEm: v || null })}
            />
            <Input label="Quem comunicou" maxLength={120} value={dados.comunicadoPor} onChange={(e) => setDados({ ...dados, comunicadoPor: e.target.value })} />
            <div className="actions-row span-2">
              <Button
                type="submit"
                icon={<Save size={18} />}
                disabled={salvando || !dados.conhecidoEm || dados.naturezaDados.trim().length < 3 || dados.titulares.trim().length < 3}
              >
                {salvando ? "Salvando..." : "Salvar incidente"}
              </Button>
              {editando ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditando(undefined);
                    setDados(vazio());
                  }}
                >
                  Cancelar a edição
                </Button>
              ) : null}
            </div>
          </form>
        </Card>
        {error ? (
          <Card className="state-message state-message--danger">
            <p role="alert">{error}</p>
          </Card>
        ) : null}
        <Card title="Registrados">
          {loading ? (
            <Carregando texto="Carregando os incidentes..." />
          ) : (
            <Table
              data={itens}
              empty="Nenhum incidente registrado."
              columns={[
                { key: "quando", header: "Soube em", render: (i) => diaBr(i.conhecidoEm) },
                { key: "dados", header: "Dados afetados", render: (i) => i.naturezaDados },
                { key: "anpd", header: "ANPD", render: (i) => (i.comunicadoAnpdEm ? diaBr(i.comunicadoAnpdEm) : "Não comunicado") },
                {
                  key: "acoes",
                  header: "Ações",
                  render: (i) => (
                    <Button variant="ghost" onClick={() => editar(i)}>
                      Atualizar
                    </Button>
                  )
                }
              ]}
            />
          )}
        </Card>
      </div>
      <ConfirmDialog
        open={confirmando}
        title="Encerrar todas as sessões"
        message="Todas as pessoas conectadas, inclusive você, vão precisar entrar de novo."
        confirmLabel="Encerrar sessões"
        onConfirm={() => void encerrar()}
        onCancel={() => setConfirmando(false)}
      />
    </>
  );
}
