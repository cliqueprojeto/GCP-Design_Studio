/** Preferências em um arquivo JSON legível. As chaves de IA ficam seladas pelo cofre do sistema. */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiProvider, Settings } from '../shared/bridge';

export interface Stored extends Settings { ai: { provider: AiProvider; models: Partial<Record<AiProvider, string>>; baseUrls: Partial<Record<AiProvider, string>>; keys: Partial<Record<AiProvider, string>> }; connectorToken?: string; connectorPort?: number; /** Arquivos e pastas que a pessoa escolheu ou autorizou nos links. */ linkPaths?: string[]; bounds?: { x?: number; y?: number; width: number; height: number; maximized?: boolean } }
export const DEFAULTS: Stored = { language: 'auto', theme: '', followSystem: true, name: '', welcomed: false, newsSeen: '', connector: false, update: { frequency: 'daily' }, ai: { provider: 'gemini', models: {}, baseUrls: {}, keys: {} } };

export class SettingsFile {
    value: Stored; private file: string;
    constructor(folder: string) {
        this.file = join(folder, 'preferencias.json');
        let saved: Partial<Stored> = {}; try { saved = JSON.parse(readFileSync(this.file, 'utf8')); } catch { /* primeira vez, ou arquivo danificado: valem os padrões */ }
        this.value = { ...DEFAULTS, ...saved, update: { ...DEFAULTS.update, ...saved.update }, ai: { ...DEFAULTS.ai, ...saved.ai } };
    }
    set(patch: Partial<Stored>) { this.value = { ...this.value, ...patch }; const temp = `${this.file}.novo`; writeFileSync(temp, JSON.stringify(this.value, null, 2), { mode: 0o600 }); renameSync(temp, this.file); }
}
