import { BadRequestException, Injectable, Logger, OnModuleInit, } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import { createCanvas, loadImage, Image, ImageData, Canvas, } from '@napi-rs/canvas';
import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-wasm';
const faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js');
const MATCH_THRESHOLD = 0.55;
@Injectable()
export class FaceMatchService implements OnModuleInit {
    private readonly logger = new Logger(FaceMatchService.name);
    private ready = false;
    async onModuleInit() {
        try {
            await tf.setBackend('wasm');
            await tf.ready();
            faceapi.env.monkeyPatch({
                Canvas,
                Image,
                ImageData,
                createCanvasElement: () => createCanvas(1, 1),
                createImageElement: () => new Image(),
            });
            const modelPath = this.resolveModelPath();
            await faceapi.nets.tinyFaceDetector.loadFromDisk(modelPath);
            await faceapi.nets.faceLandmark68Net.loadFromDisk(modelPath);
            await faceapi.nets.faceRecognitionNet.loadFromDisk(modelPath);
            this.ready = true;
            this.logger.log(`Face match models loaded (${tf.getBackend()}) from ${modelPath}`);
        }
        catch (e) {
            this.ready = false;
            this.logger.error(`Face match models yuklanmadi — FACE_ID tekshiruvi ishlamaydi: ${e}`);
        }
    }
    isReady() {
        return this.ready;
    }
    private resolveModelPath(): string {
        const candidates = [
            path.join(__dirname, '..', '..', 'assets', 'face-api'),
            path.join(process.cwd(), 'assets', 'face-api'),
            path.join(process.cwd(), 'apps', 'api', 'assets', 'face-api'),
            path.join(process.cwd(), 'node_modules', '@vladmandic', 'face-api', 'model'),
            path.join(process.cwd(), '..', '..', 'node_modules', '@vladmandic', 'face-api', 'model'),
        ];
        for (const p of candidates) {
            if (fs.existsSync(path.join(p, 'tiny_face_detector_model-weights_manifest.json'))) {
                return p;
            }
        }
        throw new Error('face-api model fayllari topilmadi');
    }
    private stripDataUrl(base64: string): string {
        const trimmed = base64.trim();
        const idx = trimmed.indexOf('base64,');
        return idx >= 0 ? trimmed.slice(idx + 7) : trimmed;
    }
    async computeDescriptor(photoBase64: string): Promise<number[]> {
        if (!this.ready) {
            throw new BadRequestException('Yuz tanish tizimi hozircha ishlamayapti. Keyinroq urinib ko‘ring.');
        }
        const raw = this.stripDataUrl(photoBase64);
        let buffer: Buffer;
        try {
            buffer = Buffer.from(raw, 'base64');
        }
        catch {
            throw new BadRequestException('Yuz rasmi noto‘g‘ri formatda');
        }
        if (buffer.length < 500) {
            throw new BadRequestException('Yuz rasmi juda kichik yoki bo‘sh');
        }
        const img = await loadImage(buffer);
        const detection = await faceapi
            .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({
            inputSize: 320,
            scoreThreshold: 0.4,
        }))
            .withFaceLandmarks()
            .withFaceDescriptor();
        if (!detection) {
            throw new BadRequestException('Rasmdan yuz aniqlanmadi. Yuzingizni aniq qaratib qayta oling.');
        }
        return Array.from(detection.descriptor as Float32Array);
    }
    distance(a: number[], b: number[]): number {
        if (a.length !== b.length || a.length === 0)
            return 999;
        let sum = 0;
        for (let i = 0; i < a.length; i++) {
            const d = a[i] - b[i];
            sum += d * d;
        }
        return Math.sqrt(sum);
    }
    matches(enrolled: number[], probe: number[], threshold = MATCH_THRESHOLD): {
        ok: boolean;
        distance: number;
    } {
        const distance = this.distance(enrolled, probe);
        return { ok: distance <= threshold, distance };
    }
    parseStored(value: unknown): number[] | null {
        if (!Array.isArray(value) || value.length < 64)
            return null;
        const nums = value.map((v) => Number(v));
        if (nums.some((n) => !Number.isFinite(n)))
            return null;
        return nums;
    }
}
