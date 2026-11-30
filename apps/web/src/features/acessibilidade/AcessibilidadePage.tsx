import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MarcaPolar } from "../../components/ui/Marca";
import { getEscolaPublica } from "../../services/school.service";

// Declaracao de acessibilidade. Diz o que foi conferido e o que ainda nao foi.
export function AcessibilidadePage() {
  const [contato, setContato] = useState("");

  useEffect(() => {
    getEscolaPublica().then(
      (escola) => setContato(escola.privacidade?.encarregadoEmail ?? ""),
      () => undefined
    );
  }, []);

  return (
    <main className="pagina-publica">
      <article className="pagina-publica__texto">
        <div className="login-brand">
          <MarcaPolar size={40} />
          <div>
            <strong>Polar</strong>
          </div>
        </div>

        <h1>Acessibilidade</h1>
        <p>
          O nível visado é o <strong>AA das Diretrizes de Acessibilidade para Conteúdo Web (WCAG) 2.2</strong>, como pede a Lei
          Brasileira de Inclusão (Lei nº 13.146/2015, art. 63) ao falar das diretrizes adotadas internacionalmente.
        </p>

        <h2>O que é conferido</h2>
        <ul>
          <li>Auditoria automática (axe-core) nas telas principais, em computador, celular, janela baixa e tema escuro.</li>
          <li>Testes automáticos do uso das janelas e das abas pelo teclado.</li>
          <li>Contraste das combinações de cores da identidade visual.</li>
          <li>Movimento reduzido: nada anima para quem pede isso no aparelho.</li>
        </ul>

        <h2>O que ainda não foi conferido</h2>
        <ul>
          <li>Uso completo só pelo teclado, tela por tela.</li>
          <li>Leitores de tela, como o NVDA e o VoiceOver.</li>
          <li>Ampliação a 200% e 400% e aumento do espaçamento do texto.</li>
          <li>Teste com pessoas com deficiência.</li>
          <li>A acessibilidade da planilha e do PDF gerados pelos relatórios.</li>
        </ul>
        <p>Uma auditoria automática encontra só parte dos problemas.</p>

        <h2>Encontrou uma barreira?</h2>
        <p>
          Conte qual tela, o que tentou fazer e que recurso usa.{" "}
          {contato ? (
            <>
              Escreva para <a href={`mailto:${contato}`}>{contato}</a> ou procure a secretaria da escola.
            </>
          ) : (
            "Procure a secretaria ou a direção da escola."
          )}
        </p>

        <p className="login-access__help">
          <Link to="/login">Voltar para o Polar</Link>
        </p>
      </article>
    </main>
  );
}
