import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { composeWorkspacePrompt, type WorkspaceAgentId } from '../constants/workspaceAgents';

/** Instruções da IA: as da pessoa (Configurações › IA) ou as do aplicativo. */
export const workspacePrompt = async (id: WorkspaceAgentId, fixed: string): Promise<string> => {
    const saved = await getDoc(doc(db, 'agent_prompts', id)).then(s => s.data()?.systemInstruction, () => undefined);
    return composeWorkspacePrompt(id, saved, fixed);
};
