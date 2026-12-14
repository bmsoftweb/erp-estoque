import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar, { OPCOES_MENU } from '@/components/Sidebar';
import { TelaHeader } from '@/components/TelaHeader';
import { RodapeSistema } from '@/components/RodapeSistema';
import { AssistenteIA } from '@/components/AssistenteIA';

/**
 * Casca das telas logadas, como no Romaneio e no crmWeb: menu, cabeçalho e barra de status ficam aqui, uma vez só,
 * e não são refeitos ao trocar de opção. Cada tela desenha apenas o conteúdo; o título vem da rota.
 */

const TELAS: Record<string, { titulo: string; subtitulo: string; semCabecalho?: boolean }> = {
  '/dashboard': { titulo: 'Visão Geral', subtitulo: 'Resumo do estoque' },
  '/produtos': { titulo: 'Produtos', subtitulo: 'Produtos, variações e composição' },
  '/movimento': { titulo: 'Movimento de Estoque', subtitulo: 'Entradas, saídas e transferências de estoque' },
  '/precos': { titulo: 'Listas de preço', subtitulo: 'Preço por critério da venda, sempre sobre o preço base do produto' },
  '/categorias': { titulo: 'Categorias', subtitulo: 'Categorias de produtos, em árvore' },
  '/atributos': { titulo: 'Atributos', subtitulo: 'Atributos e valores das variações de produtos' },
  '/localizacoes': { titulo: 'Localizações', subtitulo: 'Locais de armazenagem do estoque' },
  '/unidades': { titulo: 'Unidades', subtitulo: 'Unidades de medida dos produtos' },
  '/marcas': { titulo: 'Marcas', subtitulo: 'Cadastro de marcas de produtos' },
  '/dados-fiscais': { titulo: 'Dados Fiscais', subtitulo: 'Tabelas oficiais de NCM, CEST e IBS/CBS (LC 214)' },
  '/chassi': { titulo: 'Chassi', subtitulo: 'Pesquisa pelo chassi do veículo' },
  '/users': { titulo: 'Usuários', subtitulo: 'Usuários com acesso ao sistema' },
  // Tela de exemplo: tem o próprio cabeçalho
  '/cad_sample': { titulo: 'Exemplo', subtitulo: '', semCabecalho: true },
};

/** O botão de recarregar do cabeçalho chama o que a tela ativa registrou */
const RefreshCtx = createContext<{ registrar: (fn: (() => void) | null) => void }>({ registrar: () => {} });

/** A tela registra como se recarrega (o botão só aparece nas que registram) */
export function useRefreshDaTela(fn: () => void) {
  const { registrar } = useContext(RefreshCtx);
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    registrar(() => ref.current());
    return () => registrar(null);
  }, [registrar]);
}

export const LayoutApp: React.FC = () => {
  const { pathname } = useLocation();
  const [empresa, setEmpresa] = useState<string | undefined>();
  const [nome, setNome] = useState('');
  // Opções liberadas pelo perfil (null = todas; undefined = ainda não carregou)
  const [opcoes, setOpcoes] = useState<string[] | null | undefined>();
  const [refresh, setRefresh] = useState<(() => void) | null>(null);
  // Assistente IA: 0 = fechado; cada clique no botão soma 1 (o painel volta a mostrar e foca o campo da mensagem)
  const [ia, setIa] = useState(0);
  // Assistente IA ligado e com chave no grupo (BM-Master, Configurações > Assistente IA)
  const [iaLigada, setIaLigada] = useState(false);
  const registrar = useCallback((fn: (() => void) | null) => setRefresh(() => fn), []);

  useEffect(() => {
    fetch('/api/user')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!u) return;
        setNome(u.userName || '');
        setEmpresa(u.empresaNome);
        setOpcoes(u.opcoes ?? null);
        setIaLigada(!!u.ia);
      })
      .catch(() => setOpcoes(null));
  }, []);

  // Opção do catálogo que o perfil não libera: vai para a primeira liberada (ou avisa que não há nenhuma)
  const opcao = OPCOES_MENU.find((h) => pathname.startsWith(h));
  const bloqueada = !!opcoes && !!opcao && !opcoes.includes(opcao);
  const primeira = opcoes ? OPCOES_MENU.find((h) => opcoes.includes(h)) : undefined;
  if (bloqueada && primeira) return <Navigate to={primeira} replace />;

  const tela = TELAS[pathname] ?? { titulo: '', subtitulo: '' };
  return (
    <RefreshCtx.Provider value={{ registrar }}>
      <div className="min-h-screen bg-elegant-bg font-sans text-elegant-text">
        <Sidebar userName={nome || 'Admin'} opcoes={opcoes} onIA={iaLigada ? () => setIa((n) => n + 1) : undefined} />
        <div className="lg:ml-[var(--larg-menu)] h-screen flex flex-col min-w-0 overflow-hidden">
          {!tela.semCabecalho && <TelaHeader titulo={tela.titulo} subtitulo={tela.subtitulo} empresaNome={empresa} onRefresh={refresh ?? undefined} />}
          <div className="flex-1 min-h-0 flex flex-col">
            {bloqueada ? (
              <div className="p-8 text-sm text-stone-500">Nenhuma opção deste módulo liberada para o seu perfil.</div>
            ) : opcoes === undefined && opcao ? null : (
              <Outlet />
            )}
          </div>
          <RodapeSistema />
        </div>
      </div>
      {/* Fica montado ao trocar de tela: a conversa continua (o assistente abre outras opções do menu) */}
      {ia > 0 && <AssistenteIA abertura={ia} onFechar={() => setIa(0)} />}
    </RefreshCtx.Provider>
  );
};
