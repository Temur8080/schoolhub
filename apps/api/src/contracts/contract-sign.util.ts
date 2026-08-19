import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';

export type SignBox = {
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
};

type CanvasBag = {
    canvas: { width: number; height: number; toBuffer: (type: 'image/png') => Buffer };
    context: unknown;
};

class NodeCanvasFactory {
    create(width: number, height: number): CanvasBag {
        const canvas = createCanvas(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
        return { canvas: canvas as CanvasBag['canvas'], context: canvas.getContext('2d') };
    }
    reset(bag: CanvasBag, width: number, height: number) {
        bag.canvas.width = Math.max(1, Math.floor(width));
        bag.canvas.height = Math.max(1, Math.floor(height));
    }
    destroy(bag: CanvasBag) {
        bag.canvas.width = 0;
        bag.canvas.height = 0;
    }
}

function clamp01(n: number) {
    if (!Number.isFinite(n))
        return 0;
    return Math.min(1, Math.max(0, n));
}

export function normalizeBox(input: SignBox): SignBox {
    const width = Math.min(0.7, Math.max(0.08, input.width));
    const height = Math.min(0.4, Math.max(0.04, input.height));
    const x = Math.min(1 - width, Math.max(0, clamp01(input.x)));
    const y = Math.min(1 - height, Math.max(0, clamp01(input.y)));
    return {
        page: Math.max(1, Math.floor(input.page || 1)),
        x,
        y,
        width,
        height,
    };
}

export function parsePngBase64(raw: string) {
    const value = raw.replace(/^data:image\/png;base64,/i, '').trim();
    const buf = Buffer.from(value, 'base64');
    if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
        throw new Error('Imzo rasmi PNG bo‘lishi kerak');
    }
    if (buf.length > 400_000) {
        throw new Error('Imzo rasmi juda katta');
    }
    return buf;
}

export async function previewDocumentPage(file: Buffer, mimeType: string, page = 1): Promise<{
    png: Buffer;
    page: number;
    pages: number;
}> {
    if (mimeType.startsWith('image/')) {
        const img = await loadImage(file);
        const maxW = 1400;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = createCanvas(w, h);
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        return { png: canvas.toBuffer('image/png'), page: 1, pages: 1 };
    }
    if (mimeType === 'application/pdf' || file.subarray(0, 4).toString('latin1').includes('%PDF')) {
        return renderPdfPage(file, page);
    }
    return placeholderPage('Ushbu hujjat turida sahifa ko‘rinishi cheklangan.\nImzoni pastdagi maydonga qo‘ying.');
}

async function placeholderPage(text: string) {
    const w = 1240;
    const h = 1754;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(48, 48, w - 96, h - 96);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, w - 96, h - 96);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 36px sans-serif';
    ctx.fillText('O‘qish shartnomasi', 80, 130);
    ctx.fillStyle = '#64748b';
    ctx.font = '28px sans-serif';
    const lines = text.split('\n');
    lines.forEach((line, i) => ctx.fillText(line, 80, 200 + i * 40));
    ctx.fillStyle = '#94a3b8';
    ctx.font = '22px sans-serif';
    ctx.fillText('Imzo maydoni — hujjatning pastki qismiga suring', 80, h - 120);
    return { png: canvas.toBuffer('image/png'), page: 1, pages: 1 };
}

async function loadPdfJs(): Promise<{
    getDocument: (params: Record<string, unknown>) => { promise: Promise<any> };
    GlobalWorkerOptions?: { workerSrc: unknown };
}> {
    // Keep native ESM import so tsc/commonjs does not rewrite it to require().
    const importer = new Function(
        'specifier',
        'return import(specifier)',
    ) as (specifier: string) => Promise<any>;
    return importer('pdfjs-dist/legacy/build/pdf.mjs');
}

async function renderPdfPage(file: Buffer, page: number) {
    try {
        const pdfjs = await loadPdfJs();
        if (pdfjs.GlobalWorkerOptions) {
            pdfjs.GlobalWorkerOptions.workerSrc = false;
        }
        const canvasFactory: any = new NodeCanvasFactory();
        const doc = await (pdfjs.getDocument as any)({
            data: Uint8Array.from(file),
            canvasFactory,
            disableFontFace: true,
            useSystemFonts: true,
            isEvalSupported: false,
            disableWorker: true,
            verbosity: 0,
        }).promise;
        const pages = Number(doc.numPages) || 1;
        const index = Math.min(pages, Math.max(1, page));
        const pdfPage = await doc.getPage(index);
        const viewport = pdfPage.getViewport({ scale: 1.6 });
        const bag = canvasFactory.create(viewport.width, viewport.height);
        await pdfPage.render({
            canvasContext: bag.context,
            viewport,
            canvas: bag.canvas,
        }).promise;
        const png = bag.canvas.toBuffer('image/png');
        canvasFactory.destroy(bag);
        await doc.destroy?.();
        return { png, page: index, pages };
    }
    catch {
        return placeholderPage('PDF sahifasini chizib bo‘lmadi. Imzoni taxminiy joyga qo‘ying.');
    }
}

export async function stampSignature(file: Buffer, mimeType: string, signaturePng: Buffer, box: SignBox): Promise<{
    buffer: Buffer;
    mimeType: string;
    extension: string;
}> {
    const placed = normalizeBox(box);
    if (mimeType.startsWith('image/')) {
        const img = await loadImage(file);
        const sig = await loadImage(signaturePng);
        const canvas = createCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        ctx.drawImage(
            sig,
            placed.x * img.width,
            placed.y * img.height,
            placed.width * img.width,
            placed.height * img.height,
        );
        return {
            buffer: canvas.toBuffer('image/png'),
            mimeType: 'image/png',
            extension: '.png',
        };
    }
    if (mimeType === 'application/pdf' || file.subarray(0, 4).toString('latin1').includes('%PDF')) {
        const pdf = await PDFDocument.load(file);
        const pages = pdf.getPages();
        const page = pages[Math.min(pages.length, placed.page) - 1] ?? pages[0];
        const { width, height } = page.getSize();
        const png = await pdf.embedPng(signaturePng);
        const w = placed.width * width;
        const h = placed.height * height;
        page.drawImage(png, {
            x: placed.x * width,
            y: height - placed.y * height - h,
            width: w,
            height: h,
        });
        return {
            buffer: Buffer.from(await pdf.save()),
            mimeType: 'application/pdf',
            extension: '.pdf',
        };
    }
    const preview = await placeholderPage('Imzolangan shartnoma');
    const img = await loadImage(preview.png);
    const sig = await loadImage(signaturePng);
    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.drawImage(
        sig,
        placed.x * img.width,
        placed.y * img.height,
        placed.width * img.width,
        placed.height * img.height,
    );
    return {
        buffer: canvas.toBuffer('image/png'),
        mimeType: 'image/png',
        extension: '.png',
    };
}
