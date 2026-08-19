import { BadRequestException } from '@nestjs/common';

export const LESSON_REVIEW_WINDOW_MS = 5 * 60 * 60 * 1000;

export function lessonReviewState(endAt: Date, now = new Date()) {
    const ended = endAt.getTime() <= now.getTime();
    const rateUntil = new Date(endAt.getTime() + LESSON_REVIEW_WINDOW_MS);
    const canRate = ended && now.getTime() <= rateUntil.getTime();
    return { ended, canRate, rateUntil };
}

export function assertLessonReviewWindow(endAt: Date, now = new Date()) {
    const { ended, canRate } = lessonReviewState(endAt, now);
    if (!ended) {
        throw new BadRequestException('Faqat yakunlangan darsni baholash mumkin');
    }
    if (!canRate) {
        throw new BadRequestException('Baholash muddati tugagan — dars tugagach 5 soat ichida baholash mumkin');
    }
}
