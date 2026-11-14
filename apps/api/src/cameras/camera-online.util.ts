import { CameraStatus } from '@prisma/client';

/** Agent shu vaqt ichida signal bermasa — offline hisoblanadi. */
export const AGENT_OFFLINE_MS = 90000;

export type AgentPresence = {
    lastSeenAt: Date | null;
    isActive: boolean;
};

export type CameraPresence = {
    status: CameraStatus;
    lastSeenAt: Date | null;
    credentialsSet?: boolean;
    agent?: AgentPresence | null;
};

export function isAgentOnline(agent: AgentPresence, now = Date.now()): boolean {
    if (!agent.isActive || !agent.lastSeenAt)
        return false;
    return now - agent.lastSeenAt.getTime() < AGENT_OFFLINE_MS;
}

/**
 * Kamera "jonli"mi — /cameras sahifasi va dashboard bir xil qoidadan foydalanadi.
 */
export function isCameraOnline(camera: CameraPresence, now = Date.now()): boolean {
    if (camera.status === CameraStatus.ERROR)
        return false;
    if (!camera.agent)
        return !!camera.lastSeenAt &&
            now - camera.lastSeenAt.getTime() < AGENT_OFFLINE_MS &&
            camera.status === CameraStatus.ONLINE;
    if (!isAgentOnline(camera.agent, now))
        return false;
    // Agent online + credentials + ONLINE status: stream ishlayotgan.
    if (camera.credentialsSet && camera.status === CameraStatus.ONLINE)
        return true;
    if (camera.credentialsSet && camera.lastSeenAt &&
        now - camera.lastSeenAt.getTime() < AGENT_OFFLINE_MS * 3)
        return true;
    if (!camera.lastSeenAt)
        return false;
    return now - camera.lastSeenAt.getTime() < AGENT_OFFLINE_MS;
}
