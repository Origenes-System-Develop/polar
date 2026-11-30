import { AppError, notFound } from "../../shared/errors/app-error.js";
import type { AlunoRepository } from "../../shared/database/repositories/aluno.repository.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { OcorrenciaRepository } from "../../shared/database/repositories/ocorrencia.repository.js";
import { LINK_DO_REGISTRO, assinaturaCienciaValida, expiracaoCiencia } from "../../shared/ciencia.js";
import type { EnvolvidoOcorrencia, Ocorrencia } from "../../shared/domain.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import type { EscolaService } from "../escola/escola.service.js";

/**
 * O que o responsavel ve ao abrir o link, sem login. So o minimo para ele reconhecer o aviso:
 * a descricao e o resto ficam com a escola (o link pode ser reencaminhado sem querer).
 */
export interface ResumoCiencia {
  escola: string | null;
  aluno: string;
  data: string;
  // null quando a escola nao mostra a categoria ao responsavel (padrao).
  categoria: string | null;
  encarregadoEmail: string;
  cienciaEm: string | null;
}

export class CienciaService {
  constructor(
    private readonly ocorrencias: OcorrenciaRepository,
    private readonly alunos: AlunoRepository,
    private readonly audit: AuditRepository,
    private readonly escola: EscolaService,
    private readonly segredo: string
  ) {}

  async resumo(ocorrenciaId: string, assinatura: string): Promise<ResumoCiencia> {
    const { ocorrencia, envolvido } = await this.validar(ocorrenciaId, assinatura);
    return this.montar(ocorrencia, envolvido);
  }

  async confirmar(ocorrenciaId: string, assinatura: string): Promise<ResumoCiencia> {
    const { ocorrencia: antes, envolvido } = await this.validar(ocorrenciaId, assinatura);
    const agora = agoraIso();
    const depois = (await this.ocorrencias.registrarCiencia(ocorrenciaId, envolvido.alunoId, agora)) ?? antes;
    if (!envolvido.cienciaEm) {
      await this.audit.create({
        id: novoId(),
        usuarioId: null,
        acao: "CIENCIA_RESPONSAVEL",
        entidade: "ocorrencias",
        entidadeId: ocorrenciaId,
        // Sem conta no sistema: o registro diz quem agiu.
        metadata: { ator: "responsavel", alunoId: envolvido.alunoId },
        criadoEm: agora
      });
    }
    return this.montar(depois, depois.envolvidos.find((e) => e.alunoId === envolvido.alunoId) ?? envolvido);
  }

  // Link adulterado, trocado por um novo ou de ocorrencia inexistente dao a mesma resposta: nada
  // revela quais ids existem. So o link certo e vencido responde 410. A assinatura diz de qual
  // aluno da ocorrencia e o link.
  private async validar(ocorrenciaId: string, assinatura: string): Promise<{ ocorrencia: Ocorrencia; envolvido: EnvolvidoOcorrencia }> {
    const ocorrencia = await this.ocorrencias.findById(ocorrenciaId);
    if (ocorrencia) {
      const links = await this.ocorrencias.lerLinksCiencia(ocorrenciaId);
      for (const envolvido of ocorrencia.envolvidos) {
        const link = links.get(envolvido.alunoId) ?? LINK_DO_REGISTRO;
        if (!assinaturaCienciaValida(ocorrenciaId, envolvido.alunoId, assinatura, this.segredo, ocorrencia.criadoEm, link)) continue;
        if (expiracaoCiencia(ocorrencia.criadoEm, link).getTime() < Date.now()) {
          throw new AppError("Este link de ciencia venceu. Peca um novo a escola.", 410, "LINK_VENCIDO");
        }
        return { ocorrencia, envolvido };
      }
    }
    throw notFound("Link de ciencia invalido ou expirado.");
  }

  // So o aluno do responsavel: os outros envolvidos nao aparecem.
  private async montar(ocorrencia: Ocorrencia, envolvido: EnvolvidoOcorrencia): Promise<ResumoCiencia> {
    const aluno = await this.alunos.findById(envolvido.alunoId);
    const escola = await this.escola.publico();
    return {
      escola: escola.nome,
      aluno: aluno?.nome ?? "Aluno",
      data: ocorrencia.criadoEm,
      categoria: escola.mostrarCategoriaNoAviso ? ocorrencia.categoria : null,
      encarregadoEmail: escola.privacidade.encarregadoEmail,
      cienciaEm: envolvido.cienciaEm ?? null
    };
  }
}
