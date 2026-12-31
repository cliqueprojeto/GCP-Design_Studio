/** Salvar um arquivo: o processo principal abre a janela "Salvar como" do sistema. */
export const downloadOrShareFile = async (blob: Blob | File, filename: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    // A janela de salvar pode ficar aberta por um bom tempo.
    setTimeout(() => URL.revokeObjectURL(url), 30 * 60_000);
};
