import React from 'react';
export const Switch: React.FC<{ on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }> = ({ on, label, disabled, onChange }) => <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />;
export const Line: React.FC<{ title: string; detail?: React.ReactNode; children?: React.ReactNode }> = ({ title, detail, children }) => <div className="line"><div><h3>{title}</h3>{detail && <p>{detail}</p>}</div>{children}</div>;
export const Card: React.FC<{ icon: React.ElementType; title: string; aside?: React.ReactNode; children?: React.ReactNode }> = ({ icon: Icon, title, aside, children }) => <section className="card"><div className="head"><Icon aria-hidden /><h2 className="grow">{title}</h2>{aside}</div>{children}</section>;
export const size = (bytes: number) => `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} MB`;
/** Resposta dos canais que podem falhar com uma explicação para a pessoa. */
export const ask = async <T,>(channel: Parameters<typeof window.studio.invoke>[0], ...args: unknown[]): Promise<T> => { const out = await window.studio.invoke<{ value?: T; error?: string }>(channel, ...args); if (out.error) throw new Error(out.error); return out.value as T; };
