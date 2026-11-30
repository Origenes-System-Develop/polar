import type { Categoria } from "../../shared/domain.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { CategoriaRepository } from "../../shared/database/repositories/categoria.repository.js";
import { conflict, notFound } from "../../shared/errors/app-error.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";

export class CategoriasService {
  constructor(
    private readonly categorias: CategoriaRepository,
    private readonly audit: AuditRepository
  ) {}

  listAtivas(): Promise<Categoria[]> {
    return this.categorias.listAtivas();
  }

  listTodas(): Promise<Categoria[]> {
    return this.categorias.listTodas();
  }

  async criar(nome: string, usuarioId: string): Promise<Categoria> {
    const todas = await this.categorias.listTodas();
    if (todas.some((categoria) => categoria.nome.toLowerCase() === nome.toLowerCase())) {
      throw conflict("Ja existe uma categoria com este nome.");
    }
    const criada = await this.categorias.criar({ id: novoId(), nome, ativa: true, exigePapelAluno: false });
    await this.registrar("CATEGORIA_CRIADA", criada, usuarioId);
    return criada;
  }

  // Categoria nao se apaga nem muda de nome: as ocorrencias antigas continuam apontando para ela.
  async definirAtiva(id: string, ativa: boolean, usuarioId: string): Promise<Categoria> {
    if (!ativa) {
      const ativas = await this.categorias.listAtivas();
      if (ativas.length === 1 && ativas[0]?.id === id) {
        throw conflict("A escola precisa de pelo menos uma categoria ativa.");
      }
    }
    const categoria = await this.categorias.definirAtiva(id, ativa);
    if (!categoria) throw notFound("Categoria nao encontrada.");
    await this.registrar(ativa ? "CATEGORIA_ATIVADA" : "CATEGORIA_DESATIVADA", categoria, usuarioId);
    return categoria;
  }

  async definirExigePapel(id: string, exige: boolean, usuarioId: string): Promise<Categoria> {
    const categoria = await this.categorias.definirExigePapel(id, exige);
    if (!categoria) throw notFound("Categoria nao encontrada.");
    await this.registrar(exige ? "CATEGORIA_PAPEL_OBRIGATORIO" : "CATEGORIA_PAPEL_OPCIONAL", categoria, usuarioId);
    return categoria;
  }

  private async registrar(acao: string, categoria: Categoria, usuarioId: string): Promise<void> {
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao,
      entidade: "categorias",
      // entidade_id e CHAR(36): os ids da lista inicial sao nomes, que vao nos metadados.
      entidadeId: null,
      metadata: { categoriaId: categoria.id, nome: categoria.nome },
      criadoEm: agoraIso()
    });
  }
}
