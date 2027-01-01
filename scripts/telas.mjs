/** Imagens do README, tiradas do aplicativo de verdade com os modelos prontos. */
export async function telas(open, make, wait) {
    const run = await open('telas'), { page, app } = run; await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900)); await wait(400);
    // Claras, mesmo com o sistema em modo escuro; as escuras vêm no fim.
    await page.locator('.nav .nav-item').nth(5).click(); await page.locator('main button:has-text("Lavanda")').first().click(); await wait(300); await page.locator('.nav .nav-item').nth(1).click(); await wait(300);
    const shot = name => page.screenshot({ path: `docs/screenshots/${name}.png` }), back = async () => { await page.locator('.lz-head button').first().click(); await page.waitForSelector('.nav'); await wait(300); };
    for (const title of ['Projeto cultural', 'Cartaz de show', 'Portfólio fotográfico', 'Relatório de impacto', 'Festa junina', 'Aula ou seminário', 'Cartaz de exposição', 'Carrossel']) { await make(page, title); if (title === 'Projeto cultural') { await wait(500); await shot('editor'); await page.click('.lz-rail button:has-text("Elementos")'); await wait(700); await shot('elementos'); await page.click('.lz-rail button:has-text("Estilos")'); await wait(700); await shot('estilos'); } if (title === 'Cartaz de show') { await page.click('.lz-head button:has-text("IA")'); await wait(600); await shot('ia'); } await back(); }
    await page.locator('.nav .nav-item').nth(1).click(); await wait(900); await shot('apresentacoes');
    await page.click('.nav-new'); await wait(2200); await shot('modelos'); await page.keyboard.press('Escape'); await wait(300);
    const go = async (i, name) => { await page.locator('.nav .nav-item').nth(i).click(); await wait(600); await shot(name); };
    await page.locator('.nav .nav-item').nth(3).click(); await wait(400); await shot('conectar-claude'); await go(5, 'temas'); await go(4, 'apoie');
    await page.locator('.nav .nav-item').nth(5).click(); await page.locator('main button:has-text("Ametista")').first().click(); await wait(300); await page.locator('.nav .nav-item').nth(1).click(); await wait(700); await shot('apresentacoes-escuro');
    await page.locator('text=Projeto cultural').first().click(); await page.waitForSelector('.lz-app .lz-strip'); await wait(1200); await shot('editor-escuro');
    await app.close();
}
