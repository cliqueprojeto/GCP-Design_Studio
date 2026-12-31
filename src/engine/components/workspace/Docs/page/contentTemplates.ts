/**
 * Modelos prontos para inserir com "/" (grupo Modelos) em qualquer editor: Docs, Páginas dos Quadros e cartões.
 * São HTML puro com blocos do editor (destaques, listas de tarefas e tabelas). Sem React: reaproveitáveis na API.
 */
export interface ContentTemplate {
    id: string;
    title: string;
    description: string;
    emoji: string;
    keywords: string;
    build: (ctx: { today: string; author?: string }) => string;
}

const tasks = (items: string[]) => `<ul data-type="taskList">${items.map(t => `<li data-type="taskItem" data-checked="false"><p>${t}</p></li>`).join('')}</ul>`;
const callout = (emoji: string, color: string, html: string) => `<div data-type="callout" data-emoji="${emoji}" data-color="${color}"><div class="gcp-callout-body">${html}</div></div>`;
const table = (head: string[], rows: string[][]) => `<table><tr>${head.map(h => `<th><p>${h}</p></th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td><p>${c}</p></td>`).join('')}</tr>`).join('')}</table>`;

export const CONTENT_TEMPLATES: ContentTemplate[] = [
    {
        id: 'meeting', title: 'Ata de reunião', description: 'Pauta, notas, decisões e encaminhamentos', emoji: '📝', keywords: 'ata reuniao pauta encaminhamentos decisoes',
        build: ({ today }) => `<h2>📝 Ata de reunião</h2>${callout('📅', 'blue', `<p><strong>Data:</strong> ${today} · <strong>Local/link:</strong> </p>`)}<h3>👥 Participantes</h3><ul><li><p></p></li></ul><h3>🎯 Pauta</h3><ol><li><p></p></li></ol><h3>✍️ Notas e decisões</h3><ul><li><p></p></li></ul><h3>🚀 Encaminhamentos</h3>${table(['O quê', 'Quem', 'Até quando'], [['', '', ''], ['', '', '']])}`,
    },
    {
        id: 'weekly', title: 'Planejamento semanal', description: 'Metas, prioridades e checklist da semana', emoji: '📆', keywords: 'planejamento semanal semana metas prioridades',
        build: ({ today }) => `<h2>📆 Planejamento semanal</h2><p><em>Semana de ${today}</em></p><h3>🎯 Metas</h3>${tasks(['', ''])}<h3>📌 Prioridades e prazos</h3>${table(['Dia', 'Entrega', 'Responsável'], [['Segunda', '', ''], ['Quarta', '', ''], ['Sexta', '', '']])}<h3>⏮️ O que ficou da semana passada</h3><ul><li><p></p></li></ul>`,
    },
    {
        id: 'brief', title: 'Briefing de edital/projeto', description: 'Edital, prazos, objetivo, documentos e responsáveis', emoji: '🚀', keywords: 'briefing edital projeto lei incentivo inscricao',
        build: () => `<h2>🚀 Briefing do edital/projeto</h2>${callout('🏛️', 'violet', '<p><strong>Edital / financiador:</strong> </p><p><strong>Valor máximo:</strong> R$ · <strong>Contrapartidas:</strong> </p>')}<h3>🗓️ Prazos-chave</h3>${table(['Etapa', 'Data'], [['Inscrição', ''], ['Resultado preliminar', ''], ['Recursos', ''], ['Execução', ''], ['Prestação de contas', '']])}<h3>🎯 Objetivo e público</h3><ul><li><p>Objetivo geral: </p></li><li><p>Público-alvo e alcance: </p></li></ul><h3>📎 Documentos exigidos</h3>${tasks(['Certidões negativas', 'Portfólio', 'Orçamento', 'Cartas de anuência'])}`,
    },
    {
        id: 'accountability', title: 'Checklist de prestação de contas', description: 'Tudo o que precisa ser comprovado', emoji: '🧾', keywords: 'prestacao contas checklist comprovacao notas fiscais',
        build: () => `<h2>🧾 Checklist de prestação de contas</h2>${tasks(['Relatório de execução do objeto', 'Relatório financeiro e extratos bancários', 'Notas fiscais e recibos', 'Comprovação de contrapartidas', 'Registros (fotos, vídeos, listas de presença, clipping)', 'Aplicação correta das logomarcas', 'Devolução de saldo, se houver'])}${callout('⚠️', 'amber', '<p>Anote aqui pendências, responsáveis e prazos.</p>')}`,
    },
    {
        id: 'event', title: 'Roteiro de evento', description: 'Cronograma do dia, equipe, checklist e contatos', emoji: '🎭', keywords: 'roteiro evento producao espetaculo show cronograma dia',
        build: ({ today }) => `<h2>🎭 Roteiro do evento</h2>${callout('📍', 'blue', `<p><strong>Data:</strong> ${today} · <strong>Local:</strong> · <strong>Público previsto:</strong> </p>`)}<h3>⏱️ Cronograma do dia</h3>${table(['Horário', 'Atividade', 'Responsável', 'Observações'], [['08:00', 'Montagem', '', ''], ['14:00', 'Passagem de som', '', ''], ['19:00', 'Abertura do público', '', ''], ['20:00', 'Início', '', '']])}<h3>✅ Checklist de produção</h3>${tasks(['Alvará e licenças', 'Som e luz', 'Acessibilidade (Libras, audiodescrição)', 'Camarim e alimentação', 'Segurança e brigada', 'Registro (foto e vídeo)'])}<h3>📞 Contatos</h3>${table(['Nome', 'Função', 'Telefone'], [['', '', ''], ['', '', '']])}`,
    },
    {
        id: 'report', title: 'Relatório de atividades', description: 'Período, ações realizadas, resultados e próximos passos', emoji: '📊', keywords: 'relatorio atividades resultados metas indicadores',
        build: ({ today }) => `<h2>📊 Relatório de atividades</h2><p><em>Período: até ${today}</em></p><h3>✅ Ações realizadas</h3>${table(['Ação', 'Data', 'Público', 'Status'], [['', '', '', 'Concluída'], ['', '', '', 'Em andamento']])}<h3>🎯 Metas e indicadores</h3>${table(['Meta', 'Previsto', 'Realizado'], [['', '', ''], ['', '', '']])}<h3>📌 Próximos passos</h3>${tasks(['', ''])}`,
    },
    {
        id: 'communication', title: 'Plano de comunicação', description: 'Objetivo, canais, calendário de posts e responsáveis', emoji: '📣', keywords: 'plano comunicacao divulgacao redes sociais marketing posts',
        build: () => `<h2>📣 Plano de comunicação</h2>${callout('🎯', 'green', '<p><strong>Objetivo:</strong> </p><p><strong>Público:</strong> </p>')}<h3>📱 Canais</h3>${table(['Canal', 'Frequência', 'Responsável'], [['Instagram', '', ''], ['Site', '', ''], ['Imprensa', '', '']])}<h3>🗓️ Calendário</h3>${table(['Data', 'Peça', 'Canal', 'Status'], [['', '', '', 'Planejado'], ['', '', '', 'Planejado']])}<h3>🏷️ Marcas e créditos obrigatórios</h3>${tasks(['Logomarcas dos patrocinadores', 'Créditos da lei de incentivo'])}`,
    },
    {
        id: 'risks', title: 'Matriz de riscos', description: 'Risco, probabilidade, impacto e plano de ação', emoji: '🛡️', keywords: 'matriz riscos probabilidade impacto mitigacao',
        build: () => `<h2>🛡️ Matriz de riscos</h2>${table(['Risco', 'Probabilidade', 'Impacto', 'Ação de mitigação', 'Responsável'], [['', 'Média', 'Alto', '', ''], ['', 'Baixa', 'Médio', '', '']])}${callout('💡', 'amber', '<p>Revise a matriz a cada etapa do projeto.</p>')}`,
    },
    {
        id: 'status', title: 'Status do projeto', description: 'Semáforo, entregas, riscos e pedidos de ajuda', emoji: '🚦', keywords: 'status projeto semaforo andamento entregas',
        build: ({ today, author }) => `<h2>🚦 Status do projeto</h2><p><em>Atualizado em ${today}${author ? ` por ${author}` : ''}</em></p>${callout('🟢', 'green', '<p><strong>No prazo</strong> — descreva o andamento geral.</p>')}<h3>📦 Entregas</h3>${table(['Entrega', 'Prazo', 'Situação'], [['', '', '🟢 No prazo'], ['', '', '🟡 Atenção'], ['', '', '🔴 Atrasada']])}<h3>🚧 Riscos e bloqueios</h3><ul><li><p></p></li></ul><h3>🙋 Precisamos de</h3><ul><li><p></p></li></ul>`,
    },
    {
        id: 'retro', title: 'Retrospectiva', description: 'O que foi bem, o que melhorar e ações', emoji: '🔁', keywords: 'retrospectiva licoes aprendidas melhoria avaliacao',
        build: () => `<h2>🔁 Retrospectiva</h2><h3>👍 O que foi bem</h3><ul><li><p></p></li></ul><h3>🔧 O que melhorar</h3><ul><li><p></p></li></ul><h3>🚀 Ações</h3>${tasks(['', ''])}`,
    },
    {
        id: 'hiring', title: 'Contratação de serviço', description: 'Escopo, orçamentos, documentos e pagamento', emoji: '🤝', keywords: 'contratacao servico fornecedor orcamento cotacao termo referencia',
        build: () => `<h2>🤝 Contratação de serviço</h2>${callout('📄', 'blue', '<p><strong>Serviço:</strong> · <strong>Rubrica:</strong> </p>')}<h3>🔎 Cotações</h3>${table(['Fornecedor', 'CNPJ', 'Valor', 'Prazo'], [['', '', 'R$ ', ''], ['', '', 'R$ ', ''], ['', '', 'R$ ', '']])}<h3>📎 Documentos</h3>${tasks(['Contrato assinado', 'Nota fiscal', 'Comprovante de pagamento', 'Certidões do fornecedor'])}`,
    },
    {
        id: 'links', title: 'Links rápidos', description: 'Pastas, edital, planilhas e canais', emoji: '🔗', keywords: 'links rapidos atalhos pastas',
        build: () => `<h2>🔗 Links rápidos</h2><ul><li><p>Pasta de documentos: </p></li><li><p>Edital: </p></li><li><p>Planilha de orçamento: </p></li><li><p>Canal da equipe: </p></li></ul>`,
    },
];
