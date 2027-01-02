/** Ponte entre a janela e o processo principal. A janela só chama os canais desta lista. */
export const CHANNELS = [
    'db:get', 'db:list', 'db:write', 'media:save',
    'ai:invoke', 'ai:voice', 'ai:settings', 'ai:save', 'ai:models', 'ai:test',
    'connector:status', 'connector:toggle', 'connector:claude-desktop', 'connector:claude-code', 'connector:renew',
    'app:info', 'app:settings', 'app:save', 'app:open-external', 'app:copy', 'app:reveal', 'app:data-folder', 'app:backup', 'app:restore',
    'file:open', 'file:export', 'file:pending',
    'link:pick', 'link:keep', 'link:open', 'link:check',
    'update:status', 'update:check', 'update:install',
    'ready',
] as const;
export type Channel = typeof CHANNELS[number];
export const EVENTS = ['db:changed', 'db:reset', 'file:opened', 'deck:open', 'menu', 'download:done', 'update:found', 'update:progress', 'room:read', 'room:commit', 'room:render', 'theme:system'] as const;
export type StudioEvent = typeof EVENTS[number];

export type Where = [field: string, op: '==', value: string | number | boolean];
export interface ListRequest { col: string; where?: Where[]; order?: [field: string, dir: 'asc' | 'desc'][]; limit?: number }
export type WriteOp = { type: 'set'; col: string; id: string; data: Record<string, unknown>; merge?: boolean } | { type: 'update'; col: string; id: string; data: Record<string, unknown> } | { type: 'delete'; col: string; id: string };
export interface Row { id: string; data: Record<string, unknown> }
export interface Change { col: string; id: string; data: Record<string, unknown> | null }
/** Marca "apague este campo", equivalente ao deleteField do Firestore. */
export const DELETE_MARK = '__gcpds_delete__';

export type AiProvider = 'gemini' | 'anthropic' | 'openai' | 'openrouter' | 'groq' | 'mistral' | 'deepseek' | 'ollama' | 'lmstudio' | 'custom';
export interface AiSettings { provider: AiProvider; model: string; baseUrl: string; hasKey: Partial<Record<AiProvider, boolean>>; ready: boolean }
export interface AiModel { id: string; label: string }
export interface AiRequest { systemInstruction?: string; contents: { role?: string; parts: Record<string, unknown>[] }[]; generationConfig?: Record<string, unknown> }

/** Texto para ler em voz alta. `sample`: frase fixa, para conhecer a voz. */
export interface VoiceRequest { text: string; voice: string; manner?: string; sample?: boolean }

export type Language = 'pt' | 'en' | 'es';
export interface Settings { language: Language | 'auto'; theme: string; followSystem: boolean; name: string; welcomed: boolean; newsSeen: string; connector: boolean; update: { frequency: 'startup' | 'daily' | 'weekly' | 'monthly' | 'never'; lastCheck?: number } }
export interface AppInfo { version: string; platform: string; arch: string; locale: string; systemDark: boolean; dataFolder: string; repository: string; packaged: boolean }
export interface UpdateInfo { version: string; current: string; notes: string; published: string; size: number; assetName: string; assetUrl: string; sha256?: string; manual?: boolean }
export interface ConnectorStatus { /** Arquivo onde o Claude Desktop procura os conectores. */ configFile: string; on: boolean; running: boolean; url: string; port: number; command: string; args: string[]; env: Record<string, string>; /** `simple`: registrado sem a extensão, por isso sem ícone na lista do Claude. */ claudeDesktop: 'connected' | 'simple' | 'found' | 'missing'; claudeCode: 'connected' | 'found' | 'missing'; error?: string }

/** Arquivo ou pasta deste computador, escolhido para um link. */
export interface LocalTarget { path: string; name: string; folder: boolean; size: number }

export interface StudioBridge {
    invoke<T = any>(channel: Channel, ...args: unknown[]): Promise<T>;
    on(event: StudioEvent, listener: (payload: any) => void): () => void;
    reply(id: string, payload: unknown): void;
    pathOf(file: File): string;
}
