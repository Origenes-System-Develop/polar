import { AppError, notFound } from "../../shared/errors/app-error.js";
import type { AlunoRepository } from "../../shared/database/repositories/aluno.repository.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { OcorrenciaRepository } from "../../shared/database/repositories/ocorrencia.repository.js";
import { assinaturaCienciaValida, expiracaoCiencia } from "../../shared/ciencia.js";
import type { Ocorrencia } from "../../shared/domain.js";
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
    return this.montar(await this.validar(ocorrenciaId, assinatura));
  }

  async confirmar(ocorrenciaId: string, assinatura: string): Promise<ResumoCiencia> {
    const antes = await this.validar(ocorrenciaId, assinatura);
    const agora = agoraIso();
    const depois = (await this.ocorrencias.registrarCiencia(ocorrenciaId, agora)) ?? antes;
    if (!antes.cienciaEm) {
      await this.audit.create({
        id: novoId(),
        usuarioId: null,
        acao: "CIENCIA_RESPONSAVEL",
        entidade: "ocorrencias",
        entidadeId: ocorrenciaId,
        // Sem conta no sistema: o registro diz quem agiu.
        metadata: { ator: "responsavel" },
        criadoEm: agora
      });
    }
    return this.montar(depois);
  }

  // Link adulterado, trocado por um novo ou de ocorrencia inexistente dao a mesma resposta: nada
  // revela quais ids existem. So o link certo e vencido responde 410.
  private async validar(ocorrenciaId: string, assinatura: string): Promise<Ocorrencia> {
    const ocorrencia = await this.ocorrencias.findById(ocorrenciaId);
    const link = ocorrencia && (await this.ocorrencias.lerLinkCiencia(ocorrenciaId));
    if (!ocorrencia || !link || !assinaturaCienciaValida(ocorrenciaId, assinatura, this.segredo, ocorrencia.criadoEm, link)) {
      throw notFound("Link de ciencia invalido ou expirado.");
    }
    if (expiracaoCiencia(ocorrencia.criadoEm, link).getTime() < Date.now()) {
      throw new AppError("Este link de ciencia venceu. Peca um novo a escola.", 410, "LINK_VENCIDO");
    }
    return ocorrencia;
  }

  private async montar(ocorrencia: Ocorrencia): Promise<ResumoCiencia> {
    const aluno = await this.alunos.findById(ocorrencia.alunoId);
    const escola = await this.escola.publico();
    return {
      escola: escola.nome,
      aluno: aluno?.nome ?? "Aluno",
      data: ocorrencia.criadoEm,
      categoria: escola.mostrarCategoriaNoAviso ? ocorrencia.categoria : null,
      encarregadoEmail: escola.privacidade.encarregadoEmail,
      cienciaEm: ocorrencia.cienciaEm ?? null
    };
  }
}
