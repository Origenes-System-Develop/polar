import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { definirPrazoAuditoria, getEscola } from "../../services/school.service";

// LGPD: por quantos anos guardar a auditoria. Vazio = nao apagar. Nao ha numero padrao: quem
// define e a escola ou a Secretaria.
export function PrazoAuditoria() {
  const [anos, setAnos] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const valido = anos === "" || (Number.isInteger(Number(anos)) && Number(anos) >= 1 && Number(anos) <= 50);

  useEffect(() => {
    getEscola().then(
      (dados) => setAnos(dados.prazoAuditoriaAnos ? String(dados.prazoAuditoriaAnos) : ""),
      () => undefined
    );
  }, []);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const salvo = await definirPrazoAuditoria(anos === "" ? null : Number(anos));
      setAviso({ tipo: "ok", texto: salvo === null ? "A auditoria não será apagada por prazo." : `Prazo salvo: ${salvo} ano(s).` });
    } catch (erro) {
      setAviso({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível salvar o prazo." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card title="Prazo de guarda da auditoria (LGPD)">
      <p className="muted">
        Registros mais antigos que o prazo são apagados uma vez por mês pelo banco de dados. Deixe em branco para não apagar.
      </p>
      <form className="form-grid" onSubmit={salvar}>
        <Input label="Guardar a auditoria por (anos)" type="number" min={1} max={50} value={anos} onChange={(e) => setAnos(e.target.value)} />
        <div className="actions-row span-2">
          <Button type="submit" icon={<Save size={18} />} disabled={!valido || salvando}>
            {salvando ? "Salvando..." : "Salvar prazo"}
          </Button>
        </div>
        {aviso ? (
          <p className="span-2" role={aviso.tipo === "erro" ? "alert" : "status"}>
            {aviso.texto}
          </p>
        ) : null}
      </form>
    </Card>
  );
}
