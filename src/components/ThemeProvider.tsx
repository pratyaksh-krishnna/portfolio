'use client';

import { createContext, useContext, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

type Theme = 'dark' | 'light';

interface ThemeContextType {
    theme: Theme;
    /** True while a switch is animating; toggles in that window are ignored. */
    locked: boolean;
    toggleTheme: (x?: number, y?: number) => void;
}

const ThemeContext = createContext<ThemeContextType>({
    theme: 'dark',
    locked: false,
    toggleTheme: () => { },
});

// Length of the circle reveal; the easing and keyframes live in globals.css (.theme-reveal).
const REVEAL_DURATION_MS = 450;
// The fallback colour fade (browsers without view transitions); covers the 250ms .theme-fade transition in globals.css.
const FADE_DURATION_MS = 280;

export function useTheme() {
    return useContext(ThemeContext);
}

// The saved theme lives in localStorage; the inline script in layout.tsx applies it before hydration.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getTheme(): Theme {
    return document.documentElement.classList.contains('light') ? 'light' : 'dark';
}

function getServerTheme(): Theme {
    return 'dark';
}

function setTheme(next: Theme) {
    try {
        localStorage.setItem('theme', next);
    } catch { }
    document.documentElement.classList.toggle('light', next === 'light');
    listeners.forEach((listener) => listener());
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
    const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
    const [locked, setLocked] = useState(false);
    const lockedRef = useRef(false);

    const toggleTheme = async (x?: number, y?: number) => {
        if (lockedRef.current) return;
        lockedRef.current = true;
        setLocked(true);
        // Stay locked exactly as long as the transition runs, so switches can't overlap.
        try {
            await playSwitch(x, y);
        } finally {
            lockedRef.current = false;
            setLocked(false);
        }
    };

    const playSwitch = async (x?: number, y?: number) => {
        const next = getTheme() === 'dark' ? 'light' : 'dark';
        const root = document.documentElement;

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setTheme(next);
            return;
        }

        let transition: ViewTransition | undefined;

        try {
            if (typeof document.startViewTransition !== 'function') {
                // Keep older browsers smooth without an overlay hiding the content.
                root.classList.add('theme-fade');
                void root.offsetWidth;
                setTheme(next);
                await new Promise<void>((resolve) => window.setTimeout(resolve, FADE_DURATION_MS));
                return;
            }

            const originX = x ?? window.innerWidth / 2;
            const originY = y ?? window.innerHeight / 2;
            const radius = Math.ceil(Math.hypot(
                Math.max(originX, window.innerWidth - originX),
                Math.max(originY, window.innerHeight - originY)
            ));

            // The CSS keyframes read these, so the reveal starts with the transition itself
            // instead of waiting for `ready` to start a script animation.
            root.style.setProperty('--theme-reveal-x', `${originX}px`);
            root.style.setProperty('--theme-reveal-y', `${originY}px`);
            root.style.setProperty('--theme-reveal-radius', `${radius}px`);
            root.style.setProperty('--theme-reveal-duration', `${REVEAL_DURATION_MS}ms`);
            root.classList.add('theme-reveal');
            transition = document.startViewTransition(() => {
                // Capture React's themed content along with the updated CSS colors.
                flushSync(() => setTheme(next));
            });
            await transition.finished;
        } catch {
            // A hidden tab or interrupted capture must still apply the chosen theme.
            transition?.skipTransition();
            setTheme(next);
        } finally {
            root.classList.remove('theme-reveal', 'theme-fade');
            for (const name of ['x', 'y', 'radius', 'duration']) {
                root.style.removeProperty(`--theme-reveal-${name}`);
            }
        }
    };

    return (
        <ThemeContext.Provider value={{ theme, locked, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
}
