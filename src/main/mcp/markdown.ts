const escape = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Marcação simples (#, ##, -, 1., texto) em HTML. Nada do que chega entra como HTML. */
export const markdown = (source: string) => {
    const out: string[] = []; let list = '';
    const close = () => { if (list) { out.push(`</${list}>`); list = ''; } };
    for (const raw of source.split(/\r?\n/)) {
        const line = raw.trim(), inline = (v: string) => escape(v).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|\W)\*(\S[^*]*)\*/g, '$1<em>$2</em>');
        const head = /^(#{1,3})\s+(.*)/.exec(line), item = /^(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(line);
        if (item) { const kind = item[1] ? 'ol' : 'ul'; if (list !== kind) { close(); out.push(`<${kind}>`); list = kind; } out.push(`<li><p>${inline(item[2])}</p></li>`); continue; }
        close(); if (head) out.push(`<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`); else if (line) out.push(`<p>${inline(line)}</p>`);
    }
    close(); return out.join('');
};
