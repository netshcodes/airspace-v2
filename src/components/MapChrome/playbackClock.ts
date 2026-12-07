/** Playback head for trail scrubbing. The deck overlay reads it every frame; React does not. */
export class PlaybackClock {
    private followLive = true;
    private playing = false;
    private heldTimeSec = 0;
    private heldAtMs = 0;

    isFollowLive(): boolean {
        return this.followLive;
    }

    isPlaying(): boolean {
        return this.playing;
    }

    /** Seconds since the track epoch. Does not change playback state. */
    previewTime(nowMs: number, epochMs: number, latestSec: number): number {
        const liveSec = Math.max(0, (nowMs - epochMs) / 1000);
        if (this.followLive) return liveSec;
        if (!this.playing) return clamp(this.heldTimeSec, 0, Math.max(latestSec, 0));
        const advanced = this.heldTimeSec + Math.max(0, nowMs - this.heldAtMs) / 1000;
        return advanced >= latestSec - 0.05 ? liveSec : advanced;
    }

    /**
     * Seconds since the track epoch. Catch-up playback rejoins the live edge
     * once it reaches the latest sample.
     */
    readTime(nowMs: number, epochMs: number, latestSec: number): number {
        const time = this.previewTime(nowMs, epochMs, latestSec);
        if (!this.followLive && this.playing) {
            const advanced = this.heldTimeSec + Math.max(0, nowMs - this.heldAtMs) / 1000;
            if (advanced >= latestSec - 0.05) {
                this.followLive = true;
                this.playing = false;
            }
        }
        return time;
    }

    hold(nowMs: number, epochMs: number): void {
        this.heldTimeSec = Math.max(0, (nowMs - epochMs) / 1000);
        this.heldAtMs = nowMs;
        this.followLive = false;
        this.playing = false;
    }

    play(nowMs: number): void {
        if (this.followLive) return;
        this.playing = true;
        this.heldAtMs = nowMs;
    }

    scrub(timeSec: number): void {
        this.followLive = false;
        this.playing = false;
        this.heldTimeSec = Math.max(0, timeSec);
    }

    goLive(): void {
        this.followLive = true;
        this.playing = false;
    }
}

export function formatTimeline(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
