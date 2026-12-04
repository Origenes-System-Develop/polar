import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { resumoParaConviva } from "../../services/school.service";

// A Conviva e o registro oficial da rede: o Polar so prepara o texto para colar, nada e enviado.
export function ResumoConviva({ ocorrenciaId }: { ocorrenciaId: string }) {
  const [comRelato, setComRelato] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [texto, setTexto] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState("");

  async function copiar() {
    setErro("");
    setCopiado(false);
    try {
      const resumo = await resumoParaConviva(ocorrenciaId, comRelato);
      setTexto(resumo);
      await navigator.clipboard?.writeText(resumo);
      setCopiado(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível copiar. Selecione o texto e copie à mão.");
    }
  }

  return (
    <Card title="Registro na Conviva" data-guia="conviva">
      <p className="muted">Resumo sem nomes, para colar no registro oficial. A cópia fica na auditoria.</p>
      <label className="categorias-lista__papel">
        <input type="checkbox" checked={comRelato} onChange={(e) => setComRelato(e.target.checked)} />
        Incluir o relato escrito
      </label>
      <div className="actions-row">
        <Button variant="secondary" icon={<Copy size={18} />} onClick={() => (comRelato ? setConfirmando(true) : void copiar())}>
          Copiar resumo para a Conviva
        </Button>
      </div>
      {copiado ? <p role="status">Resumo copiado.</p> : null}
      {erro ? <p role="alert">{erro}</p> : null}
      {texto ? (
        <label className="ui-field">
          <span>Texto do resumo</span>
          <textarea readOnly rows={6} value={texto} />
        </label>
      ) : null}
      <ConfirmDialog
        open={confirmando}
        title="Copiar com o relato"
        message="O relato pode citar nomes e dados sensíveis, e vai sair do Polar. Confira o texto antes de colar."
        confirmLabel="Copiar com o relato"
        onConfirm={() => {
          setConfirmando(false);
          void copiar();
        }}
        onCancel={() => setConfirmando(false)}
      />
    </Card>
  );
}
