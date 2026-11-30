import type { AppConfig } from "../../shared/config.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { ConfiguracaoRepository } from "../../shared/database/repositories/configuracao.repository.js";
import { CURSOS_TECNICOS, NOME_ESCOLA, AVISO_RESPONSAVEL, PRAZO_AUDITORIA, PRAZO_GUARDA, PRIVACIDADE, lerAvisoResponsavel, lerCursosTecnicos, lerPrivacidade, lerPrazoAuditoria, lerPrazoGuarda, nomeDaEscola, type AvisoResponsavel, type CursosTecnicos, type DadosPrivacidade, CONSENTIMENTO, lerConsentimento, type Consentimento } from "../../shared/escola.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";

export class EscolaService {
  constructor(
    private readonly configuracoes: ConfiguracaoRepository,
    private readonly audit: AuditRepository,
    private readonly config: AppConfig
  ) {}

  async dados(): Promise<{
    nome: string | null;
    cursosTecnicos: CursosTecnicos;
    prazoAuditoriaAnos: number | null;
    prazoGuardaAnos: number | null;
    avisoResponsavel: AvisoResponsavel;
    privacidade: DadosPrivacidade;
    consentimento: Consentimento;
  }> {
    return {
      consentimento: await lerConsentimento(this.configuracoes),
      nome: await nomeDaEscola(this.configuracoes, this.config.schoolName),
      cursosTecnicos: await lerCursosTecnicos(this.configuracoes),
      prazoAuditoriaAnos: await lerPrazoAuditoria(this.configuracoes),
      prazoGuardaAnos: await lerPrazoGuarda(this.configuracoes),
      avisoResponsavel: await lerAvisoResponsavel(this.configuracoes),
      privacidade: await lerPrivacidade(this.configuracoes)
    };
  }

  // Parte publica, para a pagina de privacidade e a de ciencia (sem login).
  async publico(): Promise<{
    nome: string | null;
    privacidade: DadosPrivacidade;
    mostrarCategoriaNoAviso: boolean;
    prazoGuardaAnos: number | null;
    prazoAuditoriaAnos: number | null;
  }> {
    return {
      prazoGuardaAnos: await lerPrazoGuarda(this.configuracoes),
      prazoAuditoriaAnos: await lerPrazoAuditoria(this.configuracoes),
      nome: await nomeDaEscola(this.configuracoes, this.config.schoolName),
      privacidade: await lerPrivacidade(this.configuracoes),
      mostrarCategoriaNoAviso: (await lerAvisoResponsavel(this.configuracoes)).mostrarCategoria
    };
  }

  async definirAvisoResponsavel(valor: AvisoResponsavel, usuarioId: string): Promise<AvisoResponsavel> {
    await this.salvar(AVISO_RESPONSAVEL, valor, "AVISO_RESPONSAVEL_DEFINIDO", usuarioId, { ...valor });
    return valor;
  }

  async definirConsentimento(valor: Consentimento, usuarioId: string): Promise<Consentimento> {
    await this.salvar(CONSENTIMENTO, valor, "CONSENTIMENTO_CONFIGURADO", usuarioId, { exigido: valor.exigido });
    return valor;
  }

  async definirPrivacidade(valor: DadosPrivacidade, usuarioId: string): Promise<DadosPrivacidade> {
    // A auditoria guarda so quais campos mudaram: o encarregado e uma pessoa.
    const antes = await lerPrivacidade(this.configuracoes);
    const campos = (Object.keys(valor) as Array<keyof DadosPrivacidade>).filter((campo) => valor[campo] !== antes[campo]);
    await this.salvar(PRIVACIDADE, valor, "PRIVACIDADE_DEFINIDA", usuarioId, { campos });
    return valor;
  }

  private async salvar(chave: string, valor: object, acao: string, usuarioId: string, metadata: Record<string, unknown>) {
    await this.configuracoes.set(chave, JSON.stringify(valor));
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao,
      entidade: "configuracoes",
      entidadeId: null,
      metadata,
      criadoEm: agoraIso()
    });
  }

  async definirPrazoGuarda(anos: number | null, usuarioId: string): Promise<number | null> {
    await this.configuracoes.set(PRAZO_GUARDA, anos === null ? "" : String(anos));
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "PRAZO_GUARDA_DEFINIDO",
      entidade: "configuracoes",
      entidadeId: null,
      metadata: { anos },
      criadoEm: agoraIso()
    });
    return anos;
  }

  // Quem apaga o que passou do prazo e o banco (funcao limpar_auditoria, agendada no pg_cron).
  async definirPrazoAuditoria(anos: number | null, usuarioId: string): Promise<number | null> {
    await this.configuracoes.set(PRAZO_AUDITORIA, anos === null ? "" : String(anos));
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "AUDITORIA_PRAZO_DEFINIDO",
      entidade: "configuracoes",
      entidadeId: null,
      metadata: { anos },
      criadoEm: agoraIso()
    });
    return anos;
  }

  async definirCursosTecnicos(valor: CursosTecnicos, usuarioId: string): Promise<CursosTecnicos> {
    // Sem a oferta ligada, o resto nao vale: a escola so tem turma tecnica se disser que oferece.
    const salvo: CursosTecnicos = valor.oferece ? valor : { ...valor, cursos: [] };
    await this.configuracoes.set(CURSOS_TECNICOS, JSON.stringify(salvo));
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "CURSOS_TECNICOS_DEFINIDOS",
      entidade: "configuracoes",
      entidadeId: null,
      metadata: { ...salvo },
      criadoEm: agoraIso()
    });
    return salvo;
  }

  async renomear(nome: string, usuarioId: string): Promise<string> {
    const anterior = await nomeDaEscola(this.configuracoes, this.config.schoolName);
    await this.configuracoes.set(NOME_ESCOLA, nome);
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "ESCOLA_RENOMEADA",
      entidade: "configuracoes",
      entidadeId: null,
      metadata: { de: anterior, para: nome },
      criadoEm: agoraIso()
    });
    return nome;
  }
}
