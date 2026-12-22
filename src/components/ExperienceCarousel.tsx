'use client';

import type { Experience } from '@/data/experience';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HEADING_FONT = { fontFamily: "var(--font-geist-mono), 'Geist Mono', monospace", fontWeight: 600 };
const ARROW_BUTTON = 'inline-flex h-11 w-11 items-center justify-center rounded-full border border-theme-divider text-theme-primary transition duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] enabled:cursor-pointer enabled:hover:border-theme-primary enabled:hover:bg-theme-card disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-theme-primary';

function parseMonth(value: string) {
    const [year, month] = value.split('-').map(Number);
    return { year, month: month - 1 };
}

function formatMonth(value: string) {
    if (value === 'Present') return 'Present';
    const { year, month } = parseMonth(value);
    return `${MONTHS[month]} ${year}`;
}

function formatDuration(start: string, end: string) {
    const from = parseMonth(start);
    const now = new Date();
    const to = end === 'Present' ? { year: now.getFullYear(), month: now.getMonth() } : parseMonth(end);
    const total = (to.year - from.year) * 12 + (to.month - from.month) + 1;
    const years = Math.floor(total / 12);
    const months = total % 12;
    const parts = [];
    if (years) parts.push(`${years} yr${years > 1 ? 's' : ''}`);
    if (months) parts.push(`${months} mo${months > 1 ? 's' : ''}`);
    return parts.join(' ');
}

// Distance from one role to the next.
function slideStep(track: HTMLElement) {
    const [first, second] = track.children;
    return second ? (second as HTMLElement).offsetLeft - (first as HTMLElement).offsetLeft : 1;
}

function slideTo(track: HTMLElement | null, index: number) {
    if (!track) return;
    const target = Math.min(track.children.length - 1, Math.max(0, index));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: target * slideStep(track), behavior: reducedMotion ? 'instant' : 'smooth' });
}

