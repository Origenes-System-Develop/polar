import { lazy, Suspense } from "react";
import { Carregando } from "../components/ui/Carregando";
import { Navigate, RouteObject, useRoutes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { AlunosPage } from "../features/alunos/AlunosPage";
import { AuditoriaPage } from "../features/auditoria/AuditoriaPage";
import { PerfilAlunoPage } from "../features/alunos/PerfilAlunoPage";
import { AcessibilidadePage } from "../features/acessibilidade/AcessibilidadePage";
import { AccessDeniedPage } from "../features/auth/AccessDeniedPage";
import { LoginPage } from "../features/auth/LoginPage";
import { EsqueciSenhaPage, RedefinirSenhaPage } from "../features/auth/RecuperarSenhaPages";
import { PerfilPage } from "../features/auth/PerfilPage";
import { ConfiguracoesPage } from "../features/configuracoes/ConfiguracoesPage";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { DetalheOcorrenciaPage } from "../features/ocorrencias/DetalheOcorrenciaPage";
import { NovaOcorrenciaPage } from "../features/ocorrencias/NovaOcorrenciaPage";
import { OcorrenciasListPage } from "../features/ocorrencias/OcorrenciasListPage";
import { PendenciasPage } from "../features/pendencias/PendenciasPage";
import { RelatoriosPage } from "../features/relatorios/RelatoriosPage";
import { TurmasPage } from "../features/turmas/TurmasPage";
import { UsuariosPage } from "../features/usuarios/UsuariosPage";
import { CienciaPage } from "../features/ciencia/CienciaPage";
import { PedidoDadosPage } from "../features/privacidade/PedidoDadosPage";
import { LandingPage } from "../features/landing/LandingPage";
import { IncidentesPage } from "../features/lgpd/IncidentesPage";
import { SolicitacoesPage } from "../features/lgpd/SolicitacoesPage";
import { PrivacidadePage } from "../features/privacidade/PrivacidadePage";
import { NotFoundPage } from "./NotFoundPage";
import { ProtectedRoute } from "./ProtectedRoute";

// O estudio traz a biblioteca de desenho do avatar: so baixa quando alguem abre a tela.
const Exploration = lazy(() => import("../features/exploracao/Exploration"));
const EstudioPage = lazy(() => import("../features/avatar/EstudioPage").then((m) => ({ default: m.EstudioPage })));

const routes: RouteObject[] = [
  // Comparativo de identidades visuais: so no modo de desenvolvimento.
  ...(import.meta.env.DEV
    ? [{ path: "/exploracao-polar/*", element: <Suspense fallback={<Carregando texto="Carregando telas..." />}><Exploration /></Suspense> }]
    : []),
  { path: "/login", element: <LoginPage /> },
  { path: "/esqueci-senha", element: <EsqueciSenhaPage /> },
  { path: "/redefinir-senha", element: <RedefinirSenhaPage /> },
  // Publicas: o responsavel nao tem conta; privacidade e sobre valem para qualquer visitante.
  { path: "/ciencia/:id/:assinatura", element: <CienciaPage /> },
  { path: "/privacidade", element: <PrivacidadePage /> },
  { path: "/pedido-sobre-dados", element: <PedidoDadosPage /> },
  { path: "/acessibilidade", element: <AcessibilidadePage /> },
  { path: "/sobre", element: <LandingPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          {
            element: <ProtectedRoute permission="ocorrencias:view" />,
            children: [
              { path: "pendencias", element: <PendenciasPage /> },
              { path: "ocorrencias", element: <OcorrenciasListPage /> },
              { path: "ocorrencias/:id", element: <DetalheOcorrenciaPage /> }
            ]
          },
          {
            element: <ProtectedRoute permission="ocorrencias:create" />,
            children: [
              { path: "ocorrencias/nova", element: <NovaOcorrenciaPage /> },
              { path: "ocorrencias/:id/editar", element: <NovaOcorrenciaPage /> }
            ]
          },
          {
            element: <ProtectedRoute permission="alunos:view" />,
            children: [
              { path: "alunos", element: <AlunosPage /> },
              { path: "alunos/:id", element: <PerfilAlunoPage /> }
            ]
          },
          {
            element: <ProtectedRoute permission="turmas:view" />,
            children: [{ path: "turmas", element: <TurmasPage /> }]
          },
          {
            element: <ProtectedRoute permission="usuarios:senha" />,
            children: [{ path: "usuarios", element: <UsuariosPage /> }]
          },
          {
            element: <ProtectedRoute permission="relatorios:view" />,
            children: [{ path: "relatorios", element: <RelatoriosPage /> }]
          },
          {
            element: <ProtectedRoute permission="lgpd:view" />,
            children: [
              { path: "solicitacoes", element: <SolicitacoesPage /> },
              { path: "incidentes", element: <IncidentesPage /> }
            ]
          },
          {
            element: <ProtectedRoute permission="auditoria:view" />,
            children: [{ path: "auditoria", element: <AuditoriaPage /> }]
          },
          {
            element: <ProtectedRoute permission="configuracoes:manage" />,
            children: [{ path: "configuracoes", element: <ConfiguracoesPage /> }]
          },
          { path: "perfil", element: <PerfilPage /> },
          {
            path: "perfil/estudio",
            element: (
              <Suspense fallback={<Carregando texto="Abrindo o estúdio..." />}>
                <EstudioPage />
              </Suspense>
            )
          },
          { path: "acesso-negado", element: <AccessDeniedPage /> },
          { path: "404", element: <NotFoundPage /> },
          { path: "*", element: <Navigate to="/404" replace /> }
        ]
      }
    ]
  }
];

export function AppRoutes() {
  return useRoutes(routes);
}
