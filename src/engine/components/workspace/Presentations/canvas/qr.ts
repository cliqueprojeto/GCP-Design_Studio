/** QR Code vetorial: conteúdo para cada propósito, estilos de ponto, cores, logomarca e chamada. */
import qrcode from 'qrcode-generator';
import { buildStaticPixPayload, type PixKeyType } from '../../../../utils/pixQrCode';
import { contrast, isHex } from './palette';
import type { NodeQr } from './types';

export type QrType = NodeQr['type'];
type Fields = Record<string, string>;
export interface QrField { key: string; label: string; hint?: string; long?: boolean; options?: [string, string][]; kind?: 'date' }
/** Mesmos nomes de campo do gerador de Utilitários, para abrir o que foi salvo lá. */
export const QR_TYPES: { id: QrType; label: string; call: string; fields: QrField[] }[] = [
    { id: 'link', label: 'Link', call: 'Acesse aqui', fields: [{ key: 'linkUrl', label: 'Endereço', hint: 'https://…' }] },
    { id: 'whatsapp', label: 'WhatsApp', call: 'Fale conosco', fields: [{ key: 'whatsappPhone', label: 'WhatsApp com DDD', hint: '(31) 90000-0000' }, { key: 'whatsappMessage', label: 'Mensagem pronta (opcional)', long: true }] },
    { id: 'pix', label: 'Pix', call: 'Contribua com Pix', fields: [{ key: 'keyType', label: 'Tipo de chave', options: [['email', 'E-mail'], ['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['telefone', 'Telefone'], ['aleatoria', 'Aleatória']] }, { key: 'key', label: 'Chave Pix' }, { key: 'receiverName', label: 'Nome de quem recebe' }, { key: 'receiverCity', label: 'Cidade' }, { key: 'amount', label: 'Valor (opcional)', hint: '0,00' }, { key: 'description', label: 'Descrição (opcional)' }] },
    { id: 'wifi', label: 'Wi-Fi', call: 'Conecte-se ao Wi-Fi', fields: [{ key: 'wifiSsid', label: 'Nome da rede' }, { key: 'wifiPassword', label: 'Senha' }, { key: 'wifiSecurity', label: 'Segurança', options: [['WPA', 'WPA ou WPA2'], ['WEP', 'WEP'], ['nopass', 'Sem senha']] }] },
    { id: 'place', label: 'Local', call: 'Como chegar', fields: [{ key: 'placeAddress', label: 'Endereço ou nome do lugar', hint: 'Rua, número, cidade' }] },
    { id: 'event', label: 'Evento', call: 'Salve na agenda', fields: [{ key: 'eventTitle', label: 'Nome do evento' }, { key: 'eventStart', label: 'Início', kind: 'date' }, { key: 'eventEnd', label: 'Fim (opcional)', kind: 'date' }, { key: 'eventPlace', label: 'Local (opcional)' }] },
    { id: 'vcard', label: 'Contato', call: 'Salve o contato', fields: [{ key: 'vcardName', label: 'Nome' }, { key: 'vcardOrg', label: 'Organização' }, { key: 'vcardPhone', label: 'Telefone com DDD' }, { key: 'vcardEmail', label: 'E-mail' }, { key: 'vcardUrl', label: 'Site' }] },
    { id: 'email', label: 'E-mail', call: 'Escreva para nós', fields: [{ key: 'emailAddress', label: 'E-mail' }, { key: 'emailSubject', label: 'Assunto (opcional)' }, { key: 'emailBody', label: 'Mensagem (opcional)', long: true }] },
    { id: 'phone', label: 'Telefone', call: 'Ligue agora', fields: [{ key: 'phoneNumber', label: 'Telefone com DDD' }] },
    { id: 'sms', label: 'SMS', call: 'Envie um SMS', fields: [{ key: 'smsPhone', label: 'Telefone com DDD' }, { key: 'smsMessage', label: 'Mensagem (opcional)', long: true }] },
    { id: 'text', label: 'Texto', call: 'Leia aqui', fields: [{ key: 'textValue', label: 'Texto', long: true }] },
];
const digits = (v = '') => v.replace(/\D/g, ''), full = (v = '') => { const d = digits(v); return d.length > 11 && d.startsWith('55') ? d : `55${d}`; }, phoneOk = (v = '') => { const d = digits(v); return d.length === 10 || d.length === 11 || (d.startsWith('55') && (d.length === 12 || d.length === 13)); };
const mailOk = (v = '') => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), wifi = (v = '') => v.replace(/([\\;,:"])/g, '\\$1'), card = (v = '') => v.trim().replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
/** Horário de Brasília → UTC, no formato de agenda. */
const stamp = (v: string) => { const date = new Date(`${v.length === 16 ? `${v}:00` : v}-03:00`); return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace(/[-:]|\.\d{3}/g, ''); };
export const qrPayload = (type: QrType, f: Fields): { data: string; error?: string; /** Endereço para o elemento também ser clicável na apresentação. */ url?: string } => {
    const need = (error: string) => ({ data: '', error }), t = (key: string) => (f[key] || '').trim();
    switch (type) {
        case 'link': { if (!t('linkUrl')) return need('Informe o endereço.'); const url = /^[a-z][a-z\d+.-]*:/i.test(t('linkUrl')) ? t('linkUrl') : `https://${t('linkUrl')}`; if (/\s/.test(url) || !/^(https?:\/\/[^/]+\.[^/]+|https?:\/\/localhost|mailto:|tel:)/i.test(url)) return need('Confira o endereço.'); return { data: url, url }; }
        case 'whatsapp': { if (!phoneOk(f.whatsappPhone)) return need('Informe o número com DDD.'); const url = `https://wa.me/${full(f.whatsappPhone)}${t('whatsappMessage') ? `?text=${encodeURIComponent(t('whatsappMessage'))}` : ''}`; return { data: url, url }; }
        case 'pix': { const out = buildStaticPixPayload({ keyType: (f.keyType || 'email') as PixKeyType, key: f.key || '', receiverName: f.receiverName || '', receiverCity: f.receiverCity || 'BRASIL', amount: f.amount || '', description: f.description || '', txid: f.txid || '' }); return out.error || !out.payload ? need(out.error || 'Informe a chave Pix.') : { data: out.payload }; }
        case 'wifi': return t('wifiSsid') ? { data: `WIFI:T:${f.wifiSecurity || 'WPA'};S:${wifi(f.wifiSsid)};P:${f.wifiSecurity === 'nopass' ? '' : wifi(f.wifiPassword)};H:${f.wifiHidden === 'true' ? 'true' : 'false'};;` } : need('Informe o nome da rede.');
        case 'place': { if (!t('placeAddress')) return need('Informe o lugar.'); const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t('placeAddress'))}`; return { data: url, url }; }
        case 'event': { const start = f.eventStart && stamp(f.eventStart), end = f.eventEnd && stamp(f.eventEnd); if (!t('eventTitle') || !start) return need('Informe o nome e o início.'); if (end && end <= start) return need('O fim precisa ser depois do início.'); return { data: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `SUMMARY:${card(f.eventTitle)}`, `DTSTART:${start}`, end && `DTEND:${end}`, t('eventPlace') && `LOCATION:${card(f.eventPlace)}`, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\n') }; }
        case 'vcard': if (!t('vcardName')) return need('Informe o nome.'); if (t('vcardPhone') && !phoneOk(f.vcardPhone)) return need('Confira o telefone, com DDD.'); return { data: ['BEGIN:VCARD', 'VERSION:3.0', `N:${card(f.vcardName)}`, `FN:${card(f.vcardName)}`, t('vcardOrg') && `ORG:${card(f.vcardOrg)}`, t('vcardPhone') && `TEL:+${full(f.vcardPhone)}`, t('vcardEmail') && `EMAIL:${t('vcardEmail')}`, t('vcardUrl') && `URL:${t('vcardUrl')}`, t('vcardAddress') && `ADR:;;${card(f.vcardAddress)}`, t('vcardNote') && `NOTE:${card(f.vcardNote)}`, 'END:VCARD'].filter(Boolean).join('\n') };
        case 'email': { if (!mailOk(f.emailAddress)) return need('Informe um e-mail válido.'); const q = [['subject', t('emailSubject')], ['body', t('emailBody')]].filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'); return { data: `mailto:${t('emailAddress')}${q ? `?${q}` : ''}` }; }
        case 'phone': return phoneOk(f.phoneNumber) ? { data: `tel:+${full(f.phoneNumber)}` } : need('Informe o telefone com DDD.');
        case 'sms': return phoneOk(f.smsPhone) ? { data: `SMSTO:+${full(f.smsPhone)}:${t('smsMessage')}` } : need('Informe o telefone com DDD.');
        default: return t('textValue') ? { data: f.textValue } : need('Escreva o texto.');
    }
};

const grids = new Map<string, boolean[][]>();
/** Grade de pontos. Com logomarca, usa a correção de erros máxima. */
export const qrGrid = (data: string, logo: boolean): boolean[][] => {
    const key = `${logo ? 1 : 0}${data}`, known = grids.get(key); if (known) return known;
    let bytes = ''; new TextEncoder().encode(data || ' ').forEach(b => { bytes += String.fromCharCode(b); });
    for (const level of logo ? (['H', 'Q'] as const) : (['M', 'L'] as const)) {
        try { const qr = qrcode(0, level); qr.addData(bytes, 'Byte'); qr.make(); const n = qr.getModuleCount(), grid = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => qr.isDark(r, c))); if (grids.size > 60) grids.clear(); grids.set(key, grid); return grid; } catch { /* não coube: tenta com menos correção */ }
    }
    throw new Error('QR_GRANDE');
};
export const DOTS: [NodeQr['dot'], string][] = [['rounded', 'Suave'], ['dots', 'Pontos'], ['square', 'Quadrado'], ['classy', 'Folha'], ['bars', 'Barras'], ['diamond', 'Losango']];
export const EYES: [NodeQr['eye'], string][] = [['rounded', 'Suave'], ['circle', 'Círculo'], ['square', 'Quadrado'], ['leaf', 'Folha']];
export const QR_FRAMES: [NodeQr['frame'], string][] = [['none', 'Sem moldura'], ['card', 'Cartão'], ['bottom', 'Chamada embaixo'], ['top', 'Chamada no alto'], ['bubble', 'Balão'], ['corners', 'Mira']];
const f2 = (v: number) => Math.round(v * 100) / 100;
/** Retângulo com cada canto no próprio raio: alto-esquerda, alto-direita, baixo-direita, baixo-esquerda. */
const soft = (x: number, y: number, w: number, h: number, [a, b, c, d]: number[]) => `M${f2(x + a)} ${f2(y)}H${f2(x + w - b)}${b ? `Q${f2(x + w)} ${f2(y)} ${f2(x + w)} ${f2(y + b)}` : ''}V${f2(y + h - c)}${c ? `Q${f2(x + w)} ${f2(y + h)} ${f2(x + w - c)} ${f2(y + h)}` : ''}H${f2(x + d)}${d ? `Q${f2(x)} ${f2(y + h)} ${f2(x)} ${f2(y + h - d)}` : ''}V${f2(y + a)}${a ? `Q${f2(x)} ${f2(y)} ${f2(x + a)} ${f2(y)}` : ''}Z`;
const circle = (cx: number, cy: number, r: number) => `M${f2(cx - r)} ${f2(cy)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(r * 2)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-r * 2)} 0Z`;
/** Traçados dos pontos e dos três cantos, dentro de um quadrado. */
export const qrPaths = (qr: NodeQr, x0: number, y0: number, size: number): { dots: string; eyes: string; hole: number } => {
    const logo = Boolean(qr.logo), grid = qrGrid(qr.data, logo), n = grid.length, s = size / n, hole = logo ? Math.max(5, Math.round(n * 0.22)) | 1 : 0, from = (n - hole) / 2, inEye = (r: number, c: number) => (r < 7 && (c < 7 || c >= n - 7)) || (r >= n - 7 && c < 7), inHole = (r: number, c: number) => hole > 0 && r >= from && r < from + hole && c >= from && c < from + hole;
    const on = (r: number, c: number) => Boolean(grid[r]?.[c]) && !inEye(r, c) && !inHole(r, c), out: string[] = [];
    grid.forEach((row, r) => row.forEach((_, c) => {
        if (!on(r, c)) return; const x = x0 + c * s, y = y0 + r * s, e = s * 0.02;
        if (qr.dot === 'dots') out.push(circle(x + s / 2, y + s / 2, s * 0.44));
        else if (qr.dot === 'diamond') out.push(`M${f2(x + s / 2)} ${f2(y - e)}L${f2(x + s + e)} ${f2(y + s / 2)}L${f2(x + s / 2)} ${f2(y + s + e)}L${f2(x - e)} ${f2(y + s / 2)}Z`);
        else if (qr.dot === 'bars') { if (on(r - 1, c)) return; let len = 1; while (on(r + len, c)) len++; const w = s * 0.82, k = w / 2; out.push(soft(x + (s - w) / 2, y + s * 0.05, w, s * len - s * 0.1, [k, k, k, k])); }
        else if (qr.dot === 'square') { if (on(r, c - 1)) return; let len = 1; while (on(r, c + len)) len++; out.push(soft(x, y - e, s * len, s + e * 2, [0, 0, 0, 0])); }
        else { const t = on(r - 1, c), b = on(r + 1, c), l = on(r, c - 1), g = on(r, c + 1), k = s * 0.5, classy = qr.dot === 'classy'; out.push(soft(x - e, y - e, s + e * 2, s + e * 2, [!t && !l ? k : 0, !classy && !t && !g ? k : 0, !b && !g ? k : 0, !classy && !b && !l ? k : 0])); }
    }));
    const eye = (r: number, c: number) => { const x = x0 + c * s, y = y0 + r * s, ring = (d: number, w: number, k: number) => (qr.eye === 'circle' ? circle(x + s * 3.5, y + s * 3.5, w / 2) : soft(x + d, y + d, w, w, qr.eye === 'square' ? [0, 0, 0, 0] : qr.eye === 'leaf' ? [k, 0, k, 0] : [k, k, k, k])); return ring(0, s * 7, s * 2.2) + ring(s, s * 5, s * 1.4) + ring(s * 2, s * 3, s * 1); };
    return { dots: out.join(''), eyes: eye(0, 0) + eye(0, n - 7) + eye(n - 7, 0), hole: hole * s };
};
/** Altura sobre a largura, conforme a moldura. */
export const qrRatio = (frame: NodeQr['frame']) => (frame === 'bottom' || frame === 'top' ? 1.2 : frame === 'bubble' ? 1.26 : 1);
/** Leitores precisam de contraste e de pontos mais escuros que o fundo. */
export const qrWarning = (color: string, color2: string | undefined, bg: string | undefined, behind: string): string | null => {
    const ground = bg && isHex(bg) ? bg : behind, list = [color, color2].filter((c): c is string => isHex(c)); if (!isHex(ground)) return null;
    const worst = Math.min(...list.map(c => contrast(c, ground))), light = (hex: string) => contrast(hex, '#000000');
    return worst < 3 ? 'Pouco contraste: o celular pode não ler. Escureça os pontos ou clareie o fundo.' : list.some(c => light(c) > light(ground)) ? 'Pontos claros em fundo escuro: alguns celulares não leem.' : null;
};
