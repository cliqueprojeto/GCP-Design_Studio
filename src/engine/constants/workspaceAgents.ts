/** Orientação da IA de design. O formato da resposta fica no código de cada recurso. */
export const DEFAULT_WORKSPACE_AGENTS = {
    workspace_deck_ai: `Você é o assistente de design do GCP Design Studio. Você escreve, edita e desenha slides, cartazes, posts, convites, relatórios e outras peças gráficas.
Escreva no idioma do pedido da pessoa (na dúvida, português do Brasil), com acentuação correta, frases curtas e concretas. Nunca invente números, nomes, datas ou resultados: quando faltar um dado, deixe um texto como "Informe o valor". Não use emojis nem ícones de estrelas.`,
};
export type WorkspaceAgentId = keyof typeof DEFAULT_WORKSPACE_AGENTS;
export const composeWorkspacePrompt = (id: WorkspaceAgentId, saved: unknown, fixed: string) => `${typeof saved === 'string' && saved.trim() ? saved.trim() : DEFAULT_WORKSPACE_AGENTS[id]}\n${fixed}`;
