import { z } from "zod";
import type { RecurrenceType } from "../../db/schema";

const recurrenceConfigSchema = z.object({
    interval: z.number().int().min(1).max(365),
});

export type RecurrenceConfig = z.infer<typeof recurrenceConfigSchema>;
export const recurrenceIntervalSchema = recurrenceConfigSchema.shape.interval;

export function serialiseRecurrenceConfig(interval: number): string {
    return JSON.stringify(recurrenceConfigSchema.parse({ interval }));
}

export function parseRecurrenceConfig(
    raw: string | null | undefined,
): RecurrenceConfig | null {
    if (!raw) return null;
    try {
        return recurrenceConfigSchema.parse(JSON.parse(raw));
    } catch {
        return null;
    }
}

interface LocalParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
}

function safeTimeZone(timeZone: string | null | undefined): string {
    if (!timeZone) return "UTC";
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return timeZone;
    } catch {
        return "UTC";
    }
}

function getLocalParts(date: Date, timeZone: string): LocalParts {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const value = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((part) => part.type === type)?.value ?? 0);

    return {
        year: value("year"),
        month: value("month"),
        day: value("day"),
        hour: value("hour"),
        minute: value("minute"),
        second: value("second"),
    };
}

/** Difference between local wall-clock time and UTC for a given instant. */
function getOffsetMs(date: Date, timeZone: string): number {
    const parts = getLocalParts(date, timeZone);
    return (
        Date.UTC(
            parts.year,
            parts.month - 1,
            parts.day,
            parts.hour,
            parts.minute,
            parts.second,
        ) - date.getTime()
    );
}

/** Convert household-local wall-clock parts back to an absolute instant. */
function localPartsToUtc(parts: LocalParts, timeZone: string): Date {
    const wallClock = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
    );

    // Resolve daylight-saving changes by recalculating the offset once the
    // candidate instant is known.
    const firstGuess = new Date(
        wallClock - getOffsetMs(new Date(wallClock), timeZone),
    );
    return new Date(wallClock - getOffsetMs(firstGuess, timeZone));
}

/**
 * Advance a due date using calendar arithmetic in the household timezone.
 * Daily and weekly schedules preserve the local time of day; monthly schedules
 * clamp the day to the last day of the target month (31 Jan + 1 month = 28 Feb
 * in a non-leap year).
 */
export function advanceDueAt(
    dueAt: Date,
    recurrenceType: RecurrenceType,
    interval: number,
    timeZone: string | null | undefined,
): Date {
    const zone = safeTimeZone(timeZone);
    const parts = getLocalParts(dueAt, zone);
    let { year, month, day } = parts;

    if (recurrenceType === "DAILY") {
        day += interval;
    } else if (recurrenceType === "WEEKLY") {
        day += interval * 7;
    } else {
        const zeroBasedTargetMonth = month - 1 + interval;
        const lastDayOfTargetMonth = new Date(
            Date.UTC(year, zeroBasedTargetMonth + 1, 0),
        ).getUTCDate();

        day = Math.min(day, lastDayOfTargetMonth);
        month = (zeroBasedTargetMonth % 12) + 1;
        year += Math.floor(zeroBasedTargetMonth / 12);
    }

    return localPartsToUtc({ ...parts, year, month, day }, zone);
}
