import { Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { MarcaPolar } from "../../components/ui/Marca";
import { Select } from "../../components/ui/Select";
import { TIPOS_SOLICITACAO, diaBr, enviarPedidoPublico, type PedidoPublico } from "../lgpd/lgpd.service";

const VAZIO: PedidoPublico = { tipo: "ACESSO", solicitante: "", vinculo: "", contato: "", alunoInformado: "", detalhes: "", site: "" };

// Pedido do titular (LGPD, art. 18) sem login. A escola confirma quem pediu antes de responder.
export function PedidoDadosPage() {
  const [dados, setDados] = useState<PedidoPublico>(VAZIO);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState<{ protocolo: string; prazoEm: string } | null>(null);
  const mudar = (campo: keyof PedidoPublico) => (e: { target: { value: string } }) => setDados({ ...dados, [campo]: e.target.value });

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro("");
    try {
      setEnviado(await enviarPedidoPublico(dados));
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível enviar o pedido. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="pagina-publica">
      <article className="pagina-publica__texto">
        <div className="login-brand">
          <MarcaPolar size={40} />
          <div>
            <strong>Polar</strong>
          </div>
        </div>
        <h1>Pedido sobre dados pessoais</h1>
        {enviado ? (
          <p role="status">
            Pedido enviado. Anote o número <strong>{enviado.protocolo}</strong>. A resposta completa sai até {diaBr(enviado.prazoEm)}, depois
            de a escola confirmar quem pediu.
          </p>
        ) : (
          <>
            <p>
              Alunos, responsáveis e funcionários podem pedir para ver, corrigir ou apagar dados. A escola confirma quem pediu antes de
              entregar qualquer informação. Não escreva aqui documentos, senhas nem dados de saúde.
            </p>
            <form className="form-grid" onSubmit={enviar}>
              <Select
                label="O que você pede"
                value={dados.tipo}
                onChange={mudar("tipo")}
                options={Object.entries(TIPOS_SOLICITACAO).map(([value, label]) => ({ value, label }))}
              />
              <Input label="Seu nome" required maxLength={120} value={dados.solicitante} onChange={mudar("solicitante")} />
              <Input label="Sua relação com o aluno" maxLength={60} value={dados.vinculo} onChange={mudar("vinculo")} />
              <Input label="E-mail ou telefone para a resposta" required maxLength={160} value={dados.contato} onChange={mudar("contato")} />
              <Input label="Nome do aluno (se houver)" maxLength={120} value={dados.alunoInformado} onChange={mudar("alunoInformado")} />
              <label className="ui-field span-2">
                <span>Detalhes (opcional)</span>
                <textarea maxLength={600} rows={3} value={dados.detalhes} onChange={mudar("detalhes")} />
              </label>
              {/* Armadilha contra envio automatico: invisivel e fora do teclado. */}
              <div hidden>
                <label>
                  Site
                  <input type="text" tabIndex={-1} autoComplete="off" value={dados.site} onChange={mudar("site")} />
                </label>
              </div>
              {erro ? (
                <p className="span-2 text-danger" role="alert">
                  {erro}
                </p>
              ) : null}
              <div className="actions-row span-2">
                <Button
                  type="submit"
                  icon={<Send size={18} />}
                  disabled={enviando || dados.solicitante.trim().length < 3 || dados.contato.trim().length < 5}
                >
                  {enviando ? "Enviando..." : "Enviar pedido"}
                </Button>
              </div>
            </form>
          </>
        )}
        <p className="login-access__help">
          <Link to="/privacidade">Voltar para a página de privacidade</Link>
        </p>
      </article>
    </main>
  );
}
