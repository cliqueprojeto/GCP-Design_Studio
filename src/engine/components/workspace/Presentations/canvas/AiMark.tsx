/** Marca da GCP IA: o símbolo do sistema, a mão que toca o mouse, redesenhado para continuar nítido em tamanho pequeno. */
import React from 'react';

const CABLE = 'M81 86C125 80 142 106 181 148';
const MOUSE = 'M352 202 276 112C246 80 196 84 160 124 110 152 102 210 130 248L196 330';
const HAND = 'M304 291 244 202C229 180 199 197 213 222L295 351 244 331C226 333 216 352 230 368 250 386 296 418 322 430 352 442 384 436 406 420L444 386C468 358 470 322 452 290L416 236C402 214 372 226 373 247M295 264C292 236 324 232 331 254L342 274M331 254C333 226 366 224 373 247L385 265';
const DETAIL = 'M288 206 328 175M176 298 209 271M192 241C172 208 186 172 222 161 240 158 258 166 268 178';

export const AiMark: React.FC<{ size?: number; /** Só o traço, na cor do texto em volta. */ plain?: boolean }> = ({ size = 24, plain }) => <svg width={size} height={size} viewBox={plain ? '58 48 428 428' : '0 0 512 512'} fill="none" aria-hidden focusable="false">
    {!plain && <rect width="512" height="512" rx="124" fill="#5b3fee" />}
    <path d={CABLE + MOUSE + HAND + (size >= 22 ? DETAIL : '')} stroke={plain ? 'currentColor' : '#fff'} strokeWidth={plain ? (size < 22 ? 30 : 24) : size < 40 ? 22 : 17} strokeLinecap="round" strokeLinejoin="round" />
</svg>;
