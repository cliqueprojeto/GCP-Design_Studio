import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { CHANNELS, EVENTS, type Channel, type StudioBridge, type StudioEvent } from '../shared/bridge';

const bridge: StudioBridge = {
    invoke: (channel: Channel, ...args) => (CHANNELS.includes(channel) ? ipcRenderer.invoke(channel, ...args) : Promise.reject(new Error('Canal desconhecido.'))),
    on: (event: StudioEvent, listener) => { if (!EVENTS.includes(event)) return () => undefined; const run = (_e: unknown, payload: unknown) => listener(payload); ipcRenderer.on(event, run); return () => { ipcRenderer.removeListener(event, run); }; },
    reply: (id, payload) => ipcRenderer.send('reply', id, payload),
    pathOf: file => webUtils.getPathForFile(file),
};
contextBridge.exposeInMainWorld('studio', bridge);
