// Barra da conta demonstracao (troca de perfil, guia, recomecar) e o guia por cima das telas.
import { Compass, LogOut, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../app/providers";
import { storeUser } from "../auth/auth.service";
import { limparDemo } from "./dados";
import { Guia } from "./Guia";
import { ROTEIRO } from "./roteiro";
import { CHAVE_GUIA, PERFIS_DEMO, usuarioDemo, type PerfilDemo } from "./sessao";
import "./demo.css";

interface EstadoGuia {
  indice: number;
  aberto: boolean;
}

function lerGuia(): EstadoGuia {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_GUIA) ?? "null") as EstadoGuia | null;
    if (salvo && ROTEIRO[salvo.indice]) return salvo;
  } catch {
    // Dado ilegivel: comeca do inicio.
  }
  return { indice: 0, aberto: true };
}

export function Demonstracao() {
  const { user, setAuthenticatedUser, logout } = useAuth();
  const navigate = useNavigate();
  const [guia, setGuia] = useState(lerGuia);
  const perfil = user!.papel as PerfilDemo;

  useEffect(() => {
    localStorage.setItem(CHAVE_GUIA, JSON.stringify(guia));
  }, [guia]);

  const irPara = useCallback((indice: number) => setGuia(ROTEIRO[indice] ? { indice, aberto: true } : { indice: 0, aberto: false }), []);

  function trocar(papel: PerfilDemo) {
    if (papel === perfil) return;
    setAuthenticatedUser(usuarioDemo(papel, user?.escola ?? undefined));
    navigate("/");
  }

  function recomecar() {
    limparDemo();
    storeUser(usuarioDemo("PROFESSOR"));
    // Recarrega para nenhuma tela ficar com dado da pessoa anterior.
    window.location.assign("/");
  }

  // Reabre onde parou; no fim ou no comeco, vai para o primeiro passo do perfil atual.
  function abrirGuia() {
    setGuia(({ indice }) => {
      const retomar = indice > 0 && indice < ROTEIRO.length - 1;
      return { indice: retomar ? indice : Math.max(0, ROTEIRO.findIndex((passo) => passo.perfil === perfil)), aberto: true };
    });
  }

  return (
    <>
      <div className="demo-barra" role="region" aria-label="Conta demonstração">
        <p>
          <strong>CONTA DEMONSTRAÇÃO</strong>
          <span>Dados inventados. Nada vai para o sistema da escola.</span>
        </p>
        <div className="demo-barra__perfis" role="group" aria-label="Ver como">
          {PERFIS_DEMO.map(({ papel, rotulo }) => (
            <button key={papel} type="button" data-guia={`perfil-${papel}`} aria-pressed={papel === perfil} onClick={() => trocar(papel)}>
              {rotulo}
            </button>
          ))}
        </div>
        <div className="demo-barra__acoes">
          <button type="button" onClick={abrirGuia}>
            <Compass size={16} aria-hidden="true" /> Guia
          </button>
          <button type="button" onClick={recomecar}>
            <RotateCcw size={16} aria-hidden="true" /> Recomeçar
          </button>
          <button type="button" onClick={() => void logout()}>
            <LogOut size={16} aria-hidden="true" /> Sair
          </button>
        </div>
      </div>
      {guia.aberto ? (
        <Guia
          indice={guia.indice}
          perfil={perfil}
          onIr={irPara}
          onTrocarPerfil={trocar}
          onFechar={() => setGuia((atual) => ({ ...atual, aberto: false }))}
          onRecomecar={recomecar}
        />
      ) : null}
    </>
  );
}
