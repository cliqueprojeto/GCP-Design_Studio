export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria' | 'outro';

export interface PixPayloadInput {
    keyType: PixKeyType;
    key: string;
    receiverName: string;
    receiverCity: string;
    amount?: string;
    description?: string;
    txid?: string;
}

export interface PixPayloadResult {
    payload: string;
    error?: string;
}

const onlyDigits = (value: string) => value.replace(/\D/g, '');

const emvField = (id: string, value: string): string =>
    `${id}${value.length.toString().padStart(2, '0')}${value}`;

const sanitizeEmvText = (value: string, maxLength: number): string =>
    value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9 $%*+\-./:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase()
        .slice(0, maxLength);

const formatPixKey = (type: PixKeyType, value: string): PixPayloadResult => {
    const trimmed = value.trim();
    if (!trimmed) return { payload: '', error: 'Informe a chave Pix.' };

    if (type === 'cpf') {
        const digits = onlyDigits(trimmed);
        return digits.length === 11
            ? { payload: digits }
            : { payload: '', error: 'CPF deve ter 11 dígitos.' };
    }

    if (type === 'cnpj') {
        const digits = onlyDigits(trimmed);
        return digits.length === 14
            ? { payload: digits }
            : { payload: '', error: 'CNPJ deve ter 14 dígitos.' };
    }

    if (type === 'telefone') {
        const digits = onlyDigits(trimmed);
        const normalized = digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
        return normalized.length >= 13 && normalized.length <= 14
            ? { payload: normalized }
            : { payload: '', error: 'Telefone Pix deve conter DDD e número.' };
    }

    if (type === 'email') {
        const email = trimmed.toLowerCase();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
            ? { payload: email }
            : { payload: '', error: 'Informe um e-mail válido para a chave Pix.' };
    }

    return trimmed.length <= 77
        ? { payload: trimmed }
        : { payload: '', error: 'Chave Pix deve ter até 77 caracteres.' };
};

const parsePixAmount = (value?: string): PixPayloadResult => {
    if (!value?.trim()) return { payload: '' };

    const normalized = value
        .replace(/\s/g, '')
        .replace(/\./g, '')
        .replace(',', '.')
        .replace(/[^0-9.]/g, '');
    const amount = Number(normalized);

    if (!Number.isFinite(amount) || amount <= 0) {
        return { payload: '', error: 'Valor do Pix deve ser maior que zero.' };
    }

    if (amount > 999999999.99) {
        return { payload: '', error: 'Valor do Pix excede o limite permitido para o QR Code.' };
    }

    return { payload: amount.toFixed(2) };
};

const formatTxid = (value?: string): string => {
    const txid = (value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
    return txid || '***';
};

const crc16 = (value: string): string => {
    let crc = 0xffff;

    for (let i = 0; i < value.length; i += 1) {
        crc ^= value.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc & 0x8000) !== 0 ? (crc << 1) ^ 0x1021 : crc << 1;
            crc &= 0xffff;
        }
    }

    return crc.toString(16).toUpperCase().padStart(4, '0');
};

export const buildStaticPixPayload = (input: PixPayloadInput): PixPayloadResult => {
    const key = formatPixKey(input.keyType, input.key);
    if (key.error) return key;

    const receiverName = sanitizeEmvText(input.receiverName, 25);
    if (!receiverName) return { payload: '', error: 'Informe o nome do recebedor.' };

    const receiverCity = sanitizeEmvText(input.receiverCity || 'BRASIL', 15);
    if (!receiverCity) return { payload: '', error: 'Informe a cidade do recebedor.' };

    const amount = parsePixAmount(input.amount);
    if (amount.error) return amount;

    const merchantAccountInfo = [
        emvField('00', 'br.gov.bcb.pix'),
        emvField('01', key.payload),
        input.description ? emvField('02', sanitizeEmvText(input.description, 72)) : '',
    ].join('');

    if (merchantAccountInfo.length > 99) {
        return { payload: '', error: 'Chave Pix e descrição ultrapassam o limite do QR Code estático.' };
    }

    const additionalData = emvField('05', formatTxid(input.txid));

    const withoutCrc = [
        emvField('00', '01'),
        emvField('26', merchantAccountInfo),
        emvField('52', '0000'),
        emvField('53', '986'),
        amount.payload ? emvField('54', amount.payload) : '',
        emvField('58', 'BR'),
        emvField('59', receiverName),
        emvField('60', receiverCity),
        emvField('62', additionalData),
        '6304',
    ].join('');

    return { payload: `${withoutCrc}${crc16(withoutCrc)}` };
};
