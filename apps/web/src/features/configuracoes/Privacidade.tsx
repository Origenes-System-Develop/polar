import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import type { DadosPrivacidade } from "../../services/domain";
import { definirPrivacidade, getEscola } from "../../services/school.service";

const VAZIO: DadosPrivacidade = {
  controlador: "",
  controladorContato: "",
  encarregadoNome: "",
  encarregadoEmail: "",
  baseLegal: "",
  canalAtendimento: ""
};

// Cada campo, com o limite que a API aceita.
const CAMPOS: Array<{ campo: keyof DadosPrivacidade; rotulo: string; max: number; tipo?: string }> = [
  { campo: "controlador", rotulo: "Controlador dos dados", max: 200 },
  { campo: "controladorContato", rotulo: "Contato do controlador", max: 200 },
  { campo: "encarregadoNome", rotulo: "Encarregado (nome)", max: 120 },
  { campo: "encarregadoEmail", rotulo: "E-mail do encarregado", max: 160, tipo: "email" },
  { campo: "baseLegal", rotulo: "Base legal do tratamento", max: 500 },
  { campo: "canalAtendimento", rotulo: "Onde pedir acesso ou correção dos dados", max: 300 }
];

// LGPD: dados que a pagina de privacidade mostra. Quem define o texto e a escola ou a Secretaria.
export function Privacidade() {
  const [dados, setDados] = useState<DadosPrivacidade>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [retorno, setRetorno] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    getEscola().then(
      (escola) => escola.privacidade && setDados(escola.privacidade),
      () => undefined
    );
  }, []);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setRetorno(null);
    try {
      setDados(await definirPrivacidade(dados));
      setRetorno({ tipo: "ok", texto: "Dados de privacidade salvos." });
    } catch (erro) {
      setRetorno({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível salvar os dados de privacidade." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card title="Privacidade (LGPD)">
      <p className="muted">
        Estes dados aparecem na <Link to="/privacidade">página de privacidade</Link>. Preencha com o que a escola ou a Secretaria
        da Educação definir; o que ficar em branco não é afirmado.
      </p>
      <form className="form-grid" onSubmit={salvar}>
        {CAMPOS.map(({ campo, rotulo, max, tipo }) => (
          <Input
            key={campo}
            label={rotulo}
            type={tipo ?? "text"}
            maxLength={max}
            value={dados[campo]}
            onChange={(e) => setDados({ ...dados, [campo]: e.target.value })}
          />
        ))}
        <div className="actions-row span-2">
          <Button type="submit" icon={<Save size={18} />} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar privacidade"}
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
