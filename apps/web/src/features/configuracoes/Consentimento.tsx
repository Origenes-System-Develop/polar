import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { definirConsentimento, getEscola } from "../../services/school.service";

// Registro do consentimento do responsavel: so faz sentido se a base legal definida pela escola ou
// pela Secretaria for o consentimento. Desligado, nada muda no cadastro.
export function Consentimento() {
  const [exigido, setExigido] = useState(false);
  const [termo, setTermo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [retorno, setRetorno] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    getEscola().then(
      (escola) => {
        setExigido(escola.consentimento?.exigido ?? false);
        setTermo(escola.consentimento?.termo ?? "");
      },
      () => undefined
    );
  }, []);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setRetorno(null);
    try {
      await definirConsentimento({ exigido, termo: termo.trim() });
      setRetorno({ tipo: "ok", texto: "Consentimento salvo." });
    } catch (erro) {
      setRetorno({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível salvar o consentimento." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card title="Consentimento do responsável (LGPD)">
      <p className="muted">Ligue só se a base legal definida para o tratamento for o consentimento.</p>
      <form className="form-grid" onSubmit={salvar}>
        <label className="categorias-lista__papel span-2">
          <input type="checkbox" checked={exigido} onChange={(e) => setExigido(e.target.checked)} />
          Registrar o consentimento no cadastro dos alunos
        </label>
        <label className="ui-field span-2">
          <span>Texto do termo</span>
          <textarea rows={4} maxLength={1000} value={termo} onChange={(e) => setTermo(e.target.value)} />
        </label>
        <div className="actions-row span-2">
          <Button type="submit" icon={<Save size={18} />} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar consentimento"}
          </Button>
        </div>
        {retorno ? (
          <p className="span-2" role={retorno.tipo === "erro" ? "alert" : "status"}>
            {retorno.texto}
          </p>
        ) : null}
      </form>
    </Card>
  );
}
