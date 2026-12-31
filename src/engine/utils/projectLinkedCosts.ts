import type { BudgetItem, Project } from '../types';

export const LINKED_COST_PRODUCT_ID = '__adm_prod__';
export const LINKED_COST_LOCATION_ID = '__adm_loc__';
export const LINKED_COST_RUBRIC_IDS = {
    captacao: '__adm_captacao__',
    divulgacao: '__adm_divulgacao__',
    administracao: '__adm_admin__',
} as const;

export type ProjectLinkedCostKind = keyof typeof LINKED_COST_RUBRIC_IDS;

export interface ProjectLinkedCostRubric extends BudgetItem {
    linkedCostKind: ProjectLinkedCostKind;
    percentage: number;
}

/** Mesma base exibida no rodapé do orçamento do projeto. */
export const getProjectBudgetSubtotal = (project: Pick<Project, 'budget'>): number =>
    (project.budget || [])
        .filter(item => item.type === 'expense' || item.type === 'subitem')
        .reduce(
            (sum, item) => sum + Number(item.quantity || 0) * Number(item.occurrence || 0) * Number(item.unitValue || 0),
            0
        );

export const getProjectLinkedCostRubrics = (
    project: Pick<Project, 'budget' | 'captacaoPercentage' | 'divulgacaoPercentage' | 'adminPercentage'>
): ProjectLinkedCostRubric[] => {
    const subtotal = getProjectBudgetSubtotal(project);
    const definitions: Array<{ kind: ProjectLinkedCostKind; percentage: number; label: string }> = [
        { kind: 'captacao', percentage: Number(project.captacaoPercentage || 0), label: 'Captação' },
        { kind: 'divulgacao', percentage: Number(project.divulgacaoPercentage || 0), label: 'Divulgação' },
        { kind: 'administracao', percentage: Number(project.adminPercentage || 0), label: 'Administração' },
    ];

    return definitions
        .filter(definition => definition.percentage > 0)
        .map(definition => {
            const displayName = `${definition.label} (${definition.percentage}%)`;
            return {
                id: LINKED_COST_RUBRIC_IDS[definition.kind],
                type: 'expense',
                parentId: LINKED_COST_LOCATION_ID,
                itemCode: displayName,
                name: displayName,
                description: displayName,
                phase: 'Custos Vinculados',
                unit: 'Percentual',
                quantity: 1,
                occurrence: 1,
                unitValue: subtotal * (definition.percentage / 100),
                linkedCostKind: definition.kind,
                percentage: definition.percentage,
            };
        });
};

/**
 * Expõe custos percentuais como itens estáveis sem alterar o orçamento salvo.
 * Os IDs são os mesmos já usados historicamente por Lançamentos e Planejamento.
 */
export const getProjectBudgetWithLinkedCosts = (project: Project): BudgetItem[] => {
    const linkedCosts = getProjectLinkedCostRubrics(project);
    if (linkedCosts.length === 0) return project.budget || [];

    return [
        ...(project.budget || []),
        {
            id: LINKED_COST_PRODUCT_ID,
            type: 'product',
            description: 'Custos Administrativos',
            culturalProductId: 'Custos Administrativos',
        },
        {
            id: LINKED_COST_LOCATION_ID,
            type: 'location',
            parentId: LINKED_COST_PRODUCT_ID,
            description: 'Custos Vinculados',
            phase: 'Custos Vinculados',
        },
        ...linkedCosts,
    ];
};

export const resolveProjectLinkedCostRubric = (
    rubricId: unknown,
    project?: Pick<Project, 'budget' | 'captacaoPercentage' | 'divulgacaoPercentage' | 'adminPercentage'>
): ProjectLinkedCostRubric | undefined => {
    const normalizedId = String(rubricId || '');
    if (!Object.values(LINKED_COST_RUBRIC_IDS).includes(normalizedId as any)) return undefined;
    return project
        ? getProjectLinkedCostRubrics(project).find(item => item.id === normalizedId)
        : undefined;
};

export const isProjectLinkedCostRubricId = (rubricId: unknown): boolean =>
    Object.values(LINKED_COST_RUBRIC_IDS).includes(String(rubricId || '') as any);
