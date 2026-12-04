// Guia da demonstracao: escurece a tela, deixa livre so o ponto da vez e explica num balao.
// Os quatro paineis escuros bloqueiam o resto; o buraco no meio continua clicavel.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { ROTEIRO } from "./roteiro";
import { PERFIS_DEMO, type PerfilDemo } from "./sessao";
import "./demo.css";

interface Caixa {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

const FOLGA = 8;
const VAO = 14;

function visivel(elemento: Element): DOMRect | null {
  const caixa = elemento.getBoundingClientRect();
  return caixa.width > 0 && caixa.height > 0 ? caixa : null;
}

// A janela aberta tem prioridade sobre o alvo; listas suspensas entram no mesmo destaque. Em janela
// estreita o menu fica recolhido: antes de um item dele, o destaque vai para o botao que abre o menu.
function medir(seletor: string | undefined): { elemento: Element | null; caixa: Caixa | null; abrirMenu: boolean } {
  const janela = document.querySelector(".ui-modal");
  let elemento = janela ?? (seletor ? document.querySelector(seletor) : null);
  const botaoMenu = document.querySelector(".topbar__menu");
  const abrirMenu = Boolean(
    !janela && elemento?.closest(".sidebar") && botaoMenu && visivel(botaoMenu) && !document.querySelector(".app-shell.is-open")
  );
  if (abrirMenu) elemento = botaoMenu;
  const base = elemento && visivel(elemento);
  if (!elemento || !base) return { elemento: null, caixa: null, abrirMenu: false };
  const partes = [base, ...Array.from(document.querySelectorAll(".ui-select__lista")).map(visivel).filter((r): r is DOMRect => r !== null)];
  return {
    elemento,
    abrirMenu,
    caixa: {
      top: Math.max(0, Math.min(...partes.map((r) => r.top)) - FOLGA),
      left: Math.max(0, Math.min(...partes.map((r) => r.left)) - FOLGA),
      right: Math.min(window.innerWidth, Math.max(...partes.map((r) => r.right)) + FOLGA),
      bottom: Math.min(window.innerHeight, Math.max(...partes.map((r) => r.bottom)) + FOLGA)
    }
  };
}

// Embaixo, em cima, a direita ou a esquerda do destaque, onde couber; senao, no canto.
function posicionar(caixa: Caixa, largura: number, altura: number): { top: number; left: number } {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dentroX = (x: number) => Math.min(Math.max(x, VAO), w - largura - VAO);
  const dentroY = (y: number) => Math.min(Math.max(y, VAO), h - altura - VAO);
  if (h - caixa.bottom >= altura + VAO * 2) return { top: caixa.bottom + VAO, left: dentroX(caixa.left) };
  if (caixa.top >= altura + VAO * 2) return { top: caixa.top - altura - VAO, left: dentroX(caixa.left) };
  if (w - caixa.right >= largura + VAO * 2) return { top: dentroY(caixa.top), left: caixa.right + VAO };
  if (caixa.left >= largura + VAO * 2) return { top: dentroY(caixa.top), left: caixa.left - largura - VAO };
  return { top: h - altura - VAO, left: w - largura - VAO };
}

interface GuiaProps {
  indice: number;
  perfil: PerfilDemo;
  onIr: (indice: number) => void;
  onTrocarPerfil: (perfil: PerfilDemo) => void;
  onFechar: () => void;
  onRecomecar: () => void;
}

export function Guia({ indice, perfil, onIr, onTrocarPerfil, onFechar, onRecomecar }: GuiaProps) {
  const passo = ROTEIRO[indice]!;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const balao = useRef<HTMLDivElement>(null);
  const rolado = useRef<{ indice: number; elemento: Element | null }>({ indice: -1, elemento: null });
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const [pronto, setPronto] = useState(false);
  const [noMenu, setNoMenu] = useState(false);
  const [lugar, setLugar] = useState<{ top: number; left: number } | null>(null);

  const ultimo = indice === ROTEIRO.length - 1;
  const outroPerfil = !passo.trocarPara && passo.perfil !== perfil;
  const centro = !passo.alvo && !outroPerfil;
  const rotuloDe = (papel: PerfilDemo) => PERFIS_DEMO.find((item) => item.papel === papel)!.rotulo;

  // A tela muda sem avisar (carregamento, rolagem, janela): confere o passo algumas vezes por segundo.
  useEffect(() => {
    let vivo = true;
    function conferir() {
      if (!vivo) return;
      if (passo.trocarPara ? perfil === passo.trocarPara : !outroPerfil && passo.feito?.()) {
        vivo = false;
        onIr(indice + 1);
        return;
      }
      const medida = medir(outroPerfil ? undefined : passo.alvo?.());
      if (medida.elemento && (rolado.current.indice !== indice || rolado.current.elemento !== medida.elemento)) {
        rolado.current = { indice, elemento: medida.elemento };
        // Centralizado quando sobra espaco para o balao; senao sobe o destaque para ele caber embaixo.
        const sobra = (window.innerHeight - medida.elemento.getBoundingClientRect().height) / 2;
        medida.elemento.scrollIntoView?.({ block: sobra < (balao.current?.offsetHeight ?? 0) + VAO * 2 ? "start" : "center" });
        return;
      }
      // Passo so de leitura com destaque alto: encurta a parte iluminada para o balao caber embaixo.
      let nova = medida.caixa;
      const altura = balao.current?.offsetHeight ?? 0;
      if (nova && !passo.feito && !passo.pronto && !passo.trocarPara && !document.querySelector(".ui-modal")) {
        const limite = window.innerHeight - altura - VAO * 2;
        const cabeAoLado = window.innerWidth - nova.right >= (balao.current?.offsetWidth ?? 0) + VAO * 2;
        if (!cabeAoLado && nova.bottom > limite && limite - nova.top >= 140) nova = { ...nova, bottom: limite };
      }
      setCaixa((atual) => (JSON.stringify(atual) === JSON.stringify(nova) ? atual : nova));
      setPronto(passo.pronto?.() ?? true);
      setNoMenu(medida.abrirMenu);
    }
    conferir();
    const relogio = window.setInterval(conferir, 150);
    window.addEventListener("scroll", conferir, true);
    window.addEventListener("resize", conferir);
    return () => {
      vivo = false;
      window.clearInterval(relogio);
      window.removeEventListener("scroll", conferir, true);
      window.removeEventListener("resize", conferir);
    };
  }, [indice, perfil, pathname, passo, outroPerfil, onIr]);

  useLayoutEffect(() => {
    const elemento = balao.current;
    if (!elemento) return;
    const novo = caixa ? posicionar(caixa, elemento.offsetWidth, elemento.offsetHeight) : null;
    setLugar((atual) => (JSON.stringify(atual) === JSON.stringify(novo) ? atual : novo));
  }, [caixa, indice, pronto]);

  const destino = passo.rota?.();
  const deAcao = Boolean(passo.feito || passo.trocarPara) && !outroPerfil;
  const perdido = !centro && !outroPerfil && !caixa && destino !== undefined;
  const classe = centro ? "guia-balao guia-balao--centro" : caixa && lugar ? "guia-balao" : "guia-balao guia-balao--canto";

  return (
    <>
      {centro ? <div className="guia-sombra guia-sombra--toda" /> : null}
      {caixa && !centro ? (
        <>
          <div className="guia-sombra" style={{ top: 0, left: 0, right: 0, height: caixa.top }} />
          <div className="guia-sombra" style={{ top: caixa.bottom, left: 0, right: 0, bottom: 0 }} />
          <div className="guia-sombra" style={{ top: caixa.top, left: 0, width: caixa.left, height: caixa.bottom - caixa.top }} />
          <div className="guia-sombra" style={{ top: caixa.top, left: caixa.right, right: 0, height: caixa.bottom - caixa.top }} />
          <div className="guia-anel" style={{ top: caixa.top, left: caixa.left, width: caixa.right - caixa.left, height: caixa.bottom - caixa.top }} />
        </>
      ) : null}
      <div ref={balao} className={classe} style={classe === "guia-balao" ? lugar! : undefined} role="dialog" aria-label="Guia da demonstração">
        <p className="guia-balao__contagem">
          Passo {indice + 1} de {ROTEIRO.length} · {rotuloDe(passo.perfil)}
        </p>
        <h2 aria-live="polite">{passo.titulo}</h2>
        <p>{outroPerfil ? `Este passo é de outro perfil. Volte para ${rotuloDe(passo.perfil)} para continuar.` : passo.texto}</p>
        {noMenu ? <p className="guia-balao__dica">Primeiro abra o menu, no botão destacado.</p> : null}
        {deAcao && !noMenu ? <p className="guia-balao__dica">Faça na área destacada. O guia avança sozinho.</p> : null}
        <div className="guia-balao__acoes">
          {outroPerfil ? <Button onClick={() => onTrocarPerfil(passo.perfil)}>Ir para {rotuloDe(passo.perfil)}</Button> : null}
          {perdido && destino !== pathname ? <Button onClick={() => navigate(destino!)}>Me leve até lá</Button> : null}
          {passo.exemplo && !outroPerfil && caixa ? (
            <Button variant="secondary" onClick={passo.exemplo}>
              Preencher um exemplo
            </Button>
          ) : null}
          {ultimo ? (
            <>
              <Button onClick={onRecomecar}>Recomeçar</Button>
              <Button variant="secondary" onClick={onFechar}>
                Explorar
              </Button>
            </>
          ) : null}
          {!ultimo && !deAcao && !outroPerfil ? (
            <Button disabled={!pronto} onClick={() => onIr(indice + 1)}>
              {indice === 0 ? "Começar" : "Próximo"}
            </Button>
          ) : null}
        </div>
        {!ultimo ? (
          <div className="guia-balao__rodape">
            {indice > 0 ? (
              <button type="button" onClick={() => onIr(indice + 1)}>
                Pular passo
              </button>
            ) : null}
            <button type="button" onClick={onFechar}>
              Fechar guia
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
