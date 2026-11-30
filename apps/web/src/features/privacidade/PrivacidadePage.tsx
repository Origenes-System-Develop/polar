import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MarcaPolar } from "../../components/ui/Marca";
import type { DadosPublicosEscola } from "../../services/domain";
import { getEscolaPublica } from "../../services/school.service";

// Enquanto a rede nao definir quem e o controlador, a pagina nao escolhe por ela.
const CONTROLADOR_PADRAO = "a escola e a Secretaria da Educação, conforme definido pela rede";

const anos = (n: number) => (n === 1 ? "1 ano" : `${n} anos`);

// Aviso de privacidade (LGPD, Lei 13.709/2018). Publico: vale para equipe, alunos e responsaveis.
// O que so a escola pode informar vem das Configuracoes; o que nao foi informado nao e afirmado.
export function PrivacidadePage() {
  const [escola, setEscola] = useState<DadosPublicosEscola | null>(null);

  useEffect(() => {
    // Sem resposta, a pagina mostra o texto geral.
    getEscolaPublica().then(setEscola, () => undefined);
  }, []);

  const dados = escola?.privacidade;
  const encarregado = dados?.encarregadoEmail || dados?.encarregadoNome;

  return (
    <main className="pagina-publica">
      <article className="pagina-publica__texto">
        <div className="login-brand">
          <MarcaPolar size={40} />
          <div>
            <strong>{escola?.nome ?? "Polar"}</strong>
          </div>
        </div>

        <h1>Privacidade e proteção de dados</h1>
        <p>O Polar é o registro de ocorrências escolares. Os dados são tratados só para essa finalidade.</p>

        <h2>Quem responde pelos dados</h2>
        <p>
          Controlador (LGPD, art. 5º, VI): <strong>{dados?.controlador || CONTROLADOR_PADRAO}</strong>. É quem decide como os dados
          são usados e responde aos pedidos dos titulares.
        </p>
        <p>Contato do controlador: {dados?.controladorContato || "sem contato próprio cadastrado; use a secretaria ou a direção da escola."}</p>
        <p>
          Encarregado pela proteção de dados (art. 41):{" "}
          {encarregado ? (
            <>
              {dados?.encarregadoNome}
              {dados?.encarregadoEmail ? (
                <>
                  {dados.encarregadoNome ? ", " : ""}
                  <a href={`mailto:${dados.encarregadoEmail}`}>{dados.encarregadoEmail}</a>
                </>
              ) : null}
              .
            </>
          ) : (
            "ainda não informado. Procure a secretaria ou a direção da escola."
          )}
        </p>
        <p>Base legal do tratamento: {dados?.baseLegal || "ainda não informada pela rede de ensino."}</p>

        <h2>Quais dados</h2>
        <ul>
          <li>Equipe da escola: nome, e-mail, perfil de acesso, imagem de perfil e registro das ações no sistema.</li>
          <li>Alunos: nome, matrícula, turma e as ocorrências registradas sobre eles.</li>
          <li>Responsáveis: nome, telefone e e-mail, usados só para avisar sobre ocorrências.</li>
        </ul>
        <p>
          A escola pede que os textos livres não tragam diagnóstico, laudo, religião, origem, orientação sexual nem dados de
          outras pessoas, salvo se indispensáveis ao fato.
        </p>

        <h2>Para quê</h2>
        <p>
          Registrar, acompanhar e encerrar ocorrências, avisar os responsáveis e produzir relatórios da própria escola. Como são
          dados de crianças e adolescentes, o tratamento segue o melhor interesse do estudante (art. 14). Os dados não são
          vendidos nem usados para propaganda.
        </p>

        <h2>Quem vê</h2>
        <p>
          Cada pessoa vê só o que o perfil permite: professores e funcionários veem as ocorrências que registraram; coordenação, direção e
          administração veem as da escola. As ações ficam registradas, com autor, data e hora, inclusive quem abriu uma
          ocorrência ou a ficha de um aluno, quem exportou um relatório e quem compartilhou o link de ciência.
        </p>

        <h2>O que vai nos e-mails</h2>
        <p>
          O responsável recebe o nome do aluno e a data{escola?.mostrarCategoriaNoAviso ? ", além da categoria da ocorrência" : ""},
          nunca o relato escrito por quem registrou. Quando a ocorrência envolve mais de um aluno, cada responsável é avisado só sobre o
          próprio. A coordenação e a direção recebem nome, categoria e prioridade.
        </p>

        <h2>Com quem os dados são compartilhados</h2>
        <p>Empresas que operam o sistema seguindo as instruções do controlador (art. 39):</p>
        <ul>
          <li>Vercel: publicação do sistema.</li>
          <li>Supabase: banco de dados.</li>
          <li>Provedor de e-mail da escola: envio dos avisos.</li>
        </ul>
        <p>
          O sistema e o banco ficam na região de São Paulo. As empresas são estrangeiras e podem acessar os dados de fora do país
          para operar o serviço (art. 33).
        </p>

        <h2>Responsabilidades</h2>
        <ul>
          <li>Controlador: decide para que e como os dados são usados, atende os titulares e comunica incidentes.</li>
          <li>Encarregado: recebe os pedidos e as reclamações, orienta a escola e fala com a Autoridade Nacional (art. 41).</li>
          <li>Operadores: tratam os dados só para operar o sistema, seguindo o controlador (art. 39).</li>
          <li>Equipe da escola: registra só o necessário e mantém o sigilo.</li>
        </ul>

        <h2>Por quanto tempo</h2>
        <p>
          Enquanto o aluno estiver matriculado e, depois,{" "}
          {escola?.prazoGuardaAnos ? `por ${anos(escola.prazoGuardaAnos)}` : "pelo prazo de guarda definido pela escola"}. Passado
          o prazo, são apagados o nome e a matrícula do aluno, os dados do responsável, o texto das ocorrências e as observações do
          histórico. O nome e a matrícula também são procurados no texto de outras ocorrências; essa
          busca não encontra apelidos nem abreviações. Ficam só números sem identificação, para as estatísticas da escola.
        </p>
        <p>
          O registro das ações no sistema{" "}
          {escola?.prazoAuditoriaAnos ? `é guardado por ${anos(escola.prazoAuditoriaAnos)}.` : "é guardado pelo prazo que a escola definir."}
        </p>

        <h2>Cookie</h2>
        <p>
          O Polar usa um único cookie, necessário para manter quem entrou conectado por até 8 horas. Não há cookie de análise nem
          de propaganda.
        </p>

        <h2>Seus direitos</h2>
        <p>Alunos, responsáveis e funcionários podem pedir (art. 18):</p>
        <ul>
          <li>confirmação de que há tratamento e acesso aos dados;</li>
          <li>correção de dados incompletos, errados ou desatualizados;</li>
          <li>anonimização, bloqueio ou eliminação do que for desnecessário ou irregular;</li>
          <li>portabilidade e informação sobre com quem os dados foram compartilhados;</li>
          <li>quando o tratamento depender de consentimento: saber o que acontece sem ele, revogá-lo e apagar os dados.</li>
        </ul>
        <p>
          Como pedir: {dados?.canalAtendimento || "na secretaria ou na direção da escola."} A resposta simplificada é imediata; a
          declaração completa sai em até 15 dias do pedido (art. 19).
        </p>

        <p>
          <Link to="/pedido-sobre-dados">Fazer um pedido pela internet</Link>
        </p>

        <p className="login-access__help">
          <Link to="/login">Voltar para o Polar</Link>
        </p>
      </article>
    </main>
  );
}
