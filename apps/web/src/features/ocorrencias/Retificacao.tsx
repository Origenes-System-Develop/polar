import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { retificarOcorrencia } from "../../services/school.service";

// O relato original nao muda: a correcao entra no historico, com autor e data.
export function Retificacao({ ocorrenciaId, onSalva }: { ocorrenciaId: string; onSalva: () => void }) {
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      await retificarOcorrencia(ocorrenciaId, texto.trim());
      setTexto("");
      onSalva();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível anotar a retificação. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card title="Retificar o registro">
      <form className="page-grid" onSubmit={salvar}>
        <label className="ui-field">
          <span>O que precisa ser corrigido</span>
          <textarea rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} aria-describedby="retificacao-dica" />
          <small className="ui-field__dica" id="retificacao-dica">
            O texto original continua guardado. Registre só o necessário, sem diagnóstico, laudo, religião, origem ou orientação sexual.
          </small>
        </label>
        {erro ? <p role="alert">{erro}</p> : null}
        <div className="actions-row">
          <Button type="submit" variant="secondary" disabled={salvando || texto.trim().length < 10}>
            {salvando ? "Anotando..." : "Anotar retificação"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
