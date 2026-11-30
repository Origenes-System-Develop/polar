import { Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import type { Categoria } from "../../services/domain";
import { criarCategoria, definirCategoriaAtiva, definirCategoriaExigePapel, listTodasCategorias } from "../../services/school.service";

// A lista que aparece no registro de ocorrencia. Desativar tira da lista sem mexer no que ja foi
// registrado.
export function Categorias() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [nome, setNome] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    listTodasCategorias().then(setCategorias, () => setErro("Não foi possível carregar as categorias. Recarregue a página."));
  }, []);

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar a categoria.");
    } finally {
      setOcupado(false);
    }
  }

  function adicionar(evento: FormEvent) {
    evento.preventDefault();
    void executar(async () => {
      const criada = await criarCategoria(nome.trim());
      setCategorias((atuais) => [...atuais, criada]);
      setNome("");
    });
  }

  function alternar(categoria: Categoria) {
    void executar(async () => {
      const salva = await definirCategoriaAtiva(categoria.id, !categoria.ativa);
      setCategorias((atuais) => atuais.map((item) => (item.id === salva.id ? salva : item)));
    });
  }

  function exigirPapel(categoria: Categoria, exige: boolean) {
    void executar(async () => {
      const salva = await definirCategoriaExigePapel(categoria.id, exige);
      setCategorias((atuais) => atuais.map((item) => (item.id === salva.id ? salva : item)));
    });
  }

  return (
    <Card title="Categorias de ocorrência">
      <p className="muted">
        Desativar uma categoria tira ela do registro; as ocorrências antigas continuam com o nome. Marque “Pedir o papel do aluno”
        onde quem registra precisa dizer se o aluno foi autor, vítima ou envolvido.
      </p>
      <form className="form-grid" onSubmit={adicionar}>
        <Input label="Nova categoria" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
        <div className="actions-row span-2">
          <Button type="submit" icon={<Plus size={18} />} disabled={ocupado || nome.trim().length < 3}>
            Adicionar categoria
          </Button>
        </div>
      </form>
      {erro ? <p role="alert">{erro}</p> : null}
      <ul className="categorias-lista" aria-label="Categorias da escola">
        {categorias.map((categoria) => (
          <li key={categoria.id}>
            <span className={categoria.ativa ? "" : "muted"}>
              {categoria.nome}
              {categoria.ativa ? "" : " (desativada)"}
            </span>
            <label className="categorias-lista__papel">
              <input
                type="checkbox"
                checked={categoria.exigePapelAluno}
                disabled={ocupado}
                onChange={(e) => exigirPapel(categoria, e.target.checked)}
                aria-label={`Pedir o papel do aluno em ${categoria.nome}`}
              />
              Pedir o papel do aluno
            </label>
            <Button
              variant="ghost"
              disabled={ocupado}
              onClick={() => alternar(categoria)}
              aria-label={`${categoria.ativa ? "Desativar" : "Ativar"} ${categoria.nome}`}
            >
              {categoria.ativa ? "Desativar" : "Ativar"}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
