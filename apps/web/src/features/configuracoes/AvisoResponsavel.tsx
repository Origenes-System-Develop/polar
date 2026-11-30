import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Escolha } from "../../components/ui/Escolha";
import { Select } from "../../components/ui/Select";
import { PRIORIDADES_OCORRENCIA, type AvisoResponsavel as Aviso } from "../../services/domain";
import { definirAvisoResponsavel, getEscola } from "../../services/school.service";

// O que vai ao responsavel por e-mail e no link de ciencia.
export function AvisoResponsavel() {
  const [aviso, setAviso] = useState<Aviso>({ prioridadeMinima: "MEDIA", mostrarCategoria: false });
  const [salvando, setSalvando] = useState(false);
  const [retorno, setRetorno] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    getEscola().then(
      (dados) => dados.avisoResponsavel && setAviso(dados.avisoResponsavel),
      () => undefined
    );
  }, []);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setRetorno(null);
    try {
      setAviso(await definirAvisoResponsavel(aviso));
      setRetorno({ tipo: "ok", texto: "Aviso ao responsável salvo." });
    } catch (erro) {
      setRetorno({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível salvar o aviso." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card title="Aviso ao responsável">
      <p className="muted">A descrição escrita por quem registrou nunca vai ao responsável.</p>
      <form className="form-grid" onSubmit={salvar}>
        <Select
          label="Enviar e-mail a partir da prioridade"
          value={aviso.prioridadeMinima}
          onChange={(e) => setAviso({ ...aviso, prioridadeMinima: e.target.value as Aviso["prioridadeMinima"] })}
          options={PRIORIDADES_OCORRENCIA.map(({ value, label }) => ({ value, label }))}
        />
        <div className="span-2">
          <Escolha
            legend="Mostrar a categoria ao responsável?"
            name="categoria-no-aviso"
            value={aviso.mostrarCategoria ? "sim" : "nao"}
            onChange={(valor) => setAviso({ ...aviso, mostrarCategoria: valor === "sim" })}
            options={[
              { label: "Mostrar", value: "sim" },
              { label: "Não mostrar", value: "nao" }
            ]}
          />
        </div>
        <div className="actions-row span-2">
          <Button type="submit" icon={<Save size={18} />} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar aviso"}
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
