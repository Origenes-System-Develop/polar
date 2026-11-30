-- POLAR - Schema relacional oficial (PostgreSQL 15+ / Supabase)
-- Encoding UTF8: obrigatorio para acentuacao PT-BR ("Não fez atividade", "Dano ao patrimônio").
-- No Supabase o banco ja nasce em UTF8; nao ha nada a configurar.
-- IDs: CHAR(36) UUID gerados pela aplicacao (novoId()). Nao usamos o tipo UUID nativo
-- porque o dominio trafega id como string em todas as camadas.
-- Datas: TIMESTAMPTZ(3) em UTC, geradas pela aplicacao (backend e a autoridade de data).

-- Tipos enumerados. DO $$ ... $$ porque o Postgres nao tem CREATE TYPE IF NOT EXISTS.
DO $$ BEGIN
  CREATE TYPE papel_usuario AS ENUM ('PROFESSOR', 'FUNCIONARIO', 'COORDENADOR', 'VICE_COORDENADOR', 'DIRETOR', 'VICE_DIRETOR', 'ADM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Funcionario e vices em bancos ja existentes, sem mexer nas contas.
ALTER TYPE papel_usuario ADD VALUE IF NOT EXISTS 'FUNCIONARIO' AFTER 'PROFESSOR';
ALTER TYPE papel_usuario ADD VALUE IF NOT EXISTS 'VICE_COORDENADOR' AFTER 'COORDENADOR';
ALTER TYPE papel_usuario ADD VALUE IF NOT EXISTS 'VICE_DIRETOR' AFTER 'DIRETOR';

DO $$ BEGIN
  CREATE TYPE prioridade_ocorrencia AS ENUM ('BAIXA', 'MEDIA', 'ALTA', 'URGENTE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Bancos criados antes da classificacao de urgencia recebem o novo nivel sem
-- perder registros existentes. IF NOT EXISTS torna a atualizacao idempotente.
ALTER TYPE prioridade_ocorrencia ADD VALUE IF NOT EXISTS 'URGENTE';

DO $$ BEGIN
  CREATE TYPE status_ocorrencia AS ENUM ('REGISTRADA', 'EM_ANALISE', 'RESOLVIDA', 'ENCERRADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE papel_aluno_ocorrencia AS ENUM ('NAO_INFORMADO', 'AUTOR', 'VITIMA', 'ENVOLVIDO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE tipo_ensino AS ENUM ('REGULAR', 'TECNICO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  papel papel_usuario NOT NULL,
  senha_hash VARCHAR(100) NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  precisa_trocar_senha BOOLEAN NOT NULL DEFAULT TRUE,
  tentativas_login_invalidas INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate TIMESTAMPTZ(3) NULL,
  ultimo_login_em TIMESTAMPTZ(3) NULL,
  avatar JSONB NULL,
  versao_token INTEGER NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email)
);

-- Imagem de perfil (avatar ou iniciais). Bancos ja existentes ganham a coluna vazia.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar JSONB NULL;

-- Revogacao de sessao: o token carrega a versao e deixa de valer quando ela sobe.
ALTER TABLE users ADD COLUMN IF NOT EXISTS versao_token INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS turmas (
  id CHAR(36) NOT NULL,
  nome VARCHAR(120) NOT NULL,
  ano_letivo INTEGER NOT NULL,
  turno VARCHAR(40) NOT NULL,
  tipo_ensino tipo_ensino NOT NULL DEFAULT 'REGULAR',
  curso VARCHAR(80) NULL,
  serie SMALLINT NULL,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_turmas PRIMARY KEY (id),
  CONSTRAINT uq_turmas_nome UNIQUE (nome)
);

-- Compatibilidade com bancos ja existentes: toda turma anterior passa a ser REGULAR.
ALTER TABLE turmas ADD COLUMN IF NOT EXISTS tipo_ensino tipo_ensino NOT NULL DEFAULT 'REGULAR';
ALTER TABLE turmas ADD COLUMN IF NOT EXISTS curso VARCHAR(80) NULL;
ALTER TABLE turmas ADD COLUMN IF NOT EXISTS serie SMALLINT NULL;

CREATE TABLE IF NOT EXISTS alunos (
  id CHAR(36) NOT NULL,
  nome VARCHAR(120) NOT NULL,
  matricula VARCHAR(40) NOT NULL,
  turma_id CHAR(36) NOT NULL,
  responsavel_nome VARCHAR(120) NOT NULL DEFAULT '',
  responsavel_contato VARCHAR(80) NOT NULL DEFAULT '',
  responsavel_email VARCHAR(160) NOT NULL DEFAULT '',
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_alunos PRIMARY KEY (id),
  CONSTRAINT uq_alunos_matricula UNIQUE (matricula),
  CONSTRAINT fk_alunos_turma FOREIGN KEY (turma_id) REFERENCES turmas (id)
);

CREATE INDEX IF NOT EXISTS idx_alunos_turma_id ON alunos (turma_id);

-- E-mail do responsavel (encaminhamento automatico de ocorrencias). Idempotente.
ALTER TABLE alunos ADD COLUMN IF NOT EXISTS responsavel_email VARCHAR(160) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS categorias_ocorrencia (
  id VARCHAR(64) NOT NULL,
  nome VARCHAR(120) NOT NULL,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT pk_categorias_ocorrencia PRIMARY KEY (id),
  CONSTRAINT uq_categorias_nome UNIQUE (nome)
);

-- Ordem em que as categorias aparecem no formulario.
ALTER TABLE categorias_ocorrencia ADD COLUMN IF NOT EXISTS ordem SMALLINT NOT NULL DEFAULT 1000;

CREATE TABLE IF NOT EXISTS alunos_turmas_historico (
  id CHAR(36) NOT NULL,
  aluno_id CHAR(36) NOT NULL,
  turma_id CHAR(36) NOT NULL,
  ano_letivo INTEGER NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT pk_alunos_turmas_historico PRIMARY KEY (id),

  CONSTRAINT fk_historico_aluno
    FOREIGN KEY (aluno_id) REFERENCES alunos (id),

  CONSTRAINT fk_historico_turma
    FOREIGN KEY (turma_id) REFERENCES turmas (id),

  CONSTRAINT uq_historico_aluno_ano
    UNIQUE (aluno_id, ano_letivo)
);

CREATE INDEX IF NOT EXISTS idx_historico_aluno_id
  ON alunos_turmas_historico (aluno_id);

CREATE INDEX IF NOT EXISTS idx_historico_turma_id
  ON alunos_turmas_historico (turma_id);

CREATE INDEX IF NOT EXISTS idx_historico_ano_letivo
  ON alunos_turmas_historico (ano_letivo);

CREATE TABLE IF NOT EXISTS ocorrencias (
  id CHAR(36) NOT NULL,
  aluno_id CHAR(36) NOT NULL,
  categoria VARCHAR(120) NOT NULL,
  bimestre INTEGER NOT NULL CONSTRAINT ck_ocorrencias_bimestre CHECK (bimestre IN (1, 2, 3, 4)),
  prioridade prioridade_ocorrencia NOT NULL,
  descricao TEXT NOT NULL,
  local VARCHAR(160) NOT NULL DEFAULT '',
  testemunhas VARCHAR(240) NOT NULL DEFAULT '',
  status status_ocorrencia NOT NULL,
  criado_por_id CHAR(36) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  ciencia_em TIMESTAMPTZ(3) NULL,
  CONSTRAINT pk_ocorrencias PRIMARY KEY (id),
  CONSTRAINT fk_ocorrencias_aluno FOREIGN KEY (aluno_id) REFERENCES alunos (id),
  CONSTRAINT fk_ocorrencias_criado_por FOREIGN KEY (criado_por_id) REFERENCES users (id)
);

-- Compatibilidade com bancos ja existentes: ocorrencias anteriores ao filtro por
-- bimestre recebem o bimestre pelo mes de registro (jan-abr = 1, mai-jul = 2,
-- ago-set = 3, out-dez = 4, em UTC como no seed). Idempotente.
-- Ciencia do responsavel (link do aviso por e-mail/WhatsApp). Idempotente.
ALTER TABLE ocorrencias ADD COLUMN IF NOT EXISTS ciencia_em TIMESTAMPTZ(3) NULL;
-- Link de ciencia gerado de novo: o nonce invalida o anterior e a data recomeca o prazo.
ALTER TABLE ocorrencias ADD COLUMN IF NOT EXISTS ciencia_nonce VARCHAR(32) NOT NULL DEFAULT '';
ALTER TABLE ocorrencias ADD COLUMN IF NOT EXISTS ciencia_link_em TIMESTAMPTZ(3) NULL;

-- Categoria como chave estrangeira, preenchida por gatilho a partir do texto (fim do arquivo).
ALTER TABLE ocorrencias ADD COLUMN IF NOT EXISTS categoria_id VARCHAR(64) NULL;
DO $$ BEGIN
  ALTER TABLE ocorrencias ADD CONSTRAINT fk_ocorrencias_categoria
    FOREIGN KEY (categoria_id) REFERENCES categorias_ocorrencia (id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_ocorrencias_categoria_id ON ocorrencias (categoria_id);

ALTER TABLE ocorrencias ADD COLUMN IF NOT EXISTS bimestre INTEGER;
UPDATE ocorrencias
SET bimestre = CASE
  WHEN EXTRACT(MONTH FROM criado_em AT TIME ZONE 'UTC') <= 4 THEN 1
  WHEN EXTRACT(MONTH FROM criado_em AT TIME ZONE 'UTC') <= 7 THEN 2
  WHEN EXTRACT(MONTH FROM criado_em AT TIME ZONE 'UTC') <= 9 THEN 3
  ELSE 4
END
WHERE bimestre IS NULL;
ALTER TABLE ocorrencias ALTER COLUMN bimestre SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE ocorrencias ADD CONSTRAINT ck_ocorrencias_bimestre CHECK (bimestre IN (1, 2, 3, 4));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_ocorrencias_status ON ocorrencias (status);
CREATE INDEX IF NOT EXISTS idx_ocorrencias_aluno_id ON ocorrencias (aluno_id);
CREATE INDEX IF NOT EXISTS idx_ocorrencias_criado_por_id ON ocorrencias (criado_por_id);
CREATE INDEX IF NOT EXISTS idx_ocorrencias_criado_em ON ocorrencias (criado_em);

-- Historico append-only: a aplicacao so possui INSERT e SELECT para esta tabela.
-- Nao existe rota de UPDATE/DELETE em nenhuma camada (regra fundadora do sistema),
-- e o gatilho no fim deste arquivo aplica a regra no banco.
CREATE TABLE IF NOT EXISTS ocorrencia_historico (
  id CHAR(36) NOT NULL,
  ocorrencia_id CHAR(36) NOT NULL,
  status status_ocorrencia NOT NULL,
  acao VARCHAR(240) NOT NULL,
  observacao TEXT NULL,
  usuario_id CHAR(36) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_ocorrencia_historico PRIMARY KEY (id),
  CONSTRAINT fk_historico_ocorrencia FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias (id),
  CONSTRAINT fk_historico_usuario FOREIGN KEY (usuario_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS idx_historico_ocorrencia_id ON ocorrencia_historico (ocorrencia_id);

CREATE TABLE IF NOT EXISTS notificacoes_ocorrencia (
  id CHAR(36) NOT NULL,
  ocorrencia_id CHAR(36) NOT NULL,
  destinatario VARCHAR(20) NOT NULL,
  resultado VARCHAR(20) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_notificacoes_ocorrencia PRIMARY KEY (id),
  CONSTRAINT fk_notificacoes_ocorrencia FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias (id),
  CONSTRAINT ck_notificacoes_destinatario CHECK (destinatario IN ('PAET', 'COORDENACAO', 'DIRECAO', 'RESPONSAVEL')),
  CONSTRAINT ck_notificacoes_resultado CHECK (resultado IN ('ENVIADO', 'FALHOU', 'NAO_ENVIADO'))
);

-- Bancos existentes: notificacao passou a ter o responsavel e o resultado real do e-mail.
ALTER TABLE notificacoes_ocorrencia DROP CONSTRAINT IF EXISTS ck_notificacoes_destinatario;
ALTER TABLE notificacoes_ocorrencia ADD CONSTRAINT ck_notificacoes_destinatario
  CHECK (destinatario IN ('PAET', 'COORDENACAO', 'DIRECAO', 'RESPONSAVEL'));
-- Roda uma vez so (enquanto a regra antiga existir): os registros antigos diziam
-- ENVIADO, mas nenhum e-mail saia do sistema; passam a dizer NAO_ENVIADO.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ck_notificacoes_resultado'
      AND pg_get_constraintdef(oid) NOT LIKE '%NAO_ENVIADO%'
  ) THEN
    ALTER TABLE notificacoes_ocorrencia DROP CONSTRAINT ck_notificacoes_resultado;
    UPDATE notificacoes_ocorrencia SET resultado = 'NAO_ENVIADO' WHERE resultado = 'ENVIADO';
    ALTER TABLE notificacoes_ocorrencia ADD CONSTRAINT ck_notificacoes_resultado
      CHECK (resultado IN ('ENVIADO', 'FALHOU', 'NAO_ENVIADO'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_notificacoes_ocorrencia_id ON notificacoes_ocorrencia (ocorrencia_id);

CREATE TABLE IF NOT EXISTS notas (
  id CHAR(36) NOT NULL,
  aluno_id CHAR(36) NOT NULL,
  disciplina VARCHAR(120) NOT NULL,
  valor NUMERIC(4,2) NOT NULL,
  etapa VARCHAR(40) NOT NULL,
  professor_id CHAR(36) NOT NULL,
  data DATE NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_notas PRIMARY KEY (id),
  CONSTRAINT fk_notas_aluno FOREIGN KEY (aluno_id) REFERENCES alunos (id),
  CONSTRAINT fk_notas_professor FOREIGN KEY (professor_id) REFERENCES users (id),
  CONSTRAINT ck_notas_valor CHECK (valor >= 0 AND valor <= 10)
);

CREATE INDEX IF NOT EXISTS idx_notas_aluno_id ON notas (aluno_id);

CREATE TABLE IF NOT EXISTS faltas (
  id CHAR(36) NOT NULL,
  aluno_id CHAR(36) NOT NULL,
  data DATE NOT NULL,
  justificativa TEXT NULL,
  registrada_por_id CHAR(36) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_faltas PRIMARY KEY (id),
  CONSTRAINT uq_faltas_aluno_data UNIQUE (aluno_id, data),
  CONSTRAINT fk_faltas_aluno FOREIGN KEY (aluno_id) REFERENCES alunos (id),
  CONSTRAINT fk_faltas_registrada_por FOREIGN KEY (registrada_por_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS configuracoes (
  chave VARCHAR(60) NOT NULL,
  valor TEXT NOT NULL,
  CONSTRAINT pk_configuracoes PRIMARY KEY (chave)
);

-- Limite de tentativas de login, valido para todas as instancias da API. A chave e o
-- resumo SHA-256 de IP e e-mail; as janelas vencidas sao apagadas pelo pg_cron
-- (docs/deploy/supabase.md).
CREATE TABLE IF NOT EXISTS tentativas_login (
  chave CHAR(64) NOT NULL,
  contagem INTEGER NOT NULL,
  expira_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_tentativas_login PRIMARY KEY (chave)
);
-- Sem policy: fica fechada para a API publica do Supabase. A API entra como dona da tabela.
ALTER TABLE tentativas_login ENABLE ROW LEVEL SECURITY;

-- "Esqueci minha senha": um pedido por pessoa, com o resumo SHA-256 do token (nunca o
-- token). O link vale 30 minutos, uma vez.
CREATE TABLE IF NOT EXISTS recuperacao_senha (
  usuario_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  versao_token INTEGER NOT NULL,
  expira_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_recuperacao_senha PRIMARY KEY (usuario_id),
  CONSTRAINT uq_recuperacao_senha_token UNIQUE (token_hash),
  CONSTRAINT fk_recuperacao_senha_usuario FOREIGN KEY (usuario_id) REFERENCES users (id) ON DELETE CASCADE
);
-- Sem policy: fica fechada para a API publica do Supabase.
ALTER TABLE recuperacao_senha ENABLE ROW LEVEL SECURITY;

-- LGPD: pedidos de titulares (art. 18) e incidentes (art. 48). Registros que a escola
-- guarda como prova; so a direcao e a administracao consultam.
CREATE TABLE IF NOT EXISTS solicitacoes_titular (
  id CHAR(36) NOT NULL,
  tipo VARCHAR(40) NOT NULL,
  aluno_id CHAR(36) NULL,
  solicitante VARCHAR(120) NOT NULL,
  vinculo VARCHAR(60) NOT NULL DEFAULT '',
  recebida_em DATE NOT NULL,
  prazo_em DATE NOT NULL,
  situacao VARCHAR(10) NOT NULL,
  resposta TEXT NOT NULL DEFAULT '',
  responsavel_id CHAR(36) NULL,
  concluida_em TIMESTAMPTZ(3) NULL,
  criado_por_id CHAR(36) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_solicitacoes_titular PRIMARY KEY (id),
  CONSTRAINT fk_solicitacoes_aluno FOREIGN KEY (aluno_id) REFERENCES alunos (id),
  CONSTRAINT fk_solicitacoes_criado_por FOREIGN KEY (criado_por_id) REFERENCES users (id),
  CONSTRAINT fk_solicitacoes_responsavel FOREIGN KEY (responsavel_id) REFERENCES users (id),
  CONSTRAINT ck_solicitacoes_situacao CHECK (situacao IN ('ABERTA', 'ATENDIDA', 'NEGADA'))
);
ALTER TABLE solicitacoes_titular ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS incidentes (
  id CHAR(36) NOT NULL,
  conhecido_em DATE NOT NULL,
  natureza_dados TEXT NOT NULL,
  titulares TEXT NOT NULL,
  medidas_seguranca TEXT NOT NULL DEFAULT '',
  riscos TEXT NOT NULL DEFAULT '',
  motivo_demora TEXT NOT NULL DEFAULT '',
  medidas_mitigacao TEXT NOT NULL DEFAULT '',
  comunicado_anpd_em DATE NULL,
  comunicado_titulares_em DATE NULL,
  comunicado_por VARCHAR(120) NOT NULL DEFAULT '',
  criado_por_id CHAR(36) NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  atualizado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_incidentes PRIMARY KEY (id),
  CONSTRAINT fk_incidentes_criado_por FOREIGN KEY (criado_por_id) REFERENCES users (id)
);
ALTER TABLE incidentes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) NOT NULL,
  usuario_id CHAR(36) NULL,
  acao VARCHAR(80) NOT NULL,
  entidade VARCHAR(80) NOT NULL,
  entidade_id CHAR(36) NULL,
  metadata JSONB NOT NULL,
  criado_em TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT pk_audit_logs PRIMARY KEY (id),
  CONSTRAINT fk_audit_logs_usuario FOREIGN KEY (usuario_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entidade ON audit_logs (entidade, entidade_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_criado_em ON audit_logs (criado_em);

-- Remocao do papel ALUNO em bancos ja existentes: o perfil de login de estudante
-- foi retirado do sistema. Apaga essas contas (a auditoria fica, sem autor) e
-- recria o enum sem o valor, porque o Postgres nao tem ALTER TYPE ... DROP VALUE.
-- Idempotente: so roda enquanto o enum ainda tiver 'ALUNO'.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'papel_usuario' AND e.enumlabel = 'ALUNO'
  ) THEN
    UPDATE audit_logs SET usuario_id = NULL
      WHERE usuario_id IN (SELECT id FROM users WHERE papel::text = 'ALUNO');
    DELETE FROM users WHERE papel::text = 'ALUNO';
    ALTER TYPE papel_usuario RENAME TO papel_usuario_antigo;
    CREATE TYPE papel_usuario AS ENUM ('PROFESSOR', 'FUNCIONARIO', 'COORDENADOR', 'VICE_COORDENADOR', 'DIRETOR', 'VICE_DIRETOR', 'ADM');
    ALTER TABLE users ALTER COLUMN papel TYPE papel_usuario USING papel::text::papel_usuario;
    DROP TYPE papel_usuario_antigo;
  END IF;
END $$;

-- Indices funcionais: no Postgres a comparacao e sensivel a caixa, entao o LOWER()
-- das queries e obrigatorio -- e sem estes indices as buscas viram seq scan.
CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users (LOWER(email));
-- O login e so por e-mail: o indice por nome saiu.
DROP INDEX IF EXISTS idx_users_lower_nome;
CREATE INDEX IF NOT EXISTS idx_alunos_lower_matricula ON alunos (LOWER(matricula));
CREATE INDEX IF NOT EXISTS idx_turmas_lower_nome ON turmas (LOWER(nome));

-- Categorias iniciais (DML idempotente). Rodar de novo so acerta a ordem: o nome e a
-- situacao que a escola tiver mudado ficam como estao.
INSERT INTO categorias_ocorrencia (id, nome, ativa, ordem) VALUES
  ('categoria-desrespeito', 'Desrespeito', TRUE, 10),
  ('categoria-agressao-verbal', 'Agressão verbal', TRUE, 20),
  ('categoria-agressao-fisica', 'Agressão física', TRUE, 30),
  ('categoria-bullying-ou-intimidacao', 'Bullying ou intimidação', TRUE, 40),
  ('categoria-discriminacao', 'Discriminação (racismo, homofobia etc.)', TRUE, 50),
  ('categoria-briga', 'Briga', TRUE, 60),
  ('categoria-atraso', 'Atraso', TRUE, 70),
  ('categoria-saida-sem-autorizacao', 'Saída sem autorização', TRUE, 80),
  ('categoria-ausencia-da-sala-de-aula', 'Ausência da sala de aula', TRUE, 90),
  ('categoria-nao-fez-atividade', 'Não fez atividade', TRUE, 100),
  ('categoria-falta-de-material', 'Falta de material', TRUE, 110),
  ('categoria-uso-indevido-de-celular', 'Uso indevido de celular', TRUE, 120),
  ('categoria-uniforme-inadequado', 'Uniforme inadequado', TRUE, 130),
  ('categoria-indisciplina-em-sala', 'Indisciplina em sala', TRUE, 140),
  ('categoria-cola-ou-fraude-em-avaliacao', 'Cola ou fraude em avaliação', TRUE, 150),
  ('categoria-dano-ao-patrimonio', 'Dano ao patrimônio', TRUE, 160),
  ('categoria-furto', 'Furto', TRUE, 170),
  ('categoria-porte-de-objeto-proibido', 'Porte de objeto proibido', TRUE, 180),
  ('categoria-uso-de-cigarro-vape-alcool-ou-drogas', 'Uso de cigarro, vape, álcool ou drogas', TRUE, 190),
  ('categoria-ma-conduta', 'Má conduta', TRUE, 200),
  ('categoria-outros', 'Outros', TRUE, 210)
ON CONFLICT (id) DO UPDATE SET ordem = EXCLUDED.ordem;

-- Categorias que exigem o papel do aluno. So na criacao da coluna a de discriminacao e marcada:
-- rodar de novo nao desfaz a escolha da escola.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'categorias_ocorrencia' AND column_name = 'exige_papel_aluno'
  ) THEN
    ALTER TABLE categorias_ocorrencia ADD COLUMN exige_papel_aluno BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE categorias_ocorrencia SET exige_papel_aluno = TRUE WHERE id = 'categoria-discriminacao';
  END IF;
END $$;

-- Liga cada ocorrencia a categoria. O texto continua gravado como foi registrado; ocorrencia
-- antiga com texto fora da lista fica sem categoria_id.
UPDATE ocorrencias o SET categoria_id = c.id
  FROM categorias_ocorrencia c
 WHERE o.categoria_id IS NULL AND lower(o.categoria) = lower(c.nome);

CREATE OR REPLACE FUNCTION preencher_categoria_id() RETURNS trigger AS $$
BEGIN
  NEW.categoria_id := (SELECT id FROM categorias_ocorrencia WHERE lower(nome) = lower(NEW.categoria));
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ocorrencias_categoria ON ocorrencias;
CREATE TRIGGER trg_ocorrencias_categoria
  BEFORE INSERT OR UPDATE OF categoria ON ocorrencias
  FOR EACH ROW EXECUTE FUNCTION preencher_categoria_id();

-- Necessidade (LGPD, art. 6o, III): a auditoria guarda o identificador, nao o e-mail.
-- Limpa as linhas antigas. A excecao abaixo permite rodar de novo com o gatilho ja criado.
DO $$ BEGIN
  PERFORM set_config('polar.excecao', 'anonimizacao', true);
  UPDATE audit_logs SET metadata = metadata - 'email'
    WHERE acao IN ('USUARIO_CRIADO', 'BOOTSTRAP_ADMIN_CRIADO') AND metadata ? 'email';
  PERFORM set_config('polar.excecao', '', true);
END $$;

-- Historico e auditoria aceitam apenas inclusoes. Tres excecoes, pedidas pela variavel
-- polar.excecao dentro de uma transacao (set_config(..., true)):
--   'limpeza' (LGPD): DELETE na auditoria do que passou do prazo de guarda;
--   'anonimizacao' (LGPD): UPDATE que troca so a observacao do historico por um texto de
--                  remocao, ou so os metadados da auditoria;
--   'reset': scripts/reset-usuarios.ts e a limpeza do banco de testes.
-- Quem administra o banco consegue pedir a excecao ou desligar o gatilho: a protecao e contra
-- alteracao acidental e feita pela aplicacao ou pelo editor de tabelas, nao contra o dono.
CREATE OR REPLACE FUNCTION bloquear_alteracao() RETURNS trigger AS $$
DECLARE
  excecao TEXT := coalesce(current_setting('polar.excecao', true), '');
BEGIN
  IF excecao = 'reset' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;
    RETURN NULL;
  END IF;
  -- Prazo de guarda: so apaga auditoria mais antiga que o prazo definido em Configuracoes.
  IF excecao = 'limpeza' AND TG_OP = 'DELETE' AND TG_TABLE_NAME = 'audit_logs' THEN
    IF OLD.criado_em < now() - make_interval(years => coalesce(
         (SELECT nullif(valor, '')::int FROM configuracoes WHERE chave = 'auditoria_anos'), 1000)) THEN
      RETURN OLD;
    END IF;
  END IF;
  IF excecao = 'anonimizacao' AND TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME = 'ocorrencia_historico' THEN
      IF to_jsonb(NEW) - 'observacao' = to_jsonb(OLD) - 'observacao'
         AND starts_with(NEW.observacao, '[Texto removido') THEN
        RETURN NEW;
      END IF;
    ELSIF to_jsonb(NEW) - 'metadata' = to_jsonb(OLD) - 'metadata' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Tabela % aceita apenas inclusoes', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_historico_somente_inclusao ON ocorrencia_historico;
CREATE TRIGGER trg_historico_somente_inclusao
  BEFORE UPDATE OR DELETE ON ocorrencia_historico
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao();
DROP TRIGGER IF EXISTS trg_historico_sem_truncate ON ocorrencia_historico;
CREATE TRIGGER trg_historico_sem_truncate
  BEFORE TRUNCATE ON ocorrencia_historico
  FOR EACH STATEMENT EXECUTE FUNCTION bloquear_alteracao();

DROP TRIGGER IF EXISTS trg_auditoria_somente_inclusao ON audit_logs;
CREATE TRIGGER trg_auditoria_somente_inclusao
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao();
DROP TRIGGER IF EXISTS trg_auditoria_sem_truncate ON audit_logs;
CREATE TRIGGER trg_auditoria_sem_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION bloquear_alteracao();

-- Toda linha nova da auditoria tem autor ou diz quem agiu (metadata.ator: 'sistema' ou
-- 'responsavel'). As antigas sem autor recebem a marca antes de a regra existir. A ciencia
-- do responsavel fica aceita tambem sem a marca, para a versao anterior da API.
DO $$ BEGIN
  PERFORM set_config('polar.excecao', 'anonimizacao', true);
  UPDATE audit_logs
     SET metadata = metadata || jsonb_build_object('ator',
           CASE WHEN acao = 'CIENCIA_RESPONSAVEL' THEN 'responsavel' ELSE 'desconhecido' END)
   WHERE usuario_id IS NULL AND NOT metadata ? 'ator';
  PERFORM set_config('polar.excecao', '', true);
END $$;
DO $$ BEGIN
  ALTER TABLE audit_logs ADD CONSTRAINT ck_audit_logs_autor
    CHECK (usuario_id IS NOT NULL OR metadata ? 'ator' OR acao = 'CIENCIA_RESPONSAVEL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Apaga a auditoria que passou do prazo (configuracoes.auditoria_anos) e registra quantas
-- linhas sairam. Sem prazo definido, nao faz nada. Agendada no pg_cron
-- (docs/deploy/supabase.md).
CREATE OR REPLACE FUNCTION limpar_auditoria() RETURNS INTEGER AS $$
DECLARE
  anos INTEGER := (SELECT nullif(valor, '')::int FROM configuracoes WHERE chave = 'auditoria_anos');
  apagadas INTEGER := 0;
BEGIN
  IF anos IS NULL OR anos < 1 THEN RETURN 0; END IF;
  PERFORM set_config('polar.excecao', 'limpeza', true);
  DELETE FROM audit_logs WHERE criado_em < now() - make_interval(years => anos);
  GET DIAGNOSTICS apagadas = ROW_COUNT;
  PERFORM set_config('polar.excecao', '', true);
  IF apagadas > 0 THEN
    INSERT INTO audit_logs (id, usuario_id, acao, entidade, entidade_id, metadata, criado_em)
    VALUES (gen_random_uuid()::text, NULL, 'AUDITORIA_LIMPA', 'audit_logs', NULL,
            jsonb_build_object('ator', 'sistema', 'apagadas', apagadas, 'anos', anos), now());
  END IF;
  RETURN apagadas;
END $$ LANGUAGE plpgsql;
REVOKE EXECUTE ON FUNCTION limpar_auditoria() FROM PUBLIC;

-- Varios alunos por ocorrencia, cada um com o papel no fato e a ciencia do proprio responsavel.
-- ocorrencias.aluno_id continua com o primeiro da lista (e ciencia_* fica para o codigo anterior,
-- que segue no ar entre a aplicacao deste arquivo e a publicacao).
CREATE TABLE IF NOT EXISTS ocorrencia_alunos (
  ocorrencia_id CHAR(36) NOT NULL,
  aluno_id CHAR(36) NOT NULL,
  papel papel_aluno_ocorrencia NOT NULL DEFAULT 'NAO_INFORMADO',
  ordem INTEGER NOT NULL DEFAULT 1,
  ciencia_em TIMESTAMPTZ(3) NULL,
  ciencia_nonce VARCHAR(32) NOT NULL DEFAULT '',
  ciencia_link_em TIMESTAMPTZ(3) NULL,
  CONSTRAINT pk_ocorrencia_alunos PRIMARY KEY (ocorrencia_id, aluno_id),
  CONSTRAINT fk_ocorrencia_alunos_ocorrencia FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias (id) ON DELETE CASCADE,
  CONSTRAINT fk_ocorrencia_alunos_aluno FOREIGN KEY (aluno_id) REFERENCES alunos (id)
);
CREATE INDEX IF NOT EXISTS idx_ocorrencia_alunos_aluno ON ocorrencia_alunos (aluno_id);
-- Sem policy: fica fechada para a API publica do Supabase. A API entra como dona da tabela.
ALTER TABLE ocorrencia_alunos ENABLE ROW LEVEL SECURITY;

-- Registros anteriores: o aluno e a ciencia que estavam na ocorrencia.
INSERT INTO ocorrencia_alunos (ocorrencia_id, aluno_id, ciencia_em, ciencia_nonce, ciencia_link_em)
SELECT o.id, o.aluno_id, o.ciencia_em, o.ciencia_nonce, o.ciencia_link_em FROM ocorrencias o
 WHERE NOT EXISTS (SELECT 1 FROM ocorrencia_alunos e WHERE e.ocorrencia_id = o.id)
ON CONFLICT DO NOTHING;

-- Ocorrencia gravada sem a lista (codigo anterior): ao fim da transacao ela recebe o aluno_id.
CREATE OR REPLACE FUNCTION completar_envolvidos() RETURNS trigger AS $$
BEGIN
  INSERT INTO ocorrencia_alunos (ocorrencia_id, aluno_id)
  SELECT o.id, o.aluno_id FROM ocorrencias o
   WHERE o.id = NEW.id AND NOT EXISTS (SELECT 1 FROM ocorrencia_alunos e WHERE e.ocorrencia_id = o.id)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ocorrencias_envolvidos ON ocorrencias;
CREATE CONSTRAINT TRIGGER trg_ocorrencias_envolvidos
  AFTER INSERT ON ocorrencias DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION completar_envolvidos();

-- Ciencia confirmada pelo codigo anterior: vale tambem na lista.
CREATE OR REPLACE FUNCTION copiar_ciencia_antiga() RETURNS trigger AS $$
BEGIN
  UPDATE ocorrencia_alunos SET ciencia_em = NEW.ciencia_em
   WHERE ocorrencia_id = NEW.id AND aluno_id = NEW.aluno_id AND ciencia_em IS NULL;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ocorrencias_ciencia ON ocorrencias;
CREATE TRIGGER trg_ocorrencias_ciencia
  AFTER UPDATE OF ciencia_em ON ocorrencias
  FOR EACH ROW WHEN (NEW.ciencia_em IS NOT NULL) EXECUTE FUNCTION copiar_ciencia_antiga();

-- Nos avisos ao responsavel, de qual aluno (sem dado pessoal: so o identificador).
ALTER TABLE notificacoes_ocorrencia ADD COLUMN IF NOT EXISTS aluno_id CHAR(36) NULL;
