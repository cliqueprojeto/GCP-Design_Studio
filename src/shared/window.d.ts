import type { StudioBridge } from './bridge';
declare global {
    interface Window { studio: StudioBridge }
}
export {};
