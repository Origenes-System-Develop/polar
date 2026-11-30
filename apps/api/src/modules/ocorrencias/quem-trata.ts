import { PAPEIS_COORDENACAO, PAPEIS_DIRECAO, type PapelUsuario, type Usuario } from "../../shared/domain.js";

// Quem registrou nao trata a propria ocorrencia quando ha outra conta ativa (titular ou vice) que
// possa fazer isso. Sendo a unica, trata, e o historico marca.
export function outraContaPodeTratar(usuarios: Usuario[], actor: { id: string; papel: PapelUsuario }): boolean {
  const grupo = [PAPEIS_COORDENACAO, PAPEIS_DIRECAO].find((papeis) => papeis.includes(actor.papel));
  return !!grupo && usuarios.some((u) => u.id !== actor.id && u.ativo && grupo.includes(u.papel));
}
