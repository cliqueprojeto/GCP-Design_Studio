/**
 * Histórico de versões das apresentações, na mesma coleção e com as mesmas regras do histórico dos Docs.
 * Cada versão são dois registros: um leve, que monta a lista, e outro com os slides, lido só quando a pessoa abre a versão.
 */
import { collection, doc, getDoc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { db } from '../../../../firebase/config';
import type { TeamMember } from '../../../../types';
import { PRIVATE_DOCS } from '../../Docs/page/privateDocs';
import { readCanvas } from './convert';
import { framesOf } from './geometry';
import type { CanvasData } from './types';

export type DeckVersionReason = 'auto' | 'manual' | 'before-restore';
export interface DeckVersion { id: string; title: string; reason: DeckVersionReason; name?: string; createdAt: string; createdBy: string; createdByName: string; /** Quem mais estava com a apresentação aberta. */ others?: string[]; changes: string[]; slideCount: number; ownerId?: string; via?: string }
export const REASON_LABEL: Record<DeckVersionReason, string> = { auto: 'Automática', manual: 'Guardada por você', 'before-restore': 'Antes de uma recuperação' };
/** Intervalo mínimo entre versões automáticas. */
export const VERSION_EVERY = 10 * 60_000;
const MAX = 256_000_000;
const versionsOf = (deckId: string, ownerId?: string) => (ownerId ? collection(db, PRIVATE_DOCS, deckId, 'versions') : collection(db, 'workspace_doc_versions'));
const bodyId = (deckId: string) => `slides:${deckId}`;

export const saveDeckVersion = async (input: { deckId: string; ownerId?: string; institutionId: string; title: string; data: CanvasData; reason: DeckVersionReason; name?: string; changes: string[]; others?: string[]; user: TeamMember }): Promise<boolean> => {
    const { recordings: _kept, ...data } = input.data, canvas = JSON.stringify(data);
    if (!input.institutionId || new Blob([canvas]).size > MAX) return false;
    const place = versionsOf(input.deckId, input.ownerId), light = doc(place), heavy = doc(place, `${light.id}_slides`), batch = writeBatch(db);
    const base = { institutionId: input.institutionId, createdAt: new Date().toISOString(), createdBy: input.user.id, createdByName: input.user.name || '', ...(input.ownerId ? { ownerId: input.ownerId } : {}) };
    batch.set(light, { ...base, docId: input.deckId, kind: 'deck', title: input.title || '', reason: input.reason, changes: input.changes.slice(0, 20), slideCount: framesOf(data.nodes).length, ...(input.name ? { name: input.name.slice(0, 80) } : {}), ...(input.others?.length ? { others: input.others.slice(0, 10) } : {}) });
    batch.set(heavy, { ...base, docId: bodyId(input.deckId), canvas });
    await batch.commit();
    return true;
};
/** Da mais recente para a mais antiga. Filtros só de igualdade: dispensa índice. */
export const listDeckVersions = async (deckId: string, institutionId: string, ownerId?: string): Promise<DeckVersion[]> => {
    const snap = await getDocs(query(versionsOf(deckId, ownerId), where(ownerId ? 'ownerId' : 'institutionId', '==', ownerId || institutionId), where('docId', '==', deckId)));
    return snap.docs.map(item => ({ changes: [], ...(item.data() as Omit<DeckVersion, 'id'>), id: item.id }) as DeckVersion).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};
export const readDeckVersion = async (deckId: string, versionId: string, ownerId?: string): Promise<CanvasData | null> => readCanvas((await getDoc(doc(versionsOf(deckId, ownerId), `${versionId}_slides`))).data()?.canvas);
