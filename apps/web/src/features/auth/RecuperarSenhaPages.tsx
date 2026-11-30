import { KeyRound, Mail } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { MarcaPolar } from "../../components/ui/Marca";
import { criarNovaSenha, pedirNovaSenha } from "../../services/school.service";

function Moldura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="pagina-publica">
      <section className="login-access">
        <div className="login-access__inner">
          <div className="login-brand">
            <MarcaPolar size={44} />
            <div>
              <strong>Polar</strong>
            </div>
          </div>
          <div className="login-access__intro">
            <h1>{titulo}</h1>
          </div>
          {children}
          <p className="login-access__help">
            <Link to="/login">Voltar para a entrada</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

export function EsqueciSenhaPage() {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState("");

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro("");
    try {
      await pedirNovaSenha(email);
      setEnviado(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível pedir a nova senha. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Moldura titulo="Esqueci minha senha">
      {enviado ? (
        // A mesma resposta exista ou nao a conta.
        <p role="status">
          Se este e-mail tiver uma conta ativa, enviamos um endereço para criar a senha nova. Ele vale por 30 minutos. Se não
          chegar, procure a direção da escola.
        </p>
      ) : (
        <form className="login-form" onSubmit={enviar}>
          <Input label="E-mail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          {erro ? (
            <p className="text-danger" role="alert">
              {erro}
            </p>
          ) : null}
          <Button type="submit" icon={<Mail size={18} />} disabled={enviando}>
            {enviando ? "Enviando..." : "Receber o endereço"}
          </Button>
        </form>
      )}
    </Moldura>
  );
}

export function RedefinirSenhaPage() {
  // O token vem depois do "#" no endereco, que nao vai para o servidor.
  const token = useLocation().hash.slice(1);
  const [senha, setSenha] = useState("");
  const [repetida, setRepetida] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (senha.length < 8) return setErro("A nova senha precisa ter pelo menos 8 caracteres.");
    if (senha !== repetida) return setErro("As senhas não são iguais.");
    setEnviando(true);
    setErro("");
    try {
      await criarNovaSenha(token, senha);
      setPronto(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar a senha. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Moldura titulo="Criar uma senha nova">
      {!token ? (
        <p role="alert">
          Este endereço está incompleto. <Link to="/esqueci-senha">Peça um novo</Link>.
        </p>
      ) : pronto ? (
        <p role="status">Senha criada. Entre com ela na tela de entrada.</p>
      ) : (
        <form className="login-form" onSubmit={salvar} noValidate>
          <Input label="Nova senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" />
          <Input
            label="Repita a nova senha"
            type="password"
            value={repetida}
            onChange={(e) => setRepetida(e.target.value)}
            autoComplete="new-password"
          />
          {erro ? (
            <p className="text-danger" role="alert">
              {erro}
            </p>
          ) : null}
          <Button type="submit" icon={<KeyRound size={18} />} disabled={enviando}>
            {enviando ? "Salvando..." : "Salvar senha"}
          </Button>
        </form>
      )}
    </Moldura>
  );
}
