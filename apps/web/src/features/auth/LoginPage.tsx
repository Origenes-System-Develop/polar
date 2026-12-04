import { LogIn } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../app/providers";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { MarcaPolar } from "../../components/ui/Marca";
import { ApiError } from "../../services/api";
import type { DadosPublicosEscola } from "../../services/domain";
import { getEscolaPublica } from "../../services/school.service";
import { DEMO_EMAIL, DEMO_SENHA, ehDemo } from "../demo/sessao";
import { loginRequest } from "./auth.service";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthenticatedUser } = useAuth();
  const [email, setEmail] = useState("");
  const [escola, setEscola] = useState<DadosPublicosEscola | null>(null);
  const porEmail = escola?.recuperacaoPorEmail === true;
  const encarregado = escola?.privacidade?.encarregadoEmail;

  useEffect(() => {
    // Sem resposta, fica o texto que manda procurar a direcao.
    getEscolaPublica().then(setEscola, () => undefined);
  }, []);
  const [senha, setSenha] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void entrar(email, senha);
  }

  async function entrar(comEmail: string, comSenha: string) {
    setError("");
    setLoading(true);
    try {
      const result = await loginRequest(comEmail, comSenha);
      setAuthenticatedUser(result.user);
      // A demonstracao sempre comeca no inicio, venha de onde vier.
      const nextPath =
        !ehDemo(result.user) && typeof location.state === "object" && location.state && "from" in location.state
          ? String(location.state.from)
          : "/";
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível entrar. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      {/* Em janela baixa o painel rola por dentro (o formulario ao lado fica sempre visivel);
          tabIndex deixa o teclado chegar ate ele e rola-lo (WCAG 2.1.1). */}
      <section className="login-about" role="region" aria-labelledby="login-about-title" tabIndex={0}>
        <h1 id="login-about-title">
          O livro de ocorrências da escola, <strong>sem folha perdida</strong>.
        </h1>

        <p>
          Quem presencia registra. A coordenação analisa e resolve. A direção encerra. Cada passo fica no histórico, com
          nome, data e hora, e o histórico não é editado pelo sistema.
        </p>

        <h2>Para quem registra</h2>
        <p>
          Aluno, categoria, prioridade e o que aconteceu, numa tela só. Depois você acompanha em que etapa está cada
          ocorrência que abriu.
        </p>

        <h2>Para a coordenação e a direção</h2>
        <p>
          Você vê o que espera por você, há quantos dias cada caso está aberto e quais alunos voltam a aparecer. O
          histórico do aluno mostra tudo o que já aconteceu com ele.
        </p>

        <h2>Privacidade</h2>
        <p>
          São dados de estudantes, muitos menores de idade. Cada pessoa só vê o que o papel dela permite, e toda ação
          fica registrada.
        </p>
      </section>

      <section className="login-access">
        <div className="login-access__inner">
          <div className="login-brand">
            <MarcaPolar size={52} />
            <div>
              <strong>Polar</strong>
            </div>
          </div>

          <div className="login-access__intro">
            <h2>Entrar no Polar</h2>
            <p>Use o e-mail cadastrado pela escola.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <Input
              label="E-mail"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
            />
            <Input
              label="Senha"
              type="password"
              value={senha}
              onChange={(event) => setSenha(event.target.value)}
              autoComplete="current-password"
            />
            {error ? (
              <p className="text-danger" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={loading} icon={<LogIn size={18} />}>
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>

          <div className="login-demo">
            <strong>Quer só experimentar?</strong>
            <p>
              Conta de demonstração, com dados inventados e um guia passo a passo. E-mail {DEMO_EMAIL}, senha {DEMO_SENHA}.
            </p>
            <Button variant="secondary" disabled={loading} onClick={() => void entrar(DEMO_EMAIL, DEMO_SENHA)}>
              Entrar na conta demonstração
            </Button>
          </div>

          <p className="login-access__help">
            {porEmail ? (
              <>
                <Link to="/esqueci-senha">Esqueci minha senha</Link>. A direção da escola também pode gerar uma senha nova.
              </>
            ) : (
              "Esqueceu a senha? A direção da sua escola gera uma senha nova para você."
            )}
          </p>
          <p className="login-access__help">
            <Link to="/privacidade">Privacidade e proteção de dados</Link> · <Link to="/acessibilidade">Acessibilidade</Link> ·{" "}
            <Link to="/sobre">Conheça o Polar</Link>
          </p>
          {encarregado ? (
            <p className="login-access__help">
              Dúvidas sobre os seus dados: <a href={`mailto:${encarregado}`}>{encarregado}</a>
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