function Arrow({ flip = false }: { flip?: boolean }) {
    return (
        <svg className={`h-[18px] w-[18px] ${flip ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M5 12h14m-6-6l6 6-6 6" />
        </svg>
    );
}

// Roles hang from one timeline, newest first: swipe, drag, use the arrows or the arrow keys to go back in time.
export default function ExperienceCarousel({ items }: { items: Experience[] }) {
    const trackRef = useRef<HTMLOListElement>(null);
    const drag = useRef<{ x: number; left: number; lastX: number; velocity: number } | null>(null);
    const [active, setActive] = useState(0);
    // Shared by all roles, so the section keeps one height while moving between them.
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const update = () => setActive(Math.min(items.length - 1, Math.max(0, Math.round(track.scrollLeft / slideStep(track)))));

        // One sideways swipe moves one role, however gentle or long it is; the rest of its momentum is ignored.
        let travelled = 0;
        let moved = false;
        let quiet = 0;
        const onWheel = (e: WheelEvent) => {
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
            e.preventDefault();
            window.clearTimeout(quiet);
            quiet = window.setTimeout(() => { travelled = 0; moved = false; }, 120);
            travelled += e.deltaX;
            if (moved || Math.abs(travelled) < 30) return;
            moved = true;
            slideTo(track, Math.round(track.scrollLeft / slideStep(track)) + Math.sign(travelled));
        };

        track.addEventListener('scroll', update, { passive: true });
        track.addEventListener('wheel', onWheel, { passive: false });
        return () => {
            window.clearTimeout(quiet);
            track.removeEventListener('scroll', update);
            track.removeEventListener('wheel', onWheel);
        };
    }, [items.length]);

    // Mouse only: touch and trackpads already scroll the track natively.
    const onPointerDown = (e: PointerEvent<HTMLOListElement>) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        if ((e.target as Element).closest('button')) return; // capturing the pointer would swallow the click
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.dataset.dragging = '';
        drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, lastX: e.clientX, velocity: 0 };
    };

    const onPointerMove = (e: PointerEvent<HTMLOListElement>) => {
        const d = drag.current;
        if (!d) return;
        d.velocity = d.velocity * 0.6 + (d.lastX - e.clientX) * 0.4;
        d.lastX = e.clientX;
        e.currentTarget.scrollLeft = d.left + d.x - e.clientX;
    };

    const onPointerEnd = (e: PointerEvent<HTMLOListElement>) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        const track = e.currentTarget;
        const position = track.scrollLeft / slideStep(track);
        // A quick flick moves on a role even if it was short; a slow drag settles on the nearest one.
        const flick = Math.abs(d.velocity) > 4 ? Math.sign(d.velocity) : 0;
        slideTo(track, flick > 0 ? Math.ceil(position) : flick < 0 ? Math.floor(position) : Math.round(position));
        // Snapping stays off until the glide ends, otherwise the browser jumps straight to the snap point.
        const release = () => delete track.dataset.dragging;
        track.addEventListener('scrollend', release, { once: true });
        window.setTimeout(release, 700);
    };

    return (
        <div className="xp sky-ink sky-shade" role="group" aria-roledescription="carousel" aria-labelledby="experience-heading">
            <div className="xp-head">
                <h2 id="experience-heading" className="section-heading text-theme-primary" style={HEADING_FONT}>Experience</h2>
                {items.length > 1 && (
                    <div className="flex gap-2.5">
                        <button type="button" className={ARROW_BUTTON} onClick={() => slideTo(trackRef.current, active - 1)} disabled={active === 0} aria-label="Newer role">
                            <Arrow flip />
                        </button>
                        <button type="button" className={ARROW_BUTTON} onClick={() => slideTo(trackRef.current, active + 1)} disabled={active === items.length - 1} aria-label="Earlier role">
                            <Arrow />
                        </button>
                    </div>
                )}
            </div>

            <ol
                ref={trackRef}
                className="xp-track"
                tabIndex={0}
                aria-label="Roles, newest first"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
            >
                {items.map((item, i) => {
                    const isCurrent = item.end === 'Present';
                    return (
                        <li key={item.id} className="xp-slide" data-active={i === active || undefined}>
                            <span className="xp-dot" data-current={isCurrent || undefined} aria-hidden />
                            <p className="text-sm md:text-base tabular-nums text-theme-secondary">
                                {formatMonth(item.start)} – {formatMonth(item.end)}
                                <span className="text-theme-muted" suppressHydrationWarning> ({formatDuration(item.start, item.end)})</span>
                            </p>
                            <h3 className="xp-role text-theme-primary" style={HEADING_FONT}>{item.role}</h3>
                            <p className="mt-3 text-base md:text-xl text-theme-primary">
                                {item.company}
                                <span className="text-theme-secondary">, {item.type.toLowerCase()}, {item.location.toLowerCase()}</span>
                            </p>
                            {item.tags.length > 0 && (
                                <p className="mt-5 text-sm md:text-[15px] leading-6 text-theme-muted">Built with {item.tags.join(', ')}</p>
                            )}
                            {item.highlights.length > 0 && (
                                <>
                                    <button
                                        type="button"
                                        className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-full border border-theme-divider px-4 py-2 text-sm text-theme-primary transition-colors hover:border-theme-primary hover:bg-theme-card-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-theme-primary"
                                        aria-expanded={expanded}
                                        aria-controls={`${item.id}-details`}
                                        onClick={() => setExpanded(!expanded)}
                                    >
                                        {expanded ? 'Show less' : 'Show more'}
                                        <svg className={`h-4 w-4 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6 9l6 6 6-6" />
                                        </svg>
                                    </button>
                                    <div id={`${item.id}-details`} className="xp-details" data-open={expanded || undefined} inert={!expanded}>
                                        <ul className="xp-highlights text-theme-secondary">
                                            {item.highlights.map((highlight) => <li key={highlight} className="first:pt-7 md:[&:nth-child(2)]:pt-7">{highlight}</li>)}
                                        </ul>
                                    </div>
                                </>
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
